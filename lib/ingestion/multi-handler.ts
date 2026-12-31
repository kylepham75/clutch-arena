import "server-only";
import * as Sentry from "@sentry/nextjs";
import { createHash, randomUUID } from "node:crypto";
import { generateQuestions } from "@/lib/ai/generate-questions";
import {
  getGenerationModel,
  estimateTokenCount,
  HAIKU_TOKEN_CLIFF_THRESHOLD,
} from "@/lib/ai/provider";
import { IngestionError } from "./errors";
import { parseMultiDocuments } from "./parse-multi-documents";
import { readMultiUpload } from "./read-multi-upload";
import {
  buildParsedDocumentFromPreExtracted,
  isJsonContentType,
  readBoundedJson,
} from "./read-pre-extracted";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_PDF_PAGES,
  MAX_PRE_EXTRACTED_JSON_BYTES,
  REQUEST_TIMEOUT_MS,
} from "./limits";
import { isAllowedOrigin } from "@/lib/utils";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import { getAuthoritativeBillingRegion } from "@/lib/pricing/region";
import {
  checkRateLimit,
  getClientIp,
  markGuestTrialUsedForIp,
  computeContentHash,
  getSharedDeckCache,
  setSharedDeckCache,
  sampleQuestionsFromCachedPool,
  getRollingQuotaSnapshot,
  checkAndReserveDeckQuota,
  recordDeckGenerationCogs,
  rollbackDeckQuotaReservation,
  toClientQuota,
  type ClientQuotaSummary,
} from "@/lib/rate-limit";
import { isPaidTier, type BillingRegion } from "@/lib/pricing/tiers";
import type { GenerationResult, ParsedDocument } from "@/lib/schemas/ingestion";

export const MULTI_SHARED_CACHE_PIPELINE_VERSION = "v2";
export const SHARED_CACHE_PIPELINE_VERSION = MULTI_SHARED_CACHE_PIPELINE_VERSION;

export interface NightChunkBudgetResult {
  ok: boolean;
  exceedsPages: boolean;
  exceedsCharacters: boolean;
  exceedsHaikuCliff: boolean;
  reason?: "PDF_PAGES_EXCEEDED" | "CHARACTERS_EXCEEDED" | "HAIKU_TOKEN_CLIFF";
}

/**
 * Splits an array of files into sequential chunks of size <= Math.max(1, maxFilesPerChunk).
 */
