import "server-only";
import { randomUUID } from "node:crypto";
import katex from "katex";
import { z } from "zod";
import {
  getRedisClient,
  setBoundedMapEntry,
  withActorQuotaLock,
} from "@/lib/rate-limit";
import type {
  NoteFormula,
  NoteSection,
  PublishedHandout,
} from "@/lib/schemas/notes";
import {
  isPrototypePollutionKey,
  studyPackSchema,
  type StudyPack,
} from "@/lib/schemas/question";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

export const MIN_VAULT_VERIFIED_FORMULAS = 3;
export const MIN_VAULT_QUESTIONS = 10;
export const MAX_VAULT_REWARDS_PER_30_DAYS = 2;
export const VAULT_REWARD_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const MAX_IN_MEMORY_REWARD_USERS = 2000;
const MAX_IN_MEMORY_TAKEDOWN_REPORTS = 1000;
const VAULT_REWARD_REDIS_TTL_SECONDS = 180 * 24 * 60 * 60;

export const RAW_SOURCE_BLOB_KEYS = new Set<string>([
  "rawPdf",
  "fileBuffer",
  "sourceBlob",
  "base64File",
  "rawFile",
  "pdfBase64",
  "fileBytes",
]);

const RAW_PDF_DATA_URI_PREFIX = "data:application/pdf;base64,";

const EMAIL_PII_REGEX =
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

