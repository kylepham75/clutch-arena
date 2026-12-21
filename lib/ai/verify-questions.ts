import "server-only";
import { asSchema, generateObject, jsonSchema, type LanguageModel } from "ai";
import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import {
  assertCrossFamilyVerifier,
  DEFAULT_GENERATOR_SLUG,
  DEFAULT_VERIFIER_SLUG,
  EPHEMERAL_CACHE_PROVIDER_OPTIONS,
  estimateModelCostUsd,
  extractOpenRouterProvenance,
  FALLBACK_VERIFIER_SLUG,
  getFallbackVerifierModel,
  getModelFamily,
  getVerifierModel,
} from "@/lib/ai/provider";
import { IngestionError } from "@/lib/ingestion/errors";
import {
  RequestDeadlineBudget,
  MIN_FALLBACK_REMAINING_MS,
  withSameSlugRetry,
  isSlugCircuitOpen,
  recordSlugFailure,
  recordSlugSuccess,
} from "./resilience";
import {
  buildAiTelemetry,
  traceLlmCall,
  type LlmTraceMeta,
  type LlmUsageSnapshot,
} from "./tracing";

// ============================================================================
// Constants & Types
// ============================================================================

export const CONCEPT_VARIANT_ID_SUFFIX = "::conceptVariant";
export const MAX_VERIFIER_ITEMS_PER_CALL = 20;

export function getConceptVariantBlindId(questionId: string): string {
  return `${questionId}${CONCEPT_VARIANT_ID_SUFFIX}`;
}

export interface VerifiableConceptVariantInput {
  question: string;
  options: [string, string, string, string] | readonly string[];
  correctIndex: number;
  explanation?: string;
  quote?: string;
  excerpt?: string;
  financeSpec?: unknown;
  solverComputed?: boolean;
  [key: string]: unknown;
}

export interface VerifiableQuestionInput {
  id: string;
  question: string;
  options: [string, string, string, string] | readonly string[];
  correctIndex: number;
  explanation?: string;
  quote?: string;
  excerpt?: string;
  sourceId?: string;
  sourceText?: string;
  financeSpec?: unknown;
  solverComputed?: boolean;
  conceptVariant?: VerifiableConceptVariantInput;
  [key: string]: unknown;
}

export interface BlindQuestionPayload {
  id: string;
  question: string;
  options: [string, string, string, string];
  sourceText?: string;
}

export interface StripAnswerKeyOptions {
  includeConceptVariants?: boolean;
  sourcesById?: Record<string, string>;
}

// ============================================================================
// Schemas
// ============================================================================

export const blindVerificationVerdictSchema = z.object({
  id: z.string().min(1),
  selectedIndex: z.number().int().min(-1).max(3),
  isAmbiguous: z.boolean(),
  confidence: z.enum(["high", "medium", "low"]).optional().default("high"),
  reason: z.string().trim().max(200),
  isGrounded: z.boolean().optional().default(true),
  duplicateOfId: z.string().nullable().optional().default(null),
});

export const blindVerificationBatchSchema = z.object({
  verdicts: z.array(blindVerificationVerdictSchema),
});

export type BlindVerificationVerdict = {
  id: string;
  selectedIndex: number;
  isAmbiguous: boolean;
  confidence?: "high" | "medium" | "low";
  reason: string;
  isGrounded?: boolean;
  duplicateOfId?: string | null;
};
export type BlindVerificationBatch = z.infer<
  typeof blindVerificationBatchSchema
>;

const baseVerificationJsonSchema = structuredClone(
  asSchema(blindVerificationBatchSchema).jsonSchema,
) as Record<string, any>;

if (baseVerificationJsonSchema?.properties?.verdicts?.items?.properties) {
  baseVerificationJsonSchema.properties.verdicts.items.required = Object.keys(
    baseVerificationJsonSchema.properties.verdicts.items.properties,
  );
}