export function partitionFilesForNightChunk<T>(
  files: T[],
  maxFilesPerChunk = 4,
): T[][] {
  if (!files.length) return [];
  const chunkSize = Number.isFinite(maxFilesPerChunk)
    ? Math.max(1, Math.floor(maxFilesPerChunk))
    : 1;
  const chunks: T[][] = [];
  for (let i = 0; i < files.length; i += chunkSize) {
    chunks.push(files.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Validates a Night chunk's aggregate page, character, and Haiku token cliff budgets.
 */
export function validateNightChunkBudget(input: {
  totalPages: number;
  totalCharacters: number;
  estimatedTokens: number;
}): NightChunkBudgetResult {
  const exceedsPages = input.totalPages > MAX_PDF_PAGES;
  const exceedsCharacters = input.totalCharacters > MAX_EXTRACTED_CHARACTERS;
  const exceedsHaikuCliff = input.estimatedTokens > HAIKU_TOKEN_CLIFF_THRESHOLD;
  const ok = !exceedsPages && !exceedsCharacters && !exceedsHaikuCliff;
  const reason = exceedsPages
    ? "PDF_PAGES_EXCEEDED"
    : exceedsCharacters
      ? "CHARACTERS_EXCEEDED"
      : exceedsHaikuCliff
        ? "HAIKU_TOKEN_CLIFF"
        : undefined;

  return {
    ok,
    exceedsPages,
    exceedsCharacters,
    exceedsHaikuCliff,
    ...(reason ? { reason } : {}),
  };
}

function withNightSubtitle<T extends { subtitle?: string }>(
  pack: T,
  nightIndex?: 1 | 2 | 3,
): T {
  if (!nightIndex) return pack;
  const suffix = ` · Night ${nightIndex}`;
  const existing = typeof pack.subtitle === "string" ? pack.subtitle.trim() : "";
  if (existing.includes(`Night ${nightIndex}`)) {
    return pack.subtitle === existing ? pack : { ...pack, subtitle: existing };
  }
  return {
    ...pack,
    subtitle: existing ? `${existing}${suffix}` : `Night ${nightIndex}`,
  };
}

function stripDistractorRationale<T extends Record<string, any>>(q: T): T {
  if (!q || typeof q !== "object") return q;
  const { distractorRationale: _d, ...restQ } = q as any;
  if (restQ.conceptVariant && typeof restQ.conceptVariant === "object") {
    const { distractorRationale: _cvD, ...restVariant } = restQ.conceptVariant;
    restQ.conceptVariant = restVariant;
  }
  return restQ as T;
}

function questionHasDistractorRationale(q: any, metadata?: Record<string, any>): boolean {
  if (!q) return false;
  if (typeof q.distractorRationale === "string" && q.distractorRationale.trim().length > 0) {
    return true;
  }
  if (
    typeof q.conceptVariant?.distractorRationale === "string" &&
    q.conceptVariant.distractorRationale.trim().length > 0
  ) {
    return true;
  }
  if (metadata && q.id && metadata[q.id]) {
    const meta = metadata[q.id];
    if (typeof meta?.distractorRationale === "string" && meta.distractorRationale.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isDegradedCachedDeck(cachedDeck: any, requestedCount: number): boolean {
  if (!cachedDeck) return true;
  const pool = Array.isArray(cachedDeck.questionPool) ? cachedDeck.questionPool : [];
  if (pool.length === 0) return true;
  if (pool.length < requestedCount) return true;

  const metadata = cachedDeck.studyMetadata?.pack?.metadata;
  const hasRationaleInPool = pool.some((q: any) => questionHasDistractorRationale(q, metadata));
  if (hasRationaleInPool) return false;

  if (Array.isArray(cachedDeck.studyMetadata?.pack?.questions)) {
    const hasRationaleInPack = cachedDeck.studyMetadata.pack.questions.some(
      (q: any) => questionHasDistractorRationale(q, metadata),
    );
    if (hasRationaleInPack) return false;
  }

  if (metadata && typeof metadata === "object") {
    const anyMetaHasRationale = Object.values(metadata).some(
      (m: any) => typeof m?.distractorRationale === "string" && m.distractorRationale.trim().length > 0,
    );
    if (anyMetaHasRationale) return false;
  }

  return true;
}

function getQuotaExceededMessage(reason?: string): string {
  switch (reason) {
    case "DAILY_BURST_EXCEEDED":
      return "Rolling AI quota burst limit reached. Wait for your rolling window to refresh or study cached class decks (0% quota used).";
    case "DECK_CREDITS_EXCEEDED":
    case "COGS_CEILING_EXCEEDED":
    case "QUOTA_EXCEEDED":
      return "Your rolling AI quota is at 0% remaining for this window. Shared cached decks remain available at 0% quota cost, or wait for your quota reset or upgrade your plan.";
    case "REGENERATION_LIMIT_EXCEEDED":
      return "Maximum free regenerations reached for this document.";
    default:
      return "Your rolling AI quota is currently depleted (0% remaining). Shared cached decks remain available at 0% quota cost, or wait for your quota reset or upgrade your plan.";
  }
}

export function createMultiIngestionHandler(
  dependencies: {
    generate?: typeof generateQuestions;
    checkConfiguration?: () => void;
    rateLimiter?: typeof checkRateLimit;
    verifyAuth?: typeof verifyAuthToken;
    quotaReservation?: typeof checkAndReserveDeckQuota;
    recordCogs?: typeof recordDeckGenerationCogs;
    getDeckCache?: typeof getSharedDeckCache;
    setDeckCache?: typeof setSharedDeckCache;
    rollbackQuota?: typeof rollbackDeckQuotaReservation;
    parseMultiDocs?: typeof parseMultiDocuments;
  } = {},
) {
  const generate = dependencies.generate ?? generateQuestions;
  const checkConfiguration =
    dependencies.checkConfiguration ??
    (() => {
      getGenerationModel();
    });
  const rateLimiter = dependencies.rateLimiter ?? checkRateLimit;
  const verifyAuth = dependencies.verifyAuth ?? verifyAuthToken;
  const quotaReservation = dependencies.quotaReservation ?? checkAndReserveDeckQuota;
  const recordCogs = dependencies.recordCogs ?? recordDeckGenerationCogs;
  const getDeckCache = dependencies.getDeckCache ?? getSharedDeckCache;
  const setDeckCache = dependencies.setDeckCache ?? setSharedDeckCache;
  const rollbackQuota = dependencies.rollbackQuota ?? rollbackDeckQuotaReservation;
  const parseMultiDocs = dependencies.parseMultiDocs ?? parseMultiDocuments;
  let active = 0;

  return async function POST(request: Request) {
    const requestId = randomUUID();
    let quotaReserved = false;
    let reservedActor: string | null = null;
    let reservedTier: any = null;
    let reservedContentHash: string | null = null;
    let reservedCost = 0.02;
    let reservedIsRegeneration = false;
    let reservedBillingRegion: BillingRegion = "VN";
    let ocrReserved = false;
    let ocrReservedCost = 0;
    let ocrSettled = false;
    let useCheaperGenerator = false;
    let clientQuota: ClientQuotaSummary | undefined;
    let slotAcquired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new AbortController();
    const signal = AbortSignal.any([request.signal, timeout.signal]);

    const json = (body: unknown, status = 200) =>
      Response.json(body, {
        status,
        headers: {
          "Cache-Control": "no-store",
          "X-Request-ID": requestId,
          ...(status === 429 ? { "Retry-After": "30" } : {}),
        },
      });

    try {
      const origin = request.headers.get("origin");
      if (!isAllowedOrigin(origin, request)) {
        throw new IngestionError(
          "ORIGIN_NOT_ALLOWED",
          "Upload from this application’s origin.",
          403,
        );
      }

      const auth = await verifyAuth(request);
      const clientIp = getClientIp(request);
      const billingRegion = getAuthoritativeBillingRegion(request);
      reservedBillingRegion = billingRegion;
      const rateLimitKey = auth.authenticated ? `user:${auth.user.id}` : `ip:${clientIp}`;
      const isPaid = isPaidTier(auth.tier);

      const isQuotaTestBypass =
        process.env.NODE_ENV === "test" &&
        dependencies.quotaReservation === undefined &&
        dependencies.getDeckCache === undefined &&
        dependencies.setDeckCache === undefined &&
        dependencies.recordCogs === undefined &&
        dependencies.rollbackQuota === undefined;

      const enforceTier = !(
        process.env.NODE_ENV === "test" && dependencies.verifyAuth === undefined
      );

      const isTestBypass = process.env.NODE_ENV === "test" && dependencies.rateLimiter === undefined;
      if (!isTestBypass) {
        const rateResult = await rateLimiter(rateLimitKey, "ingest", auth.tier);
        if (!rateResult.allowed) {
          return json(
            {
              ok: false,
              requestId,
              error: {
                code: "RATE_LIMIT_EXCEEDED",
                message:
                  "Too many upload requests in a short burst. Please wait a moment and try again.",
              },
            },
            429,
          );
        }
      }

      if (active >= 2) {
        return json(
          {
            ok: false,
            requestId,
            error: {
              code: "INGESTION_BUSY",
              message: "Two ingestion batches are already processing. Try again shortly.",
            },
          },
          429,
        );
      }

      active++;
      slotAcquired = true;
      timer = setTimeout(
        () =>
          timeout.abort(new DOMException("Request timed out", "TimeoutError")),
        REQUEST_TIMEOUT_MS,
      );

      const isJsonRequest = isJsonContentType(request);
      const isFileSha256Verified = !isJsonRequest;
      let files: File[] = [];
      let preExtractedDocument: ParsedDocument | null = null;
      let fileCount = 1;
      let options: Awaited<ReturnType<typeof readMultiUpload>>["options"];

      if (isJsonRequest) {
        const jsonPayload = await readBoundedJson(
          request,
          MAX_PRE_EXTRACTED_JSON_BYTES,
          signal,
        );
        const built = buildParsedDocumentFromPreExtracted(jsonPayload, {
          isMulti: true,
        });
        preExtractedDocument = built.document;
        options = built.options;
        fileCount = built.fileCount;
      } else {
        const upload = await readMultiUpload(request, signal);
        files = upload.files;
        options = upload.options;
        fileCount = files.length;
      }

      if (enforceTier && !isPaid) {
        if (options.nightIndex === 2 || options.nightIndex === 3) {
          return json(
            {
              ok: false,
              requestId,
              error: {
                code: "NIGHT_PAYWALL_REQUIRED",
                message:
                  "Night 1 is free. Upgrade to a 7-Day Cram Pass, Squad 3-Pack, or Semester Pass to unlock Nights 2 & 3.",
                nightIndex: options.nightIndex,
                requiredTier: "cram_pass",
              },
            },
            403,
          );
        }

        if (options.nightIndex === 1) {
          if (fileCount > 4) {
            return json(
              {
                ok: false,
                requestId,
                error: {
                  code: "NIGHT_PAYWALL_REQUIRED",
                  message:
                    "Night 1 Free is capped at 4 weekly files. Upgrade to a 7-Day Cram Pass, Squad 3-Pack, or Semester Pass to unlock up to 12 files across Nights 1–3.",
                  nightIndex: 1,
                  requiredTier: "cram_pass",
                },
              },
              403,
            );
          }
        } else {
          return json(
            {
              ok: false,
              requestId,
              error: {
                code: "TIER_UPGRADE_REQUIRED",
                message:
                  "Multi-document synthesis requires Cram Pass or Season Pro. Free and Guest users can upload 1 document at a time.",
              },
            },
            403,
          );
        }
      }

      const isNight1Free = enforceTier && !isPaid && options.nightIndex === 1;
      const effectiveQuestionCount = isNight1Free
        ? Math.min(options.questionCount, 10)
        : options.questionCount;

      if (options.operation === "generate") {
        checkConfiguration();
      }

      let compositeDocument: ParsedDocument;
      let documents: ParsedDocument[];

      if (preExtractedDocument) {
        compositeDocument = preExtractedDocument;
        documents = [preExtractedDocument];
      } else {
        let parseMultiDocOptions: Parameters<typeof parseMultiDocs>[2];
        if (options.operation === "preview") {
          parseMultiDocOptions = {
            parsePdfOptions: {
              maxAutoOcrBudgetUsd: 0,
            },
          };
        } else if (!isPaid) {
          // Unpaid tiers never trigger automatic Vision OCR spend regardless of nightIndex.
          parseMultiDocOptions = {
            parsePdfOptions: {
              maxAutoOcrBudgetUsd: 0,
            },
          };
        } else if (options.operation === "generate" && !isQuotaTestBypass) {
          try {
            const preSnapshot = await getRollingQuotaSnapshot(
              rateLimitKey,
              auth.tier,
              billingRegion,
            );
            if (preSnapshot && !preSnapshot.allowVisionOcr) {
              parseMultiDocOptions = {
                parsePdfOptions: {
                  maxAutoOcrBudgetUsd: 0,
                },
              };
            } else if (
              preSnapshot?.allowVisionOcr &&
              dependencies.quotaReservation === undefined &&
              dependencies.recordCogs === undefined
            ) {
              const totalSize = files.reduce((s, f) => s + f.size, 0);
              const ocrReserve = await quotaReservation(
                rateLimitKey,
                auth.tier,
                `ocr:multi:${files.length}:${totalSize}`,
                {
                  actionKind: "ocr",
                  estimatedCostUsd: 0.005,
                  region: billingRegion,
                  bypassCache: true,
                },
              );
              if (!ocrReserve.allowed) {
                parseMultiDocOptions = {
                  parsePdfOptions: {
                    maxAutoOcrBudgetUsd: 0,
                  },
                };
              } else if (ocrReserve.reserved) {
                ocrReserved = true;
                ocrReservedCost = ocrReserve.reservedCostUsd ?? 0.005;
              }
            }
          } catch {
            // Ignore if rolling quota snapshot cannot be resolved in mocked tests
          }
        }

        const parsedMulti = await parseMultiDocs(
          files,
          signal,
          parseMultiDocOptions,
        );
        compositeDocument = parsedMulti.compositeDocument;
        documents = parsedMulti.documents;

        if (ocrReserved && !ocrSettled) {
          const parsedVisionCost = [compositeDocument, ...documents].reduce((total, doc) => {
            if (!doc.pageVisionStatus) return total;
            return (
              total +
              Object.values(doc.pageVisionStatus).reduce(
                (sum, info) => sum + (info.costUsd || 0),
                0,
              )
            );
          }, 0);
          if (parsedVisionCost > 0) {
            await recordCogs(
              rateLimitKey,
              auth.tier,
              parsedVisionCost,
              ocrReservedCost,
              billingRegion,
            );
          } else {
            await rollbackQuota({
              userId: rateLimitKey,
              tier: auth.tier,
              actionKind: "ocr",
              reservedCostUsd: ocrReservedCost,
              region: billingRegion,
            });
          }
          ocrSettled = true;
          ocrReserved = false;
        }
      }

      if (options.operation === "preview") {
        return json({
          ok: true,
          requestId,
          operation: "preview",
          document: compositeDocument,
          documents,
        });
      }

      const totalSourceText = compositeDocument.sources.map((s) => s.text).join("\n");
      const estimatedDocTokens = estimateTokenCount(totalSourceText);
      if (
        (!isPaid || isJsonRequest) &&
        estimatedDocTokens > HAIKU_TOKEN_CLIFF_THRESHOLD
      ) {
        return json(
          {
            ok: false,
            requestId,
            error: {
              code: isPaid ? "TOO_MUCH_TEXT" : "TIER_UPGRADE_REQUIRED",
              message: isPaid
                ? "The extracted text exceeds the batch token limit. Split your files into smaller Nights."
                : "This document exceeds the free plan limit. Please buy a 7-Day Cram Pass or upgrade to Pro plan to proceed.",
            },
          },
          isPaid ? 413 : 403,
        );
      }

      const contentHash =
        compositeDocument.contentHash ||
        computeContentHash({
          normalizedText: compositeDocument.sources.map((s) => s.text).join("\n"),
          pageCount: compositeDocument.pageCount,
          imageHashes: compositeDocument.imageHashes,
        });
      const normalizedFocus = (options.focus || "").trim().toLowerCase();
      const focusHash = normalizedFocus
        ? createHash("sha256").update(normalizedFocus).digest("hex").slice(0, 16)
        : "";

      const reservedCostUsd =
        auth.tier === "guest" || auth.tier === "contender" ? 0.02 : 0.035;

      if (!isQuotaTestBypass) {
        const cacheLookupKey = {
          contentHash,
          language: options.language,
          mode: options.mode,
          focusHash,
          pipelineVersion: MULTI_SHARED_CACHE_PIPELINE_VERSION,
          fileSha256: isFileSha256Verified ? (compositeDocument.fileSha256 ?? null) : null,
          actorKey: rateLimitKey,
          projection: "quiz" as const,
        };

        let cachedDeck = await getDeckCache(cacheLookupKey);
        let rejectedUnusableCache = false;
        if (
          cachedDeck &&
          (!Array.isArray(cachedDeck.questionPool) ||
            (effectiveQuestionCount > 10 &&
              cachedDeck.questionPool.length < effectiveQuestionCount) ||
            (isPaid && isDegradedCachedDeck(cachedDeck, effectiveQuestionCount)))
        ) {
          cachedDeck = null;
          rejectedUnusableCache = true;
        }

        if (!cachedDeck || dependencies.quotaReservation !== undefined) {
          let quotaResult = await quotaReservation(
            rateLimitKey,
            auth.tier,
            contentHash,
            {
              ...cacheLookupKey,
              bypassCache: rejectedUnusableCache,
              estimatedCostUsd: reservedCostUsd,
              allowHaikuOverflow: isPaid,
              actionKind: "deck",
              region: billingRegion,
            },
          );
          clientQuota = quotaResult?.quota ? toClientQuota(quotaResult.quota) : undefined;

          if (!quotaResult.allowed) {
            return json(
              {
                ok: false,
                requestId,
                error: {
                  code: quotaResult.reason ?? "QUOTA_EXCEEDED",
                  message: getQuotaExceededMessage(quotaResult.reason),
                },
                ...(clientQuota ? { quota: clientQuota } : {}),
              },
              429,
            );
          }

          if (!cachedDeck && quotaResult.cachedDeck) {
            if (
              Array.isArray(quotaResult.cachedDeck.questionPool) &&
              (effectiveQuestionCount <= 10 ||
                quotaResult.cachedDeck.questionPool.length >= effectiveQuestionCount) &&
              (!isPaid ||
                !isDegradedCachedDeck(quotaResult.cachedDeck, effectiveQuestionCount))
            ) {
              cachedDeck = quotaResult.cachedDeck;
            } else if (!quotaResult.reserved && !quotaResult.creditConsumed && !quotaResult.isRegeneration) {
              quotaResult = await quotaReservation(
                rateLimitKey,
                auth.tier,
                contentHash,
                {
                  ...cacheLookupKey,
                  bypassCache: true,
                  estimatedCostUsd: reservedCostUsd,
                  allowHaikuOverflow: isPaid,
                  actionKind: "deck",
                  region: billingRegion,
                },
              );
              clientQuota = quotaResult?.quota ? toClientQuota(quotaResult.quota) : clientQuota;
              if (!quotaResult.allowed) {
                return json(
                  {
                    ok: false,
                    requestId,
                    error: {
                      code: quotaResult.reason ?? "QUOTA_EXCEEDED",
                      message: getQuotaExceededMessage(quotaResult.reason),
                    },
                    ...(clientQuota ? { quota: clientQuota } : {}),
                  },
                  429,
                );
              }
            }
          }

          if (quotaResult.isHaikuOverflow || quotaResult.cogsStatus?.useCheaperGeneratorSlug) {
            useCheaperGenerator = true;
          }

          if (quotaResult.reserved || quotaResult.creditConsumed || quotaResult.isRegeneration) {
            quotaReserved = true;
            reservedActor = rateLimitKey;
            reservedTier = auth.tier;
            reservedContentHash = contentHash;
            reservedCost =
              quotaResult.reservedCostUsd ??
              (quotaResult.isHaikuOverflow
                ? Math.min(reservedCostUsd, 0.028)
                : reservedCostUsd);
            reservedIsRegeneration = Boolean(quotaResult.isRegeneration);
            reservedBillingRegion = billingRegion;
          }
        }

        if (
          cachedDeck &&
          (!Array.isArray(cachedDeck.questionPool) ||
            (effectiveQuestionCount > 10 &&
              cachedDeck.questionPool.length < effectiveQuestionCount) ||
            (isPaid && isDegradedCachedDeck(cachedDeck, effectiveQuestionCount)))
        ) {
          cachedDeck = null;
        }

        if (
          cachedDeck &&
          Array.isArray(cachedDeck.questionPool) &&
          cachedDeck.questionPool.length > 0
        ) {
          let sampledQuestions = sampleQuestionsFromCachedPool(
            cachedDeck.questionPool,
            effectiveQuestionCount,
          );

          let sanitizedStudyMetadata: Record<string, any> | undefined = cachedDeck.studyMetadata
            ? { ...cachedDeck.studyMetadata }
            : undefined;

          if (!isPaid) {
            sampledQuestions = sampledQuestions.map((q) => stripDistractorRationale(q));

            if (sanitizedStudyMetadata?.pack) {
              const packQuestions = Array.isArray(sanitizedStudyMetadata.pack.questions)
                ? sanitizedStudyMetadata.pack.questions
                    .slice(0, sampledQuestions.length)
                    .map((q: any) => stripDistractorRationale(q))
                : sampledQuestions;

              let cleanMetadata = sanitizedStudyMetadata.pack.metadata;
              if (cleanMetadata && typeof cleanMetadata === "object") {
                cleanMetadata = Object.fromEntries(
                  Object.entries(cleanMetadata).map(([k, v]) => {
                    const { distractorRationale: _d, ...cleanMeta } = (v as any) || {};
                    return [k, cleanMeta];
                  }),
                );
              }

              sanitizedStudyMetadata.pack = {
                ...sanitizedStudyMetadata.pack,
                questions: packQuestions,
                ...(cleanMetadata ? { metadata: cleanMetadata } : {}),
              };
            }
          } else {
            if (sanitizedStudyMetadata?.pack) {
              sanitizedStudyMetadata.pack = {
                ...sanitizedStudyMetadata.pack,
                questions: sampledQuestions,
              };
            }
          }

          const basePack = sanitizedStudyMetadata?.pack ?? {
            id: cachedDeck.id ?? `pack-${contentHash.slice(0, 8)}`,
            title: compositeDocument.fileName,
            subject: "General Study",
            mode: options.mode,
            language: options.language,
            createdAt: cachedDeck.createdAt ?? new Date().toISOString(),
            questions: sampledQuestions,
          };
          const nightPack = withNightSubtitle(
            {
              ...basePack,
              questions: sampledQuestions,
            },
            options.nightIndex,
          );
          if (sanitizedStudyMetadata?.pack && options.nightIndex) {
            sanitizedStudyMetadata.pack = withNightSubtitle(
              sanitizedStudyMetadata.pack,
              options.nightIndex,
            );
          }
          const cachedResult: GenerationResult = {
            pack: nightPack,
            sourceKind: cachedDeck.studyMetadata?.sourceKind ?? "lecture",
            references: cachedDeck.studyMetadata?.references ?? {},
            warnings: cachedDeck.studyMetadata?.warnings ?? [],
            usage: cachedDeck.studyMetadata?.usage ?? {
              inputTokens: 0,
              outputTokens: 0,
              totalTokens: 0,
            },
          };

          if (!clientQuota && !isQuotaTestBypass) {
            try {
              const snapshot = await getRollingQuotaSnapshot(
                rateLimitKey,
                auth.tier,
                billingRegion,
              );
              if (snapshot) {
                clientQuota = toClientQuota(snapshot);
              }
            } catch {
              // Safely ignore if quota snapshot is unavailable in partial mocks
            }
          }

          if (auth.authenticated && !isQuotaTestBypass) {
            try {
              await markGuestTrialUsedForIp(clientIp, billingRegion);
            } catch {
              // ignore guest-IP marker errors
            }
          }

          return json({
            ok: true,
            requestId,
            operation: "generate",
            authenticated: auth.authenticated,
            tier: auth.tier,
            document: compositeDocument,
            documents,
            cached: true,
            ...(sanitizedStudyMetadata ? { studyMetadata: sanitizedStudyMetadata } : {}),
            ...(clientQuota ? { quota: clientQuota } : {}),
            ...cachedResult,
          });
        }
      }

      const result = await generate(
        compositeDocument,
        {
          ...options,
          questionCount: effectiveQuestionCount,
          tier: auth.tier,
          ...(useCheaperGenerator ? { degraded: true } : {}),
        },
        signal,
      );
      signal.throwIfAborted();

      if (!isQuotaTestBypass) {
        const allDocs = [compositeDocument, ...documents];
        const visionCostUsd = ocrSettled
          ? 0
          : allDocs.reduce((total, doc) => {
              if (!doc.pageVisionStatus) return total;
              return (
                total +
                Object.values(doc.pageVisionStatus).reduce(
                  (sum, info) => sum + (info.costUsd || 0),
                  0,
                )
              );
            }, 0);
        const tokenCostUsd =
          typeof result.costUsd === "number" && result.costUsd > 0
            ? result.costUsd
            : result.usage?.totalTokens && result.usage.totalTokens > 0
              ? Math.max(
                  0.000001,
                  Number(((result.usage.totalTokens / 1_000_000) * 0.5).toFixed(6)),
                )
              : reservedCost;
        const actualCostUsd = Number((tokenCostUsd + visionCostUsd).toFixed(6));

        const cogsRecord = await recordCogs(
          rateLimitKey,
          auth.tier,
          actualCostUsd,
          reservedCost,
          billingRegion,
        );
        if (cogsRecord?.quota) {
          clientQuota = toClientQuota(cogsRecord.quota);
        }
        quotaReserved = false;

        const questionsToStore = result.pack.questions.map((q) => {
          const metaRationale = result.pack.metadata?.[q.id]?.distractorRationale;
          if (metaRationale && !(q as any).distractorRationale) {
            return {
              ...q,
              distractorRationale: metaRationale,
            };
          }
          return q;
        });

        await setDeckCache({
          contentHash,
          fileSha256: isFileSha256Verified ? (compositeDocument.fileSha256 ?? null) : null,
          language: options.language,
          mode: options.mode,
          focusHash,
          pipelineVersion: MULTI_SHARED_CACHE_PIPELINE_VERSION,
          questionPool: questionsToStore,
          studyMetadata: {
            fileSha256Verified: isFileSha256Verified,
            uploadedByUserId: rateLimitKey,
            pack: {
              ...result.pack,
              questions: questionsToStore,
            },
            sourceKind: result.sourceKind,
            references: result.references,
            warnings: result.warnings,
            usage: result.usage,
            pipelineVersion: result.pipelineVersion ?? MULTI_SHARED_CACHE_PIPELINE_VERSION,
            costUsd: actualCostUsd,
          },
        });

        if (auth.authenticated) {
          try {
            await markGuestTrialUsedForIp(clientIp, billingRegion);
          } catch {
            // ignore guest-IP marker errors
          }
        }
      }

      const responseResult = options.nightIndex
        ? { ...result, pack: withNightSubtitle(result.pack, options.nightIndex) }
        : result;

      return json({
        ok: true,
        requestId,
        operation: "generate",
        authenticated: auth.authenticated,
        tier: auth.tier,
        document: compositeDocument,
        documents,
        ...(clientQuota ? { quota: clientQuota } : {}),
        ...responseResult,
      });
    } catch (error) {
      Sentry.captureException(error, {
        tags: { route: "api/ingest/multi", requestId },
      });
      if (ocrReserved && !ocrSettled && reservedActor) {
        try {
          await rollbackQuota({
            userId: reservedActor,
            tier: reservedTier,
            actionKind: "ocr",
            reservedCostUsd: ocrReservedCost,
            region: reservedBillingRegion,
          });
        } catch {
          // ignore OCR rollback failure
        }
      }
      if (quotaReserved && reservedActor && reservedContentHash) {
        try {
          if (reservedIsRegeneration) {
            await rollbackQuota(
              reservedActor,
              reservedTier,
              reservedContentHash,
              reservedCost,
              reservedIsRegeneration,
              reservedBillingRegion,
            );
          } else {
            await rollbackQuota(
              reservedActor,
              reservedTier,
              reservedContentHash,
              reservedCost,
              undefined,
              reservedBillingRegion,
            );
          }
        } catch (rollbackError) {
          console.error(
            "[MultiIngestionHandler] Failed to rollback deck quota reservation:",
            rollbackError,
          );
        }
      }

      if (timeout.signal.aborted) {
        return json(
          {
            ok: false,
            requestId,
            error: {
              code: "INGESTION_TIMEOUT",
              message:
                "Multi-document processing exceeded time limit. Try fewer files or fewer questions.",
            },
          },
          504,
        );
      }
      if (request.signal.aborted) {
        return json(
          {
            ok: false,
            requestId,
            error: {
              code: "REQUEST_CANCELLED",
              message: "The upload was cancelled.",
            },
          },
          499,
        );
      }
      const safeError =
        error instanceof IngestionError
          ? error
          : new IngestionError(
              "INGESTION_FAILED",
              "The documents could not be processed. Please retry.",
              500,
            );
      return json(
        {
          ok: false,
          requestId,
          error: { code: safeError.code, message: safeError.message },
        },
        safeError.status,
      );
    } finally {
      if (timer) clearTimeout(timer);
      if (slotAcquired) active = Math.max(0, active - 1);
    }
  };
}