const STUDENT_ID_PII_REGEX =
  /\b(?:MSSV|Student\s*ID|SID)(?:\s*[:#\-]+\s*|\s+|_+)(?=[A-Za-z0-9-]*\d)[A-Za-z0-9][A-Za-z0-9-]{3,19}(?=$|[^A-Za-z0-9])/gi;

const PHONE_PII_REGEX =
  /(?<![\w$\\-])(?<!\d[.,])(?:\(\+\d{1,3}\)|\+\d{1,3})[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){1,4}(?![\w-])(?!(?:\.\d|,\d))|(?<![\w$\\-])(?<!\d[.,])\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}(?![\w-])(?!(?:\.\d|,\d))|(?<![\w$\\-])(?<!\d[.,])\b0(?:[35789]\d|2\d{1,2})(?:[\s.-]?\d{3,4}){2}(?![\w-])(?!(?:\.\d|,\d))|(?<![\w$\\-])(?<!\d[.,])\b[2-9]\d{2}[\s.-]\d{3}[\s.-]\d{4}(?![\w-])(?!(?:\.\d|,\d))/g;

const NON_SCRUBBABLE_STRING_KEYS = new Set<string>([
  "id",
  "slug",
  "ownerUserId",
  "createdAt",
  "updatedAt",
  "status",
  "origin",
  "verdict",
  "kind",
  "supportMode",
  "examYieldTier",
  "letter",
  "formulaRefs",
  "derivedFrom",
  "supportAtomIds",
  "symbolBindingIds",
  "ruleId",
  "packId",
]);

const INTERNAL_REVIEW_ERROR_KEYS = [
  "reviewReason",
  "reviewError",
  "verificationError",
  "internalError",
] as const;

export interface ScrubTextResult {
  text: string;
  redactionsCount: number;
}

export interface ScrubKitContentResult {
  scrubbedHandoutNights: PublishedHandout[];
  scrubbedStudyPack: StudyPack;
  piiRedactionsCount: number;
}

export interface VaultModerationResult {
  approved: boolean;
  reasons: string[];
  scrubbedHandoutNights: PublishedHandout[];
  scrubbedStudyPack: StudyPack;
  piiRedactionsCount: number;
  verifiedFormulaCount: number;
  questionCount: number;
}

export interface VaultPublishRewardResult {
  bonusGranted: boolean;
  rewardsUsedInWindow: number;
  maxRewardsPerWindow: number;
}

export const kitReportSchema = z.strictObject({
  reason: z.enum([
    "copyright",
    "inaccurate_formula",
    "pii_leak",
    "spam",
    "other",
  ]),
  details: z.string().trim().max(1000).optional(),
  reporterRole: z.enum(["lecturer", "student", "other"]).optional(),
  contact: z.string().trim().max(160).optional(),
});

export type KitReportInput = z.infer<typeof kitReportSchema>;

export interface KitTakedownReportRecord {
  reportId: string;
  slug: string;
  kitId: string | null;
  reason: KitReportInput["reason"];
  details: string | null;
  reporterRole: KitReportInput["reporterRole"] | null;
  contact: string | null;
  status: "received";
  createdAt: string;
}

interface VaultRewardClaimEntry {
  kitId: string;
  claimedAtMs: number;
}

interface VaultRewardLedger {
  claims: VaultRewardClaimEntry[];
}

const inMemoryRewardStore = new Map<string, VaultRewardLedger>();
const inMemoryTakedownReports: KitTakedownReportRecord[] = [];

/**
 * Resets in-memory vault reward and takedown report state for isolated unit tests.
 */
export function resetVaultModerationStateForTests(): void {
  inMemoryRewardStore.clear();
  inMemoryTakedownReports.length = 0;
}

/**
 * Returns a copy of in-memory takedown reports for unit test assertions.
 */
export function getKitTakedownReportsForTests(): KitTakedownReportRecord[] {
  return inMemoryTakedownReports.map((entry) => ({ ...entry }));
}

/**
 * Validates LaTeX syntax deterministically on the server via KaTeX without rendering UI.
 */
export function validateFormulaLatex(latex: string): boolean {
  if (typeof latex !== "string") {
    return false;
  }
  const trimmed = latex.trim();
  if (!trimmed) {
    return false;
  }
  try {
    katex.renderToString(trimmed, {
      throwOnError: true,
      strict: false,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Scrubs emails, explicit student IDs (MSSV / Student ID / SID), and phone numbers
 * while leaving LaTeX commands, course codes, years, and currency values intact.
 */
export function scrubPiiText(text: string): ScrubTextResult {
  if (typeof text !== "string" || text.length === 0) {
    return { text: text ?? "", redactionsCount: 0 };
  }

  let redactionsCount = 0;
  let scrubbed = text;

  scrubbed = scrubbed.replace(EMAIL_PII_REGEX, () => {
    redactionsCount += 1;
    return "[REDACTED-EMAIL]";
  });

  scrubbed = scrubbed.replace(STUDENT_ID_PII_REGEX, () => {
    redactionsCount += 1;
    return "[REDACTED-ID]";
  });

  scrubbed = scrubbed.replace(PHONE_PII_REGEX, (match) => {
    const digitsOnly = match.replace(/\D/g, "");
    if (digitsOnly.length < 9 || digitsOnly.length > 15) {
      return match;
    }
    redactionsCount += 1;
    return "[REDACTED-PHONE]";
  });

  return { text: scrubbed, redactionsCount };
}

function scrubUnknownValue(
  value: unknown,
  currentKey?: string,
  seen: WeakSet<object> = new WeakSet(),
): { value: unknown; redactionsCount: number } {
  if (typeof value === "string") {
    if (currentKey && NON_SCRUBBABLE_STRING_KEYS.has(currentKey)) {
      return { value, redactionsCount: 0 };
    }
    const { text, redactionsCount } = scrubPiiText(value);
    return { value: text, redactionsCount };
  }

  if (value === null || typeof value !== "object") {
    return { value, redactionsCount: 0 };
  }

  if (seen.has(value)) {
    return { value, redactionsCount: 0 };
  }
  seen.add(value);

  if (Array.isArray(value)) {
    let total = 0;
    const mapped = value.map((item) => {
      const res = scrubUnknownValue(item, currentKey, seen);
      total += res.redactionsCount;
      return res.value;
    });
    return { value: mapped, redactionsCount: total };
  }

  const record = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  let total = 0;

  for (const key of Object.keys(record)) {
    if (isPrototypePollutionKey(key)) {
      continue;
    }
    const res = scrubUnknownValue(record[key], key, seen);
    total += res.redactionsCount;
    output[key] = res.value;
  }

  return { value: output, redactionsCount: total };
}

/**
 * Deep-scrubs PII across handout nights and study pack without mutating the input objects.
 */
export function scrubHandoutNightsAndPack(
  handoutNights: readonly PublishedHandout[],
  studyPack: StudyPack,
): ScrubKitContentResult {
  const nightsRes = scrubUnknownValue(handoutNights);
  const packRes = scrubUnknownValue(studyPack);

  return {
    scrubbedHandoutNights: nightsRes.value as PublishedHandout[],
    scrubbedStudyPack: packRes.value as StudyPack,
    piiRedactionsCount: nightsRes.redactionsCount + packRes.redactionsCount,
  };
}

/**
 * Recursively detects raw uploaded file blobs or base64 PDF data URIs in an untrusted payload.
 */
export function containsRawSourceBlob(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): boolean {
  if (typeof value === "string") {
    return value.toLowerCase().includes(RAW_PDF_DATA_URI_PREFIX);
  }

  if (value === null || typeof value !== "object") {
    return false;
  }

  if (seen.has(value)) {
    return false;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.some((item) => containsRawSourceBlob(item, seen));
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(record)) {
    if (RAW_SOURCE_BLOB_KEYS.has(key)) {
      const candidate = record[key];
      if (candidate !== undefined && candidate !== null) {
        return true;
      }
    }
    if (containsRawSourceBlob(record[key], seen)) {
      return true;
    }
  }

  return false;
}

function collectSectionFormulas(section: NoteSection): NoteFormula[] {
  const formulas: NoteFormula[] = [];
  if (Array.isArray(section.formulas)) {
    formulas.push(...section.formulas);
  }
  if (Array.isArray(section.subSections)) {
    for (const sub of section.subSections) {
      if (Array.isArray(sub.formulas)) {
        formulas.push(...sub.formulas);
      }
    }
  }
  return formulas;
}

function hasInternalReviewError(formula: NoteFormula): boolean {
  if (formula.status === "contradicted") {
    return true;
  }
  const record = formula as unknown as Record<string, unknown>;
  for (const key of INTERNAL_REVIEW_ERROR_KEYS) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function isVerifiedVaultFormula(formula: NoteFormula): boolean {
  if (hasInternalReviewError(formula)) {
    return false;
  }
  if (
    formula.status !== undefined &&
    formula.status !== "verified" &&
    formula.status !== "derived"
  ) {
    return false;
  }
  return validateFormulaLatex(formula.latex);
}

/**
 * Evaluates automated Vault quality, safety, LaTeX validity, and PII scrubbing rules for a kit.
 */
export function evaluateVaultModerationGate(kit: {
  handoutNights: PublishedHandout[];
  studyPack: StudyPack;
  [key: string]: unknown;
}): VaultModerationResult {
  const reasons = new Set<string>();

  if (containsRawSourceBlob(kit)) {
    reasons.add("RAW_SOURCE_BLOB_DETECTED");
  }

  const { scrubbedHandoutNights, scrubbedStudyPack, piiRedactionsCount } =
    scrubHandoutNightsAndPack(
      Array.isArray(kit.handoutNights) ? kit.handoutNights : [],
      kit.studyPack,
    );

  let verifiedFormulaCount = 0;

  for (const night of scrubbedHandoutNights) {
    for (const section of night.sections ?? []) {
      const formulas = collectSectionFormulas(section);
      for (const formula of formulas) {
        if (formula.status === "contradicted") {
          reasons.add("CONTRADICTED_FORMULA");
        } else if (hasInternalReviewError(formula)) {
          reasons.add("FORMULA_REVIEW_ERROR");
        }

        if (!validateFormulaLatex(formula.latex)) {
          reasons.add("MALFORMED_LATEX");
        } else if (isVerifiedVaultFormula(formula)) {
          verifiedFormulaCount += 1;
        }
      }
    }
  }

  if (verifiedFormulaCount < MIN_VAULT_VERIFIED_FORMULAS) {
    reasons.add("INSUFFICIENT_VERIFIED_FORMULAS");
  }

  const parsedPack = studyPackSchema.safeParse(scrubbedStudyPack);
  let questionCount = 0;
  let validatedPack = scrubbedStudyPack;

  if (!parsedPack.success) {
    reasons.add("INVALID_STUDY_PACK");
    questionCount = Array.isArray(scrubbedStudyPack?.questions)
      ? scrubbedStudyPack.questions.length
      : 0;
  } else {
    validatedPack = parsedPack.data;
    questionCount = validatedPack.questions.length;
    if (questionCount < MIN_VAULT_QUESTIONS) {
      reasons.add("INSUFFICIENT_QUESTIONS");
    }
  }

  return {
    approved: reasons.size === 0,
    reasons: Array.from(reasons),
    scrubbedHandoutNights,
    scrubbedStudyPack: validatedPack,
    piiRedactionsCount,
    verifiedFormulaCount,
    questionCount,
  };
}

function getRewardRedisKey(userId: string): string {
  return `clutch:vault:rewards:${userId}`;
}

async function readRewardLedger(userId: string): Promise<VaultRewardLedger> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get<string | VaultRewardLedger>(
        getRewardRedisKey(userId),
      );
      if (raw) {
        const parsed =
          typeof raw === "string"
            ? (JSON.parse(raw) as VaultRewardLedger)
            : raw;
        if (parsed && Array.isArray(parsed.claims)) {
          setBoundedMapEntry(
            inMemoryRewardStore,
            userId,
            parsed,
            MAX_IN_MEMORY_REWARD_USERS,
          );
          return parsed;
        }
      }
    } catch {
      // Degrade cleanly to in-memory store on transient Redis failure
    }
  }

  const local = inMemoryRewardStore.get(userId);
  if (local) {
    return {
      claims: local.claims.map((c) => ({ ...c })),
    };
  }
  return { claims: [] };
}

async function writeRewardLedger(
  userId: string,
  ledger: VaultRewardLedger,
): Promise<void> {
  setBoundedMapEntry(
    inMemoryRewardStore,
    userId,
    { claims: ledger.claims.map((c) => ({ ...c })) },
    MAX_IN_MEMORY_REWARD_USERS,
  );

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(getRewardRedisKey(userId), JSON.stringify(ledger), {
        ex: VAULT_REWARD_REDIS_TTL_SECONDS,
      });
    } catch {
      // Best-effort Redis persistence; in-memory ledger already updated
    }
  }
}

/**
 * Claims an idempotent, 30-day-capped Vault publication reward for a user + kit.
 */
export async function claimVaultPublishReward(
  userId: string,
  kitId: string,
  nowMs: number = Date.now(),
): Promise<VaultPublishRewardResult> {
  const cleanUserId = typeof userId === "string" ? userId.trim() : "";
  const cleanKitId = typeof kitId === "string" ? kitId.trim() : "";

  if (!cleanUserId || !cleanKitId) {
    return {
      bonusGranted: false,
      rewardsUsedInWindow: 0,
      maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
    };
  }

  return withActorQuotaLock(`vault-reward:${cleanUserId}`, async () => {
    const ledger = await readRewardLedger(cleanUserId);
    const windowStart = nowMs - VAULT_REWARD_WINDOW_MS;

    const activeClaims = ledger.claims.filter(
      (claim) => claim.claimedAtMs > windowStart && claim.claimedAtMs <= nowMs,
    );
    const alreadyClaimedForKit = ledger.claims.some(
      (claim) => claim.kitId === cleanKitId,
    );

    if (alreadyClaimedForKit) {
      return {
        bonusGranted: false,
        rewardsUsedInWindow: activeClaims.length,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      };
    }

    if (activeClaims.length >= MAX_VAULT_REWARDS_PER_30_DAYS) {
      return {
        bonusGranted: false,
        rewardsUsedInWindow: activeClaims.length,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      };
    }

    const updatedClaims: VaultRewardClaimEntry[] = [
      ...ledger.claims,
      { kitId: cleanKitId, claimedAtMs: nowMs },
    ];
    await writeRewardLedger(cleanUserId, { claims: updatedClaims });

    return {
      bonusGranted: true,
      rewardsUsedInWindow: activeClaims.length + 1,
      maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
    };
  });
}

/**
 * Records a kit takedown report in memory and best-effort pilot_telemetry.
 */
export async function recordKitTakedownReport(input: {
  slug: string;
  kitId?: string | null;
  report: KitReportInput;
  reporterIp?: string | null;
}): Promise<{ reportId: string; status: "received"; createdAt: string }> {
  const parsed = kitReportSchema.parse(input.report);
  const reportId = randomUUID();
  const createdAt = new Date().toISOString();

  const record: KitTakedownReportRecord = {
    reportId,
    slug: input.slug,
    kitId: input.kitId ?? null,
    reason: parsed.reason,
    details: parsed.details ?? null,
    reporterRole: parsed.reporterRole ?? null,
    contact: parsed.contact ?? null,
    status: "received",
    createdAt,
  };

  if (inMemoryTakedownReports.length >= MAX_IN_MEMORY_TAKEDOWN_REPORTS) {
    inMemoryTakedownReports.shift();
  }
  inMemoryTakedownReports.push(record);

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      await admin.from("pilot_telemetry").insert({
        event_type: "kit_takedown_report",
        metadata: {
          reportId,
          slug: record.slug,
          kitId: record.kitId,
          reason: record.reason,
          details: record.details,
          reporterRole: record.reporterRole,
          contact: record.contact,
          createdAt,
        },
      });
    } catch {
      // Best-effort telemetry persistence; never block report intake
    }
  }

  return {
    reportId,
    status: "received",
    createdAt,
  };
}