export const strictBlindVerificationBatchSchema =
  jsonSchema<BlindVerificationBatch>(baseVerificationJsonSchema, {
    validate: (value) => {
      const parsed = blindVerificationBatchSchema.safeParse(value);
      return parsed.success
        ? { success: true, value: parsed.data }
        : { success: false, error: parsed.error };
    },
  });

// ============================================================================
// Keyless Payload Builder
// ============================================================================

function normalizeOptionsTuple(
  options: readonly string[],
): [string, string, string, string] {
  return [
    String(options[0] ?? "").trim(),
    String(options[1] ?? "").trim(),
    String(options[2] ?? "").trim(),
    String(options[3] ?? "").trim(),
  ];
}

/**
 * Strips `correctIndex`, `explanation`, `quote`, `excerpt`, `financeSpec`, and all
 * answer-key metadata so the blind verifier sees ONLY `{ id, question, options }`
 * (plus optional `sourceText` when provided for grounded factual verification).
 */
export function stripAnswerKeyForBlindSolve(
  input: VerifiableQuestionInput | readonly VerifiableQuestionInput[],
  options?: StripAnswerKeyOptions,
): BlindQuestionPayload[] {
  const items = Array.isArray(input) ? input : [input];
  const includeVariants = options?.includeConceptVariants ?? true;
  const sourcesById = options?.sourcesById;
  const payload: BlindQuestionPayload[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const id = String(item.id || `item-${i}`).trim();
    const rawSourceText =
      typeof item.sourceText === "string" && item.sourceText.trim()
        ? item.sourceText.trim()
        : typeof item.sourceId === "string" &&
            sourcesById &&
            typeof sourcesById[item.sourceId] === "string" &&
            sourcesById[item.sourceId].trim()
          ? sourcesById[item.sourceId].trim()
          : undefined;

    const basePayload: BlindQuestionPayload = {
      id,
      question: String(item.question ?? "").trim(),
      options: normalizeOptionsTuple(item.options),
      ...(rawSourceText ? { sourceText: rawSourceText } : {}),
    };
    payload.push(basePayload);

    if (includeVariants && item.conceptVariant) {
      const variantPayload: BlindQuestionPayload = {
        id: getConceptVariantBlindId(id),
        question: String(item.conceptVariant.question ?? "").trim(),
        options: normalizeOptionsTuple(item.conceptVariant.options),
        ...(rawSourceText ? { sourceText: rawSourceText } : {}),
      };
      payload.push(variantPayload);
    }
  }

  return payload;
}

export interface BuildBlindVerificationPromptOptions {
  priorQuestionStems?:
    | readonly string[]
    | readonly { id: string; stem: string }[];
}

export const BLIND_VERIFIER_SYSTEM_PROMPT = [
  "You are an independent, adversarial blind exam verifier.",
  "Solve each multiple-choice question below from scratch using ONLY the provided question stem, options (indexed 0, 1, 2, 3), and optional sourceText.",
  "Rules:",
  "1. Select the single best option index (0, 1, 2, or 3). If NO option is valid or the question is unsolvable, set selectedIndex to -1.",
  "2. Set isAmbiguous to true if two or more options are defensible, if none of the options are correct, or if the question stem is underspecified or contradictory.",
  "3. Grounding & Anti-Hallucination (isGrounded: boolean):",
  "   - Set isGrounded to false if a question requires or asserts facts/claims contradicted by or completely absent from its sourceText (when sourceText is provided and non-empty).",
  "   - Set isGrounded to true when grounded in sourceText (or if sourceText is empty or omitted).",
  "4. Semantic Deduplication (duplicateOfId: string | null):",
  "   - IDs ending with '::conceptVariant' are intentional paired concept variants of their parent question ID. A concept variant MUST NOT be marked as a duplicate of its own parent question.",
  "   - Only mark base questions that duplicate another base question's core question or test point, setting duplicateOfId to that earlier question's id, or null if unique.",
  "5. Keep reason concise (at most 200 characters).",
].join("\n");

function buildBlindVerificationUserPayload(
  blindItems: readonly BlindQuestionPayload[],
  options?: BuildBlindVerificationPromptOptions,
): string {
  const parts: string[] = [];

  if (options?.priorQuestionStems && options.priorQuestionStems.length > 0) {
    parts.push(
      "Prior questions verified in earlier batches (for cross-chunk duplicate detection):",
      JSON.stringify(options.priorQuestionStems, null, 2),
      "",
    );
  }

  parts.push(
    "Questions to solve blindly:",
    JSON.stringify(blindItems, null, 2),
  );

  return parts.join("\n");
}

export function buildBlindVerificationPrompt(
  blindItems: readonly BlindQuestionPayload[],
  options?: BuildBlindVerificationPromptOptions,
): string {
  return [
    BLIND_VERIFIER_SYSTEM_PROMPT,
    "",
    buildBlindVerificationUserPayload(blindItems, options),
  ].join("\n");
}

export function normalizeQuestionStem(text: string): string {
  return (text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ============================================================================
// Silent Drop Filter
// ============================================================================

export interface FilterBlindVerifiedOptions {
  skipSolverComputed?: boolean;
  requireConceptVariantVerdict?: boolean;
}

export interface FilterBlindVerifiedResult<
  T extends VerifiableQuestionInput = VerifiableQuestionInput,
> {
  verifiedQuestions: T[];
  verifiedIds: string[];
  droppedIds: string[];
  rejectedIds?: string[];
  duplicateIds?: string[];
}

function findVariantVerdict(
  verdictById: Map<string, BlindVerificationVerdict>,
  questionId: string,
): BlindVerificationVerdict | undefined {
  return (
    verdictById.get(getConceptVariantBlindId(questionId)) ??
    verdictById.get(`${questionId}:conceptVariant`) ??
    verdictById.get(`${questionId}#conceptVariant`) ??
    verdictById.get(`${questionId}:variant`) ??
    verdictById.get(`${questionId}#variant`) ??
    verdictById.get(`${questionId}-variant`)
  );
}

/**
 * Silently drops any question where:
 * - The blind solver's `selectedIndex !== question.correctIndex`, OR
 * - `isAmbiguous === true`, OR
 * - `isGrounded === false`, OR
 * - Semantic or deterministic duplicate detected (`duplicateOfId` or identical stem), OR
 * - If `conceptVariant` was also blind-solved, its `selectedIndex !== question.conceptVariant.correctIndex`, `isAmbiguous === true`, or `isGrounded === false`.
 */
export function filterBlindVerifiedQuestions<
  T extends VerifiableQuestionInput,
>(
  questions: readonly T[],
  verdicts: readonly BlindVerificationVerdict[],
  options?: FilterBlindVerifiedOptions,
): FilterBlindVerifiedResult<T> {
  const verdictById = new Map<string, BlindVerificationVerdict>();
  for (const verdict of verdicts) {
    verdictById.set(verdict.id, verdict);
  }

  const allQuestionIds = new Set(questions.map((q) => q.id));
  const seenStems = new Set<string>();

  const verifiedQuestions: T[] = [];
  const verifiedIds: string[] = [];
  const droppedIds: string[] = [];
  const duplicateIds: string[] = [];

  for (const question of questions) {
    const isBaseSolverComputed =
      Boolean(options?.skipSolverComputed) && question.solverComputed === true;

    if (!isBaseSolverComputed) {
      const baseVerdict = verdictById.get(question.id);
      if (
        !baseVerdict ||
        baseVerdict.isAmbiguous === true ||
        baseVerdict.selectedIndex < 0 ||
        baseVerdict.selectedIndex !== question.correctIndex ||
        baseVerdict.isGrounded === false
      ) {
        droppedIds.push(question.id);
        continue;
      }

      // Semantic duplicate check via LLM duplicateOfId
      const dupId =
        typeof baseVerdict.duplicateOfId === "string" &&
        baseVerdict.duplicateOfId.trim()
          ? baseVerdict.duplicateOfId.trim()
          : null;

      if (dupId !== null) {
        const isSelf =
          dupId === question.id ||
          dupId === getConceptVariantBlindId(question.id) ||
          dupId.startsWith(`${question.id}::`);

        const referencesBatchItem =
          !isSelf &&
          (allQuestionIds.has(dupId) ||
            allQuestionIds.has(dupId.replace(CONCEPT_VARIANT_ID_SUFFIX, "")));

        if (referencesBatchItem) {
          droppedIds.push(question.id);
          duplicateIds.push(question.id);
          continue;
        }
      }
    }

    // Deterministic stem/question deduplication
    const normalizedStem = normalizeQuestionStem(question.question);
    if (normalizedStem && seenStems.has(normalizedStem)) {
      droppedIds.push(question.id);
      duplicateIds.push(question.id);
      continue;
    }

    if (question.conceptVariant) {
      const isVariantSolverComputed =
        Boolean(options?.skipSolverComputed) &&
        (question.conceptVariant.solverComputed === true ||
          (question.solverComputed === true &&
            question.conceptVariant.solverComputed !== false));

      if (!isVariantSolverComputed) {
        const variantVerdict = findVariantVerdict(verdictById, question.id);
        if (variantVerdict) {
          if (
            variantVerdict.isAmbiguous === true ||
            variantVerdict.selectedIndex < 0 ||
            variantVerdict.selectedIndex !==
              question.conceptVariant.correctIndex ||
            variantVerdict.isGrounded === false
          ) {
            droppedIds.push(question.id);
            continue;
          }
        } else if (options?.requireConceptVariantVerdict) {
          droppedIds.push(question.id);
          continue;
        }
      }
    }

    if (normalizedStem) {
      seenStems.add(normalizedStem);
    }
    verifiedQuestions.push(question);
    verifiedIds.push(question.id);
  }

  return {
    verifiedQuestions,
    verifiedIds,
    droppedIds,
    rejectedIds: droppedIds,
    duplicateIds,
  };
}

// ============================================================================
// Cross-Family Blind Verifier Execution
// ============================================================================

export interface VerifyQuestionsBlindlyOptions {
  generatorSlug?: string;
  verifierSlug?: string;
  fallbackVerifierSlug?: string;
  verifierModel?: LanguageModel;
  fallbackVerifierModel?: LanguageModel;
  sourcesById?: Record<string, string>;
  includeConceptVariants?: boolean;
  requireConceptVariantVerdict?: boolean;
  skipSolverComputed?: boolean;
  allowUnconfiguredSkip?: boolean;
  allowFallbacks?: boolean;
  signal?: AbortSignal;
  deadline?: RequestDeadlineBudget;
}

export interface BlindVerificationUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

export interface VerifyQuestionsBlindlyResult<
  T extends VerifiableQuestionInput = VerifiableQuestionInput,
> {
  verifiedQuestions: T[];
  verifiedIds: string[];
  droppedIds: string[];
  rejectedIds?: string[];
  duplicateIds?: string[];
  verdicts: BlindVerificationVerdict[];
  servedVerifierModel: string | null;
  costUsd: number;
  usage: BlindVerificationUsage;
  skipped?: boolean;
}

export function chunkBlindQuestionsForVerification(
  items: readonly BlindQuestionPayload[],
  maxItemsPerCall = MAX_VERIFIER_ITEMS_PER_CALL,
): BlindQuestionPayload[][] {
  if (items.length <= maxItemsPerCall) {
    return [items.slice()];
  }

  // Group items into atomic units: base question + its paired concept variant (if present)
  const units: BlindQuestionPayload[][] = [];
  let i = 0;
  while (i < items.length) {
    const current = items[i];
    const unit: BlindQuestionPayload[] = [current];
    if (
      i + 1 < items.length &&
      items[i + 1].id === getConceptVariantBlindId(current.id)
    ) {
      unit.push(items[i + 1]);
      i += 2;
    } else {
      i += 1;
    }
    units.push(unit);
  }

  const chunks: BlindQuestionPayload[][] = [];
  let currentChunk: BlindQuestionPayload[] = [];

  for (const unit of units) {
    if (
      currentChunk.length > 0 &&
      currentChunk.length + unit.length > maxItemsPerCall
    ) {
      chunks.push(currentChunk);
      currentChunk = [];
    }
    currentChunk.push(...unit);
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  return chunks;
}

function selectSafeFallbackVerifierSlug(
  generatorSlug: string,
  explicitFallbackSlug?: string,
): string {
  if (explicitFallbackSlug?.trim()) {
    return explicitFallbackSlug.trim();
  }
  const envFallback = process.env.OPENROUTER_FALLBACK_VERIFIER_MODEL?.trim();
  if (envFallback) {
    return envFallback;
  }

  const genFamily = getModelFamily(generatorSlug);
  const defaultFallbackFamily = getModelFamily(FALLBACK_VERIFIER_SLUG);
  if (genFamily !== defaultFallbackFamily && defaultFallbackFamily !== "anthropic") {
    return FALLBACK_VERIFIER_SLUG;
  }

  // Under no circumstance should a verifier fallback be in the Anthropic family
  if (
    getModelFamily(DEFAULT_VERIFIER_SLUG) !== genFamily &&
    getModelFamily(DEFAULT_VERIFIER_SLUG) !== "anthropic"
  ) {
    return DEFAULT_VERIFIER_SLUG;
  }
  return FALLBACK_VERIFIER_SLUG;
}

function resolveSafeFallbackVerifier(
  generatorSlug: string,
  options?: VerifyQuestionsBlindlyOptions,
): { fallbackSlug: string; fallbackModel: LanguageModel | undefined } {
  const fallbackSlug = selectSafeFallbackVerifierSlug(
    generatorSlug,
    options?.fallbackVerifierSlug,
  );
  assertCrossFamilyVerifier(generatorSlug, fallbackSlug);

  if (getModelFamily(fallbackSlug) === "anthropic") {
    throw new IngestionError(
      "CROSS_FAMILY_VIOLATION",
      `Fallback verifier "${fallbackSlug}" is in the Anthropic family. Verifier must never fall back into Anthropic.`,
      400,
    );
  }

  const fallbackModel =
    options?.fallbackVerifierModel ??
    (options?.verifierModel && !options?.fallbackVerifierSlug
      ? undefined
      : getFallbackVerifierModel({
          generatorSlug,
          modelOverride: fallbackSlug,
        }));

  return { fallbackSlug, fallbackModel };
}

function deriveSafeFailoverCode(err: unknown, fallback = "PRIMARY_FAILED"): string {
  if (err && typeof err === "object") {
    const candidate = err as { code?: unknown; name?: unknown };
    if (typeof candidate.code === "string" && candidate.code.trim().length > 0) {
      return candidate.code.trim();
    }
    if (typeof candidate.code === "number" && Number.isFinite(candidate.code)) {
      return String(candidate.code);
    }
    if (typeof candidate.name === "string" && candidate.name.trim().length > 0) {
      return candidate.name.trim();
    }
  }
  return fallback;
}

function extractVerifierSpanUsage(
  result: unknown,
  model: LanguageModel,
  slug: string,
): LlmUsageSnapshot {
  const provenance = extractOpenRouterProvenance(result);
  const rawUsage = (result as { usage?: Record<string, unknown> } | null)?.usage;
  const inputTokens =
    typeof rawUsage?.inputTokens === "number"
      ? rawUsage.inputTokens
      : typeof rawUsage?.promptTokens === "number"
        ? rawUsage.promptTokens
        : 0;
  const outputTokens =
    typeof rawUsage?.outputTokens === "number"
      ? rawUsage.outputTokens
      : typeof rawUsage?.completionTokens === "number"
        ? rawUsage.completionTokens
        : 0;
  const totalTokens =
    typeof rawUsage?.totalTokens === "number"
      ? rawUsage.totalTokens
      : inputTokens + outputTokens;
  const modelIdFromInstance =
    typeof (model as unknown as { modelId?: unknown })?.modelId === "string"
      ? ((model as unknown as { modelId: string }).modelId || "").trim() || null
      : null;
  const servedModel = provenance.servedModel || modelIdFromInstance || slug || null;
  const hasTokens = inputTokens > 0 || outputTokens > 0 || totalTokens > 0;
  const costUsd =
    provenance.costUsd > 0
      ? provenance.costUsd
      : hasTokens
        ? estimateModelCostUsd(servedModel, { inputTokens, outputTokens, totalTokens })
        : 0;
  return {
    servedModel,
    inputTokens,
    outputTokens,
    totalTokens,
    costUsd: Number(costUsd.toFixed(6)),
  };
}

async function invokeBlindVerifierModel(
  model: LanguageModel,
  slug: string,
  messages: NonNullable<Parameters<typeof generateObject>[0]["messages"]>,
  options?: VerifyQuestionsBlindlyOptions,
  traceInfo?: { attempt?: number; failoverReason?: string },
): Promise<
  Awaited<
    ReturnType<typeof generateObject<typeof strictBlindVerificationBatchSchema>>
  >
> {
  const traceMeta: LlmTraceMeta = {
    role: "quiz_verifier",
    slug:
      slug ||
      String((model as unknown as { modelId?: unknown })?.modelId || "unknown"),
    attempt: traceInfo?.attempt ?? 1,
    ...(traceInfo?.failoverReason ? { failoverReason: traceInfo.failoverReason } : {}),
  };

  try {
    const result = await withSameSlugRetry(
      () =>
        traceLlmCall(
          traceMeta,
          () =>
            generateObject({
              model,
              schema: strictBlindVerificationBatchSchema,
              temperature: 0.0,
              maxOutputTokens: 8_192,
              messages,
              allowSystemInMessages: true,
              abortSignal: options?.signal,
              maxRetries: 0,
              experimental_telemetry: buildAiTelemetry(traceMeta),
            }),
          (res) => extractVerifierSpanUsage(res, model, slug),
        ),
      {
        maxRetries: 1,
        signal: options?.signal,
        deadline: options?.deadline,
        slug,
      },
    );
    await recordSlugSuccess(slug);
    return result;
  } catch (err) {
    if (!options?.signal?.aborted) {
      await recordSlugFailure(slug, err);
    }
    throw err;
  }
}

export async function verifyQuestionsBlindly<
  T extends VerifiableQuestionInput,
>(
  questions: readonly T[],
  options?: VerifyQuestionsBlindlyOptions,
): Promise<VerifyQuestionsBlindlyResult<T>> {
  const emptyUsage: BlindVerificationUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  if (questions.length === 0) {
    return {
      verifiedQuestions: [],
      verifiedIds: [],
      droppedIds: [],
      rejectedIds: [],
      duplicateIds: [],
      verdicts: [],
      servedVerifierModel: null,
      costUsd: 0,
      usage: emptyUsage,
    };
  }

  const generatorSlug =
    options?.generatorSlug?.trim() ||
    process.env.OPENROUTER_GENERATOR_MODEL?.trim() ||
    DEFAULT_GENERATOR_SLUG;

  const verifierSlug =
    options?.verifierSlug?.trim() ||
    process.env.OPENROUTER_VERIFIER_MODEL?.trim() ||
    DEFAULT_VERIFIER_SLUG;

  // Enforce strict cross-family separation between generator and primary verifier
  assertCrossFamilyVerifier(generatorSlug, verifierSlug);

  // Filter out items that do not need LLM verification when skipSolverComputed is enabled
  const questionsForLlm = options?.skipSolverComputed
    ? questions.filter(
        (q) =>
          q.solverComputed !== true ||
          (Boolean(q.conceptVariant) &&
            options?.includeConceptVariants !== false &&
            q.conceptVariant?.solverComputed === false),
      )
    : [...questions];

  if (questionsForLlm.length === 0) {
    return {
      verifiedQuestions: [...questions],
      verifiedIds: questions.map((q) => q.id),
      droppedIds: [],
      rejectedIds: [],
      duplicateIds: [],
      verdicts: [],
      servedVerifierModel: null,
      costUsd: 0,
      usage: emptyUsage,
      skipped: true,
    };
  }

  let primaryModel: LanguageModel;
  try {
    primaryModel =
      options?.verifierModel ??
      getVerifierModel({
        generatorSlug,
        modelOverride: verifierSlug,
      });
  } catch (err) {
    if (
      options?.allowUnconfiguredSkip &&
      err instanceof IngestionError &&
      err.code === "AI_NOT_CONFIGURED"
    ) {
      return {
        verifiedQuestions: [...questions],
        verifiedIds: questions.map((q) => q.id),
        droppedIds: [],
        rejectedIds: [],
        duplicateIds: [],
        verdicts: [],
        servedVerifierModel: null,
        costUsd: 0,
        usage: emptyUsage,
        skipped: true,
      };
    }
    throw err;
  }

  const blindPayload = stripAnswerKeyForBlindSolve(questionsForLlm, {
    includeConceptVariants: options?.includeConceptVariants,
    sourcesById: options?.sourcesById,
  });

  const chunks = chunkBlindQuestionsForVerification(
    blindPayload,
    MAX_VERIFIER_ITEMS_PER_CALL,
  );

  let activeSlug = verifierSlug;
  let activeModel: LanguageModel = primaryModel;
  const allowFallbacks =
    options?.allowFallbacks ??
    (options?.fallbackVerifierModel !== undefined);
  let usingFallback = false;
  let activeFailoverReason: string | undefined;
  const allVerdicts: BlindVerificationVerdict[] = [];
  let servedVerifierModel: string | null = null;
  let totalCostUsd = 0;
  let totalInputTokens: number | null = null;
  let totalOutputTokens: number | null = null;
  let totalCombinedTokens: number | null = null;

  const priorBaseQuestions: { id: string; stem: string }[] = [];

  for (let c = 0; c < chunks.length; c++) {
    const chunkItems = chunks[c];
    const batchUserPayload = buildBlindVerificationUserPayload(chunkItems, {
      priorQuestionStems:
        priorBaseQuestions.length > 0 ? priorBaseQuestions : undefined,
    });
    const verifierMessages = [
      {
        role: "system" as const,
        content: BLIND_VERIFIER_SYSTEM_PROMPT,
        providerOptions: EPHEMERAL_CACHE_PROVIDER_OPTIONS,
      },
      {
        role: "user" as const,
        content: batchUserPayload,
      },
    ];

    if (!usingFallback && allowFallbacks) {
      const primaryOpen = await isSlugCircuitOpen(activeSlug);
      if (primaryOpen) {
        const { fallbackSlug, fallbackModel } = resolveSafeFallbackVerifier(
          generatorSlug,
          options,
        );
        if (fallbackModel) {
          console.warn(
            `[verifyQuestionsBlindly] Primary verifier circuit open for ${activeSlug}; skipping directly to cross-family fallback ${fallbackSlug}.`,
          );
          activeSlug = fallbackSlug;
          activeModel = fallbackModel;
          usingFallback = true;
          activeFailoverReason = "CIRCUIT_OPEN";
        }
      }
    }

    let rawResult: Awaited<
      ReturnType<typeof generateObject<typeof strictBlindVerificationBatchSchema>>
    >;

    try {
      rawResult = await invokeBlindVerifierModel(
        activeModel,
        activeSlug,
        verifierMessages,
        options,
        {
          attempt: usingFallback ? 2 : 1,
          ...(activeFailoverReason ? { failoverReason: activeFailoverReason } : {}),
        },
      );
    } catch (primaryError) {
      Sentry.captureException(primaryError, {
        tags: { component: "verify-questions", generatorSlug },
      });

      if (usingFallback || !allowFallbacks || options?.signal?.aborted) {
        throw primaryError;
      }

      if (options?.deadline && !options.deadline.hasTimeForFallback()) {
        console.warn(
          `[verifyQuestionsBlindly] Skipping fallback verifier: remaining deadline budget (${options.deadline.remainingMs()}ms) below floor (${MIN_FALLBACK_REMAINING_MS}ms).`,
        );
        throw primaryError;
      }

      const { fallbackSlug, fallbackModel } = resolveSafeFallbackVerifier(
        generatorSlug,
        options,
      );

      if (!fallbackModel) {
        throw primaryError;
      }

      const failoverReason = deriveSafeFailoverCode(primaryError);
      activeSlug = fallbackSlug;
      activeModel = fallbackModel;
      usingFallback = true;
      activeFailoverReason = failoverReason;
      rawResult = await invokeBlindVerifierModel(
        fallbackModel,
        fallbackSlug,
        verifierMessages,
        options,
        {
          attempt: 2,
          failoverReason,
        },
      );
    }

    const chunkVerdicts = rawResult.object.verdicts;
    allVerdicts.push(...chunkVerdicts);

    const provenance = extractOpenRouterProvenance(rawResult);
    const spanUsage = extractVerifierSpanUsage(rawResult, activeModel, activeSlug);
    if (typeof spanUsage.costUsd === "number" && Number.isFinite(spanUsage.costUsd)) {
      totalCostUsd += spanUsage.costUsd;
    }

    if (!servedVerifierModel) {
      const modelIdFromInstance =
        typeof (activeModel as unknown as { modelId?: unknown })?.modelId ===
        "string"
          ? ((activeModel as unknown as { modelId: string }).modelId || "").trim()
          : null;
      servedVerifierModel =
        provenance.servedModel || modelIdFromInstance || activeSlug;
    }

    const rawUsage = (
      rawResult as unknown as { usage?: Record<string, unknown> }
    ).usage;
    const inputTokens =
      typeof rawUsage?.inputTokens === "number"
        ? rawUsage.inputTokens
        : typeof rawUsage?.promptTokens === "number"
          ? rawUsage.promptTokens
          : null;
    const outputTokens =
      typeof rawUsage?.outputTokens === "number"
        ? rawUsage.outputTokens
        : typeof rawUsage?.completionTokens === "number"
          ? rawUsage.completionTokens
          : null;
    const totalTokens =
      typeof rawUsage?.totalTokens === "number"
        ? rawUsage.totalTokens
        : inputTokens !== null && outputTokens !== null
          ? inputTokens + outputTokens
          : null;

    if (inputTokens !== null) {
      totalInputTokens = (totalInputTokens ?? 0) + inputTokens;
    }
    if (outputTokens !== null) {
      totalOutputTokens = (totalOutputTokens ?? 0) + outputTokens;
    }
    if (totalTokens !== null) {
      totalCombinedTokens = (totalCombinedTokens ?? 0) + totalTokens;
    }

    for (const item of chunkItems) {
      if (!item.id.endsWith(CONCEPT_VARIANT_ID_SUFFIX)) {
        priorBaseQuestions.push({ id: item.id, stem: item.question });
      }
    }
  }

  const filtered = filterBlindVerifiedQuestions(questions, allVerdicts, {
    skipSolverComputed: options?.skipSolverComputed,
    requireConceptVariantVerdict: options?.requireConceptVariantVerdict,
  });

  return {
    verifiedQuestions: filtered.verifiedQuestions,
    verifiedIds: filtered.verifiedIds,
    droppedIds: filtered.droppedIds,
    rejectedIds: filtered.rejectedIds,
    duplicateIds: filtered.duplicateIds,
    verdicts: allVerdicts,
    servedVerifierModel,
    costUsd: Number(totalCostUsd.toFixed(6)),
    usage: {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalCombinedTokens,
    },
  };
}
