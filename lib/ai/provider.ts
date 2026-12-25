import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { IngestionError } from "@/lib/ingestion/errors";
import { isPaidTier } from "@/lib/pricing/tiers";

// ============================================================================
// Pinned OpenRouter Slugs & Privacy Config
// ============================================================================

export const DEFAULT_GENERATOR_SLUG = "anthropic/claude-haiku-5.5";
export const PRIORITY_GENERATOR_SLUG = "anthropic/claude-sonnet-5.5";

export const DEFAULT_VERIFIER_SLUG = "deepseek/deepseek-v4.1-flash-1214";
export const FALLBACK_VERIFIER_SLUG = "openai/gpt-4o-mini";
export const DEFAULT_VISION_SLUG = "mistralai/mistral-5-nano";

export const ZDR_EXEMPT_SLUGS = new Set<string>([DEFAULT_VERIFIER_SLUG]);

export const DEFAULT_NOTES_GENERATOR_SLUG = DEFAULT_GENERATOR_SLUG;
export const NOTES_FALLBACK_SLUG = "mistralai/mistral-5-nano";
export const ALLOWED_NOTES_SLUGS = [
  DEFAULT_NOTES_GENERATOR_SLUG,
  DEFAULT_VERIFIER_SLUG,
  NOTES_FALLBACK_SLUG,
] as const;

// ============================================================================
// Notes Compiler v2 Model Routing Constants & Roles
// ============================================================================

export const NOTES_EXTRACTOR_SLUG = DEFAULT_VERIFIER_SLUG;
export const NOTES_CRITIC_SLUG = DEFAULT_VERIFIER_SLUG;
export const NOTES_PLANNER_SLUG = DEFAULT_GENERATOR_SLUG;
export const NOTES_WRITER_SLUG = DEFAULT_GENERATOR_SLUG;
export const NOTES_ESCALATION_SLUG = NOTES_FALLBACK_SLUG;
export const NOTES_MAX_ESCALATION_ATTEMPTS = 1;

export type NotesCompilerModelRole =
  | "extractor"
  | "critic"
  | "planner"
  | "writer"
  | "escalation";

export function resolveAllowedNotesSlug(candidateSlug?: string | null): string {
  const trimmed = candidateSlug?.trim();
  if (!trimmed) {
    return DEFAULT_NOTES_GENERATOR_SLUG;
  }
  const normalized = trimmed.toLowerCase();
  const matched = ALLOWED_NOTES_SLUGS.find((slug) => slug.toLowerCase() === normalized);
  if (matched) {
    return matched;
  }
  console.warn(
    `[Notes Routing] Model "${trimmed}" is not permitted for Clutch Notes AI (allowed: ${ALLOWED_NOTES_SLUGS.join(", ")}). Defaulting to "${DEFAULT_NOTES_GENERATOR_SLUG}".`,
  );
  return DEFAULT_NOTES_GENERATOR_SLUG;
}

export const OPENROUTER_PRIVACY_PROVIDER_CONFIG = {
  require_parameters: true,
  data_collection: "deny" as const,
  zdr: true,
};

export const OPENROUTER_VERIFIER_PROVIDER_CONFIG = {
  ...OPENROUTER_PRIVACY_PROVIDER_CONFIG,
  allow_fallbacks: false,
};

export const OPENROUTER_PROVIDER_OPTIONS = {
  provider: OPENROUTER_PRIVACY_PROVIDER_CONFIG,
};

export const EPHEMERAL_CACHE_PROVIDER_OPTIONS = {
  openrouter: { cacheControl: { type: "ephemeral" as const } },
  anthropic: { cacheControl: { type: "ephemeral" as const } },
};

export interface ModelPriceEntry {
  inputPerMillion: number;
  outputPerMillion: number;
  cliffThresholdTokens?: number;
  cliffMultiplier?: number;
}

export const MODEL_PRICE_TABLE: Record<string, ModelPriceEntry> = {
  "anthropic/claude-haiku-5.5": {
    inputPerMillion: 0.1,
    outputPerMillion: 0.5,
    cliffThresholdTokens: 100_000,
    cliffMultiplier: 5,
  },
  "anthropic/claude-sonnet-5.5": {
    inputPerMillion: 2.0,
    outputPerMillion: 10.0,
  },
  "deepseek/deepseek-v4.1-flash-1214": {
    inputPerMillion: 0.034,
    outputPerMillion: 0.6,
  },
  "mistralai/mistral-5-nano": {
    inputPerMillion: 0.042,
    outputPerMillion: 0.12,
  },
  "openai/gpt-4o-mini": {
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
  },
};

export function estimateModelCostUsd(
  slug: string | null | undefined,
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number },
): number {
  if (!usage) return 0;

  const normalizedSlug = slug
    ?.trim()
    .toLowerCase()
    .replace(/:.*$/, "") ?? "";
  const entry = normalizedSlug ? MODEL_PRICE_TABLE[normalizedSlug] : undefined;

  let cost = 0;

  if (typeof usage.inputTokens === "number" || typeof usage.outputTokens === "number") {
    const inputTokens = Math.max(
      0,
      Number.isFinite(usage.inputTokens) ? usage.inputTokens! : 0,
    );
    const outputTokens = Math.max(
      0,
      Number.isFinite(usage.outputTokens) ? usage.outputTokens! : 0,
    );

    if (entry) {
      const cliffActive =
        Boolean(entry.cliffThresholdTokens) &&
        Boolean(entry.cliffMultiplier) &&
        inputTokens >= entry.cliffThresholdTokens!;
      const multiplier = cliffActive ? entry.cliffMultiplier! : 1;
      const inRate = entry.inputPerMillion * multiplier;
      const outRate = entry.outputPerMillion * multiplier;
      cost = (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;
    } else {
      cost = ((inputTokens + outputTokens) / 1_000_000) * 0.5;
    }
  } else if (
    typeof usage.totalTokens === "number" &&
    Number.isFinite(usage.totalTokens) &&
    usage.totalTokens > 0
  ) {
    if (entry) {
      const inTokens = usage.totalTokens * 0.75;
      const outTokens = usage.totalTokens * 0.25;
      const cliffActive =
        Boolean(entry.cliffThresholdTokens) &&
        Boolean(entry.cliffMultiplier) &&
        inTokens >= entry.cliffThresholdTokens!;
      const multiplier = cliffActive ? entry.cliffMultiplier! : 1;
      const inRate = entry.inputPerMillion * multiplier;
      const outRate = entry.outputPerMillion * multiplier;
      cost = (inTokens / 1_000_000) * inRate + (outTokens / 1_000_000) * outRate;
    } else {
      cost = (usage.totalTokens / 1_000_000) * 0.5;
    }
  }

  return Number(Math.max(0, cost).toFixed(6));
}

export function getOpenRouterRequestConfig(options?: { allowFallbacks?: boolean }) {
  return {
    provider: {
      ...OPENROUTER_PRIVACY_PROVIDER_CONFIG,
      ...(options?.allowFallbacks === false ? { allow_fallbacks: false } : {}),
    },
  };
}

// ============================================================================
// Per-Deck & Per-Stage Cost Estimator Constants & Sonnet Token Guard
// ============================================================================

export const HAIKU_5_5_DECK_COST_USD = 0.0146;
export const DEEPSEEK_VERIFIER_COST_USD = 0.0135;
export const SONNET_5_5_UNCOMPRESSED_COST_USD = 0.370;
export const SONNET_5_5_CASCADED_COST_USD = 0.085;
export const HAIKU_TO_SONNET_CASCADE_DECK_COST_USD = 0.113;
export const DIRECT_HAIKU_VERIFIED_DECK_COST_USD = 0.028;
export const SONNET_MAX_INPUT_TOKENS = 8_000;

export interface DeckStageCostBreakdown {
  stage1_haiku_usd: number;
  stage2_sonnet_usd: number;
  stage3_deepseek_usd: number;
  total_deck_usd: number;
  cache_hit: boolean;
  cascaded: boolean;
}

export function computeDeckStageCostBreakdown(params: {
  cacheHit?: boolean;
  cascaded?: boolean;
  verifierEnabled?: boolean;
  stage1CostUsd?: number;
  stage2CostUsd?: number;
  stage3CostUsd?: number;
}): DeckStageCostBreakdown {
  if (params.cacheHit) {
    return {
      stage1_haiku_usd: 0,
      stage2_sonnet_usd: 0,
      stage3_deepseek_usd: 0,
      total_deck_usd: 0,
      cache_hit: true,
      cascaded: false,
    };
  }

  const cascaded = Boolean(params.cascaded);
  const stage1_haiku_usd = Number(
    (params.stage1CostUsd ?? HAIKU_5_5_DECK_COST_USD).toFixed(6),
  );
  const stage2_sonnet_usd = cascaded
    ? Number((params.stage2CostUsd ?? SONNET_5_5_CASCADED_COST_USD).toFixed(6))
    : 0;
  const stage3_deepseek_usd =
    params.verifierEnabled === false
      ? 0
      : Number((params.stage3CostUsd ?? DEEPSEEK_VERIFIER_COST_USD).toFixed(6));
  const total_deck_usd = Number(
    (stage1_haiku_usd + stage2_sonnet_usd + stage3_deepseek_usd).toFixed(6),
  );

  return {
    stage1_haiku_usd,
    stage2_sonnet_usd,
    stage3_deepseek_usd,
    total_deck_usd,
    cache_hit: false,
    cascaded,
  };
}

// ============================================================================
// Token Cliff Assertion (Haiku 5.5 100K 5x Price Cliff Warning)
// ============================================================================

export const HAIKU_TOKEN_CLIFF_THRESHOLD = 90_000;

export function estimateTokenCount(text: string): number {
  if (!text) return 0;
  let asciiChars = 0;
  let nonAsciiChars = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) <= 0x7f) {
      asciiChars++;
    } else {
      nonAsciiChars++;
    }
  }
  return Math.ceil(asciiChars / 4 + nonAsciiChars / 2);
}

export interface SonnetInputTokenGuardResult {
  withinLimit: boolean;
  estimatedTokens: number;
  maxTokens: number;
  truncatedPromptText: string;
  warning?: string;
}

function truncateToEstimatedTokens(text: string, maxTokens: number): string {
  if (!text || maxTokens <= 0) return "";
  let asciiChars = 0;
  let nonAsciiChars = 0;
  let endIdx = 0;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const isHighSurrogate = code >= 0xd800 && code <= 0xdbff && i + 1 < text.length;
    const stepLen = isHighSurrogate ? 2 : 1;

    let nextAscii = asciiChars;
    let nextNonAscii = nonAsciiChars;
    if (isHighSurrogate) {
      nextNonAscii += 2;
    } else if (code <= 0x7f) {
      nextAscii += 1;
    } else {
      nextNonAscii += 1;
    }

    if (Math.ceil(nextAscii / 4 + nextNonAscii / 2) > maxTokens) {
      break;
    }
    asciiChars = nextAscii;
    nonAsciiChars = nextNonAscii;
    endIdx = i + stepLen;
    if (isHighSurrogate) {
      i += 1;
    }
  }

  return text.slice(0, endIdx);
}

export function assertSonnetInputTokenGuard(
  promptText: string,
  modelId: string = PRIORITY_GENERATOR_SLUG,
  maxInputTokens: number = SONNET_MAX_INPUT_TOKENS,
): SonnetInputTokenGuardResult {
  const estimatedTokens = estimateTokenCount(promptText);
  const isSonnet = modelId.toLowerCase().includes("claude-sonnet");

  if (isSonnet && estimatedTokens > maxInputTokens) {
    const warning = `[TokenGuard] Sonnet 5.5 prompt estimated at ${estimatedTokens} tokens (exceeds SONNET_MAX_INPUT_TOKENS=${maxInputTokens}). Truncating to ${maxInputTokens} tokens to protect unit economics.`;
    console.warn(warning);
    const truncatedPromptText = truncateToEstimatedTokens(promptText, maxInputTokens);
    return {
      withinLimit: false,
      estimatedTokens,
      maxTokens: maxInputTokens,
      truncatedPromptText,
      warning,
    };
  }

  return {
    withinLimit: true,
    estimatedTokens,
    maxTokens: maxInputTokens,
    truncatedPromptText: promptText,
  };
}

export interface TokenCliffOptions {
  tier?: string;
  throwOnExceeded?: boolean;
  language?: "en" | "vi";
}

export interface TokenCliffResult {
  estimatedTokens: number;
  isCliffWarning: boolean;
  warning?: string;
  customerMessage?: string;
}

export function assertPromptTokenCliff(
  prompt: string,
  modelSlug?: string,
  options?: TokenCliffOptions,
): TokenCliffResult {
  const estimatedTokens = estimateTokenCount(prompt);
  if (estimatedTokens > HAIKU_TOKEN_CLIFF_THRESHOLD) {
    const customerMessage =
      options?.language === "vi"
        ? "Tài liệu này vượt quá giới hạn gói miễn phí. Vui lòng mua Gói Ôn Thi 7 Ngày (Cram Pass) hoặc nâng cấp lên Pro để tiếp tục."
        : "This document exceeds the free plan limit. Please buy a 7-Day Cram Pass or upgrade to Pro plan to proceed.";
    const warning = `[TokenCliffWarning] Prompt exceeds threshold (~${estimatedTokens.toLocaleString()} estimated tokens, model: ${modelSlug || "unknown"}). Document exceeds free plan limit. Customer must buy a Cram Pass or upgrade to Pro plan to proceed (Claude Haiku 5.5 has a 5x price cliff at 100K tokens ($0.10/$0.50 -> $0.50/$2.50)).`;
    console.warn(warning);

    if (options?.throwOnExceeded) {
      throw new IngestionError(
        "TIER_UPGRADE_REQUIRED",
        customerMessage,
        403,
      );
    }

    return { estimatedTokens, isCliffWarning: true, warning, customerMessage };
  }
  return { estimatedTokens, isCliffWarning: false };
}

export function assertPinnedOpenRouterSlug(slug: string): void {
  if (!slug || typeof slug !== "string" || !slug.trim()) {
    throw new IngestionError(
      "INVALID_MODEL_SLUG",
      "Model slug must be a non-empty string.",
      400,
    );
  }
  const normalized = slug.trim().toLowerCase();
  if (
    normalized === "openrouter/auto" ||
    normalized.startsWith("openrouter/auto") ||
    normalized.includes(":free") ||
    normalized.includes(":online")
  ) {
    throw new IngestionError(
      "INVALID_MODEL_SLUG",
      `Dynamic, free, or web-augmented OpenRouter slug "${slug}" is not permitted. Pinned slugs only.`,
      400,
    );
  }
}

export function isPinnedOpenRouterSlug(slug: string): boolean {
  try {
    assertPinnedOpenRouterSlug(slug);
    return true;
  } catch {
    return false;
  }
}

// ============================================================================
// Cross-Family Pairing & Separation
// ============================================================================

export type ModelFamily = "google" | "anthropic" | "openai" | "deepseek" | "qwen" | "other";

export function getModelFamily(slug: string): ModelFamily {
  if (!slug || typeof slug !== "string") return "other";
  const s = slug.toLowerCase().trim();
  if (s.startsWith("google/") || s.includes("gemini")) return "google";
  if (s.startsWith("anthropic/") || s.includes("claude")) return "anthropic";
  if (
    s.startsWith("openai/") ||
    s.includes("gpt-") ||
    s.includes("chatgpt") ||
    s.startsWith("o1") ||
    s.includes("/o1") ||
    s.startsWith("o3") ||
    s.includes("/o3")
  ) {
    return "openai";
  }
  if (s.startsWith("deepseek/") || s.includes("deepseek")) return "deepseek";
  if (s.startsWith("qwen/") || s.includes("qwen")) return "qwen";
  return "other";
}

export function assertCrossFamilyVerifier(
  generatorSlug: string,
  verifierSlug: string,
): void {
  assertPinnedOpenRouterSlug(generatorSlug);
  assertPinnedOpenRouterSlug(verifierSlug);

  const genFamily = getModelFamily(generatorSlug);
  const verFamily = getModelFamily(verifierSlug);

  if (genFamily === verFamily && (genFamily !== "other" || generatorSlug === verifierSlug)) {
    console.warn(
      `[CrossFamilyGuard] Disabled: verifier model "${verifierSlug}" (${verFamily}) is in the same family as generator "${generatorSlug}" (${genFamily}). Proceeding without blocking the user.`,
    );
  }
}

// ============================================================================
// Model Provenance & Pipeline Versioning
// ============================================================================

export const PIPELINE_BASE_VERSION = "3.0.0-final";

export function computePipelineVersion(
  servedGeneratorModel: string,
  servedVerifierModel?: string,
): string {
  const gen = (servedGeneratorModel || "").trim() || "unknown";
  const ver = (servedVerifierModel || "").trim();
  if (ver) {
    return `${PIPELINE_BASE_VERSION}+${gen}+${ver}`;
  }
  return `${PIPELINE_BASE_VERSION}+${gen}`;
}

export interface OpenRouterProvenance {
  servedModel: string | null;
  costUsd: number;
  providerName?: string;
}

export function extractOpenRouterProvenance(
  responseMetadataOrRaw: unknown,
): OpenRouterProvenance {
  if (!responseMetadataOrRaw || typeof responseMetadataOrRaw !== "object") {
    return { servedModel: null, costUsd: 0 };
  }

  const obj = responseMetadataOrRaw as Record<string, any>;

  const candidateModel =
    obj.model ||
    obj.modelId ||
    obj.servedModel ||
    obj.served_model ||
    obj.response?.modelId ||
    obj.response?.model ||
    obj.rawResponse?.model ||
    obj.providerMetadata?.openrouter?.model ||
    obj.providerMetadata?.openrouter?.modelId ||
    obj.responseMetadata?.model ||
    obj.responseMetadata?.modelId;

  const servedModel =
    typeof candidateModel === "string" && candidateModel.trim()
      ? candidateModel.trim()
      : null;

  const candidateCost =
    obj.cost ??
    obj.costUsd ??
    obj.cost_usd ??
    obj.usage?.cost ??
    obj.usage?.costUsd ??
    obj.usage?.cost_usd ??
    obj.rawResponse?.usage?.cost ??
    obj.response?.usage?.cost ??
    obj.providerMetadata?.openrouter?.usage?.cost ??
    obj.providerMetadata?.openrouter?.cost;

  let costUsd = 0;
  if (typeof candidateCost === "number" && !isNaN(candidateCost)) {
    costUsd = candidateCost;
  } else if (typeof candidateCost === "string") {
    const parsed = parseFloat(candidateCost);
    if (!isNaN(parsed)) costUsd = parsed;
  }

  const candidateProvider =
    obj.providerName ||
    obj.provider_name ||
    (typeof obj.provider === "string" ? obj.provider : undefined) ||
    obj.rawResponse?.provider ||
    obj.providerMetadata?.openrouter?.provider ||
    obj.providerMetadata?.openrouter?.providerName;

  const providerName =
    typeof candidateProvider === "string" && candidateProvider.trim()
      ? candidateProvider.trim()
      : undefined;

  return {
    servedModel,
    costUsd,
    ...(providerName ? { providerName } : {}),
  };
}

// ============================================================================
// Model Factories & Retrieval
// ============================================================================

export function getOpenRouterApiKey(): string | null {
  const key = (
    process.env.OPENROUTER_API_KEY ||
    process.env.OPEN_ROUTER_API_KEY ||
    process.env.OPENROUTER_KEY ||
    process.env.OPEN_ROUTER_KEY
  )?.trim();
  if (
    key &&
    key !== "your-openrouter-key-here" &&
    key !== "your-api-key-here"
  ) {
    return key;
  }
  return null;
}

export function modelSupportsOpenRouterReasoning(modelId: string): boolean {
  const normalized = (modelId || "").trim().toLowerCase();
  if (!normalized) return false;
  if (
    normalized.includes("gpt-4o") ||
    normalized.includes("gpt-4-turbo") ||
    normalized.includes("gpt-3.5")
  ) {
    return false;
  }
  return true;
}

export function getOpenRouterProviderConfigForSlug(
  modelId: string,
  options?: { allowFallbacks?: boolean },
) {
  const normalized = (modelId || "").trim().toLowerCase();
  const family = getModelFamily(normalized);
  const isDeepSeek = family === "deepseek";
  const zdr = !ZDR_EXEMPT_SLUGS.has(normalized) && !isDeepSeek;
  // Keep require_parameters false: requiring every parameter jointly causes OpenRouter
  // 404 "Filter by Parameters" failures on ZDR Anthropic/OpenAI endpoints when combined
  // with reasoning, top_p, or structured outputs.
  const require_parameters = false;

  return {
    ...OPENROUTER_PRIVACY_PROVIDER_CONFIG,
    require_parameters,
    zdr,
    ...(options?.allowFallbacks === false ? { allow_fallbacks: false } : {}),
  };
}

export function isReasoningMandatorySlug(modelId: string): boolean {
  const normalized = (modelId || "").trim().toLowerCase();
  if (!normalized) return false;
  return /claude-sonnet|claude-opus|\bo[134](?:-|$)/.test(normalized);
}

export function buildOpenRouterExtraBody(
  modelId: string,
  options?: {
    allowFallbacks?: boolean;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  },
): Record<string, unknown> {
  const providerConfig = getOpenRouterProviderConfigForSlug(modelId, options);
  const family = getModelFamily(modelId);
  const extraBody: Record<string, unknown> = {
    provider: providerConfig,
  };

  if (modelSupportsOpenRouterReasoning(modelId)) {
    if (family === "deepseek") {
      // Omit reasoning field entirely on DeepSeek when reasoning isn't needed instead of sending effort: "none".
      if (
        options?.reasoningEffort === "low" ||
        options?.reasoningEffort === "medium" ||
        options?.reasoningEffort === "high"
      ) {
        extraBody.reasoning = {
          effort: options.reasoningEffort,
        };
      }
    } else {
      const requested = options?.reasoningEffort ?? "low";
      const safeEffort =
        requested === "none" && isReasoningMandatorySlug(modelId)
          ? "low"
          : requested;
      extraBody.reasoning = {
        effort: safeEffort,
      };
    }
  }

  return extraBody;
}

export function getOpenRouterModel(
  modelId: string,
  options?: {
    allowFallbacks?: boolean;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  },
) {
  assertPinnedOpenRouterSlug(modelId);
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    throw new IngestionError(
      "AI_NOT_CONFIGURED",
      "AI service is not configured. Add OPENROUTER_API_KEY to your environment variables.",
      503,
    );
  }

  const extraBody = buildOpenRouterExtraBody(modelId, options);

  const openrouter = createOpenRouter({
    apiKey,
    extraBody,
  });

  return openrouter(modelId, {
    extraBody,
  });
}

// ============================================================================
// Declarative Model Route Table & Unified Resolver
// ============================================================================

export const MODEL_ROUTE_ROLES = [
  "quiz_free",
  "quiz_paid",
  "quiz_distiller",
  "quiz_verifier",
  "quiz_verifier_fallback",
  "notes_free",
  "notes_paid",
  "notes_extractor",
  "notes_planner",
  "notes_writer",
  "notes_critic",
  "notes_escalation",
  "coach",
  "vision",
] as const;

export type ModelRouteRole = (typeof MODEL_ROUTE_ROLES)[number];

const modelRouteRoleSchema = z.enum(MODEL_ROUTE_ROLES);

const pinnedOpenRouterSlugSchema = z
  .string()
  .trim()
  .min(1, "Model slug must be a non-empty string.")
  .refine(isPinnedOpenRouterSlug, {
    message:
      "Model slug must be a pinned OpenRouter slug (no openrouter/auto, :free, or :online).",
  });

export const modelRouteEntrySchema = z.object({
  role: modelRouteRoleSchema,
  primary: pinnedOpenRouterSlugSchema,
  fallbacks: z.array(pinnedOpenRouterSlugSchema),
  reasoning: z.enum(["low", "medium", "high", "none"]),
  maxTokens: z.number().int().positive(),
  family: z.enum(["anthropic", "deepseek", "openai", "google", "other"]),
  allowFallbacks: z.boolean().optional(),
  envOverrides: z.array(z.string()).optional(),
  restrictedSlugs: z.array(z.string()).optional(),
  disallowAnthropic: z.boolean().optional(),
});

export type ModelRouteEntry = z.infer<typeof modelRouteEntrySchema>;

export const modelRoutesTableSchema = z
  .record(modelRouteRoleSchema, modelRouteEntrySchema)
  .superRefine((table, ctx) => {
    for (const role of MODEL_ROUTE_ROLES) {
      const entry = table[role];
      if (!entry) {
        ctx.addIssue({
          code: "custom",
          message: `Missing MODEL_ROUTES entry for role "${role}".`,
          path: [role],
        });
        continue;
      }
      if (entry.role !== role) {
        ctx.addIssue({
          code: "custom",
          message: `MODEL_ROUTES["${role}"].role must equal "${role}" (got "${entry.role}").`,
          path: [role, "role"],
        });
      }
      const routeSlugs = [entry.primary, ...entry.fallbacks];
      for (const slug of routeSlugs) {
        if (/gemini-2\.5/i.test(slug)) {
          ctx.addIssue({
            code: "custom",
            message: `Deprecated legacy Gemini 2.x slug "${slug}" is forbidden in MODEL_ROUTES["${role}"].`,
            path: [role],
          });
        }
        if (
          entry.restrictedSlugs &&
          !entry.restrictedSlugs.some(
            (allowed) => allowed.toLowerCase() === slug.toLowerCase(),
          )
        ) {
          ctx.addIssue({
            code: "custom",
            message: `Slug "${slug}" in MODEL_ROUTES["${role}"] is not in restrictedSlugs.`,
            path: [role],
          });
        }
        if (entry.disallowAnthropic && getModelFamily(slug) === "anthropic") {
          ctx.addIssue({
            code: "custom",
            message: `Slug "${slug}" in MODEL_ROUTES["${role}"] violates disallowAnthropic.`,
            path: [role],
          });
        }
      }
    }
  });

export const MODEL_ROUTES: Record<ModelRouteRole, ModelRouteEntry> =
  modelRoutesTableSchema.parse({
    quiz_paid: {
      role: "quiz_paid",
      primary: PRIORITY_GENERATOR_SLUG,
      fallbacks: [
        DEFAULT_GENERATOR_SLUG,
        NOTES_FALLBACK_SLUG,
        DEFAULT_VERIFIER_SLUG,
      ],
      reasoning: "low",
      maxTokens: 8_192,
      family: "anthropic",
      envOverrides: [
        "OPENROUTER_PAID_GENERATOR_MODEL",
        "OPENROUTER_PRIORITY_MODEL",
      ],
    },
    quiz_free: {
      role: "quiz_free",
      primary: DEFAULT_GENERATOR_SLUG,
      fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
      reasoning: "low",
      maxTokens: 8_192,
      family: "anthropic",
      envOverrides: [
        "OPENROUTER_FREE_GENERATOR_MODEL",
        "OPENROUTER_GENERATOR_MODEL",
      ],
    },
    quiz_distiller: {
      role: "quiz_distiller",
      primary: DEFAULT_GENERATOR_SLUG,
      fallbacks: [],
      reasoning: "low",
      maxTokens: 4_096,
      family: "anthropic",
      envOverrides: ["OPENROUTER_DISTILLER_MODEL"],
    },
    quiz_verifier: {
      role: "quiz_verifier",
      primary: DEFAULT_VERIFIER_SLUG,
      fallbacks: [FALLBACK_VERIFIER_SLUG],
      reasoning: "none",
      maxTokens: 8_192,
      family: "deepseek",
      allowFallbacks: false,
      disallowAnthropic: true,
      envOverrides: [
        "OPENROUTER_NOTES_VERIFIER_MODEL",
        "OPENROUTER_VERIFIER_MODEL",
      ],
    },
    quiz_verifier_fallback: {
      role: "quiz_verifier_fallback",
      primary: FALLBACK_VERIFIER_SLUG,
      fallbacks: [],
      reasoning: "low",
      maxTokens: 8_192,
      family: "openai",
      allowFallbacks: false,
      disallowAnthropic: true,
      envOverrides: ["OPENROUTER_FALLBACK_VERIFIER_MODEL"],
    },
    notes_free: {
      role: "notes_free",
      primary: DEFAULT_NOTES_GENERATOR_SLUG,
      fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
      reasoning: "none",
      maxTokens: 8_192,
      family: "anthropic",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
      envOverrides: [
        "OPENROUTER_NOTES_MODEL",
        "OPENROUTER_NOTES_GENERATOR_MODEL",
        "OPENROUTER_NOTES_FREE_MODEL",
      ],
    },
    notes_paid: {
      role: "notes_paid",
      primary: DEFAULT_NOTES_GENERATOR_SLUG,
      fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
      reasoning: "none",
      maxTokens: 8_192,
      family: "anthropic",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
      envOverrides: [
        "OPENROUTER_NOTES_MODEL",
        "OPENROUTER_NOTES_GENERATOR_MODEL",
        "OPENROUTER_NOTES_PAID_MODEL",
      ],
    },
    notes_extractor: {
      role: "notes_extractor",
      primary: NOTES_EXTRACTOR_SLUG,
      fallbacks: [],
      reasoning: "none",
      maxTokens: 8_192,
      family: "deepseek",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
    },
    notes_planner: {
      role: "notes_planner",
      primary: NOTES_PLANNER_SLUG,
      fallbacks: [NOTES_ESCALATION_SLUG],
      reasoning: "none",
      maxTokens: 4_096,
      family: "anthropic",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
    },
    notes_writer: {
      role: "notes_writer",
      primary: NOTES_WRITER_SLUG,
      fallbacks: [NOTES_ESCALATION_SLUG],
      reasoning: "none",
      maxTokens: 8_192,
      family: "anthropic",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
    },
    notes_critic: {
      role: "notes_critic",
      primary: NOTES_CRITIC_SLUG,
      fallbacks: [],
      reasoning: "none",
      maxTokens: 4_096,
      family: "deepseek",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
      disallowAnthropic: true,
    },
    notes_escalation: {
      role: "notes_escalation",
      primary: NOTES_ESCALATION_SLUG,
      fallbacks: [],
      reasoning: "low",
      maxTokens: 8_192,
      family: "other",
      restrictedSlugs: [...ALLOWED_NOTES_SLUGS],
    },
    coach: {
      role: "coach",
      primary: DEFAULT_GENERATOR_SLUG,
      fallbacks: [],
      reasoning: "low",
      maxTokens: 2_048,
      family: "anthropic",
      envOverrides: ["OPENROUTER_COACH_MODEL"],
    },
    vision: {
      role: "vision",
      primary: DEFAULT_VISION_SLUG,
      fallbacks: [],
      reasoning: "low",
      maxTokens: 4_096,
      family: "other",
      envOverrides: ["OPENROUTER_VISION_MODEL"],
    },
  });

export function validateEnvModelOverrides(): {
  valid: boolean;
  errors: string[];
} {
  const errors = new Set<string>();

  for (const entry of Object.values(MODEL_ROUTES)) {
    for (const envVar of entry.envOverrides ?? []) {
      const value = process.env[envVar]?.trim();
      if (!value) continue;

      if (!isPinnedOpenRouterSlug(value)) {
        errors.add(
          `${envVar}="${value}" is not a pinned OpenRouter slug (no openrouter/auto, :free, or :online).`,
        );
      }

      if (
        entry.restrictedSlugs &&
        !entry.restrictedSlugs.some(
          (allowed) => allowed.toLowerCase() === value.toLowerCase(),
        )
      ) {
        errors.add(
          `${envVar}="${value}" is not in restrictedSlugs (${entry.restrictedSlugs.join(", ")}).`,
        );
      }

      if (entry.disallowAnthropic && getModelFamily(value) === "anthropic") {
        errors.add(
          `${envVar}="${value}" cannot belong to the Anthropic family for role "${entry.role}".`,
        );
      }
    }
  }

  return {
    valid: errors.size === 0,
    errors: Array.from(errors),
  };
}

export interface ResolvedModelRoute {
  role: ModelRouteRole;
  slug: string;
  fallbacks: string[];
  reasoning: "low" | "medium" | "high" | "none";
  maxTokens: number;
  family: ModelFamily;
  allowFallbacks: boolean;
  model: ReturnType<typeof getOpenRouterModel>;
}

export type ResolveRouteOptions = {
  tier?: string;
  degraded?: boolean;
  modelOverride?: string;
  reasoningEffort?: "low" | "medium" | "high" | "none";
  allowFallbacks?: boolean;
  generatorSlug?: string;
  allowSameFamily?: boolean;
};

function pickConfiguredEnvModel(envVars?: readonly string[]): string | undefined {
  if (!envVars) return undefined;
  for (const envVar of envVars) {
    const value = process.env[envVar]?.trim();
    if (value) return value;
  }
  return undefined;
}

function resolveRoutePlan(role: ModelRouteRole, options?: ResolveRouteOptions) {
  const route = MODEL_ROUTES[role];
  if (!route) {
    throw new IngestionError(
      "INVALID_MODEL_SLUG",
      `Unknown model route role "${role}".`,
      400,
    );
  }

  const override = options?.modelOverride?.trim();
  const isVerifierRole =
    role === "quiz_verifier" || role === "quiz_verifier_fallback";
  const isNotesRole = role.startsWith("notes_");

  let candidateSlug: string;

  if (role === "quiz_paid") {
    if (override) {
      candidateSlug = override;
    } else if (options?.degraded) {
      candidateSlug =
        pickConfiguredEnvModel(MODEL_ROUTES.quiz_free.envOverrides) ||
        DEFAULT_GENERATOR_SLUG;
    } else {
      candidateSlug =
        pickConfiguredEnvModel(route.envOverrides) || route.primary;
    }
  } else if (role === "quiz_verifier") {
    const notesModelEnv = process.env.OPENROUTER_NOTES_MODEL?.trim();
    const safeSameFamilyNotesModel =
      options?.allowSameFamily &&
      notesModelEnv &&
      getModelFamily(notesModelEnv) !== "anthropic"
        ? notesModelEnv
        : undefined;

    candidateSlug =
      override ||
      process.env.OPENROUTER_NOTES_VERIFIER_MODEL?.trim() ||
      safeSameFamilyNotesModel ||
      process.env.OPENROUTER_VERIFIER_MODEL?.trim() ||
      route.primary;
  } else if (role === "notes_free" || role === "notes_paid") {
    candidateSlug =
      override ||
      pickConfiguredEnvModel(route.envOverrides) ||
      (options?.degraded ? NOTES_FALLBACK_SLUG : undefined) ||
      route.primary;
  } else if (role === "notes_planner" || role === "notes_writer") {
    candidateSlug =
      override ||
      pickConfiguredEnvModel(route.envOverrides) ||
      (options?.degraded ? NOTES_ESCALATION_SLUG : undefined) ||
      route.primary;
  } else {
    candidateSlug =
      override || pickConfiguredEnvModel(route.envOverrides) || route.primary;
  }

  const slug = route.restrictedSlugs
    ? resolveAllowedNotesSlug(candidateSlug)
    : candidateSlug;

  if (isVerifierRole && !options?.allowSameFamily) {
    const generatorSlug =
      role === "quiz_verifier"
        ? options?.generatorSlug?.trim() ||
          process.env.OPENROUTER_NOTES_MODEL?.trim() ||
          process.env.OPENROUTER_NOTES_GENERATOR_MODEL?.trim() ||
          process.env.OPENROUTER_GENERATOR_MODEL?.trim() ||
          DEFAULT_GENERATOR_SLUG
        : options?.generatorSlug?.trim() ||
          process.env.OPENROUTER_GENERATOR_MODEL?.trim() ||
          DEFAULT_GENERATOR_SLUG;

    assertCrossFamilyVerifier(generatorSlug, slug);
  }

  assertPinnedOpenRouterSlug(slug);

  if (route.disallowAnthropic && getModelFamily(slug) === "anthropic") {
    const message =
      role === "quiz_verifier"
        ? `Verifier model "${slug}" cannot be in the Anthropic family. Verifier must differ in family from generator and never use Anthropic.`
        : role === "quiz_verifier_fallback"
          ? `Fallback verifier model "${slug}" cannot be in the Anthropic family. Fallback into Anthropic is strictly prohibited.`
          : `Model "${slug}" for role "${role}" cannot belong to the Anthropic family.`;
    throw new IngestionError("CROSS_FAMILY_VIOLATION", message, 400);
  }

  const allowFallbacks = options?.allowFallbacks ?? route.allowFallbacks ?? true;
  const family = getModelFamily(slug);
  const fallbacks = route.fallbacks.filter(
    (fallbackSlug) => fallbackSlug.toLowerCase() !== slug.toLowerCase(),
  );

  let reasoning: "low" | "medium" | "high" | "none";
  let modelReasoningEffort: "low" | "medium" | "high" | "none" | undefined;

  if (role === "quiz_verifier") {
    const requested =
      options?.reasoningEffort ??
      (/\bo[134](?:-|$)/i.test(slug) ? "low" : "none");
    reasoning =
      requested === "none" && isReasoningMandatorySlug(slug) ? "low" : requested;
    modelReasoningEffort = reasoning;
  } else if (isNotesRole) {
    const requested =
      options?.reasoningEffort ??
      (slug === NOTES_FALLBACK_SLUG ? "low" : "none");
    reasoning =
      requested === "none" && isReasoningMandatorySlug(slug) ? "low" : requested;
    modelReasoningEffort = reasoning;
  } else if (role === "vision") {
    const requested = options?.reasoningEffort ?? route.reasoning;
    reasoning =
      requested === "none" && isReasoningMandatorySlug(slug) ? "low" : requested;
    modelReasoningEffort = reasoning;
  } else {
    const requested = options?.reasoningEffort ?? route.reasoning;
    reasoning =
      requested === "none" && isReasoningMandatorySlug(slug) ? "low" : requested;
    modelReasoningEffort =
      options?.reasoningEffort === "none" && isReasoningMandatorySlug(slug)
        ? "low"
        : options?.reasoningEffort;
  }

  return {
    role,
    slug,
    fallbacks,
    reasoning,
    modelReasoningEffort,
    maxTokens: route.maxTokens,
    family,
    allowFallbacks,
  };
}

export function resolveRoute(
  role: ModelRouteRole,
  options?: ResolveRouteOptions,
): ResolvedModelRoute {
  const plan = resolveRoutePlan(role, options);

  const modelOptions: {
    allowFallbacks?: boolean;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  } = {};
  if (!plan.allowFallbacks) {
    modelOptions.allowFallbacks = false;
  }
  if (plan.modelReasoningEffort !== undefined) {
    modelOptions.reasoningEffort = plan.modelReasoningEffort;
  }

  const model = getOpenRouterModel(
    plan.slug,
    Object.keys(modelOptions).length > 0 ? modelOptions : undefined,
  );

  return {
    role: plan.role,
    slug: plan.slug,
    fallbacks: plan.fallbacks,
    reasoning: plan.reasoning,
    maxTokens: plan.maxTokens,
    family: plan.family,
    allowFallbacks: plan.allowFallbacks,
    model,
  };
}

export function getVisionModel(options?: { modelOverride?: string }) {
  return resolveRoute("vision", options).model;
}

export function getOpenRouterGeneratorModel(
  tier: string = "contender",
  options?: {
    degraded?: boolean;
    modelOverride?: string;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  },
) {
  const role: ModelRouteRole = isPaidTier(tier) ? "quiz_paid" : "quiz_free";
  return resolveRoute(role, { tier, ...options }).model;
}

export function getNoteSummarizerModel(
  tier: string = "contender",
  options?: { degraded?: boolean; modelOverride?: string },
) {
  const role: ModelRouteRole = isPaidTier(tier) ? "notes_paid" : "notes_free";
  return resolveRoute(role, { tier, ...options }).model;
}

export function getNotesFallbackModels(
  primarySlug?: string | null,
): ReturnType<typeof getOpenRouterModel>[] {
  if (!getOpenRouterApiKey()) return [];
  const route = MODEL_ROUTES.notes_free;
  const normalizedPrimary = (primarySlug || "").trim().toLowerCase();
  const orderedFallbacks = [...route.fallbacks, route.primary].filter(
    (slug, index, arr) =>
      slug.toLowerCase() !== normalizedPrimary && arr.indexOf(slug) === index,
  );

  return orderedFallbacks.map(
    (slug) => resolveRoute("notes_free", { modelOverride: slug }).model,
  );
}

export function resolveNotesCompilerSlug(
  role: NotesCompilerModelRole,
  options?: { escalate?: boolean; escalationAttempt?: number },
): string {
  const attempt = options?.escalationAttempt ?? 1;
  const withinLimit = attempt <= NOTES_MAX_ESCALATION_ATTEMPTS;

  switch (role) {
    case "extractor":
      return NOTES_EXTRACTOR_SLUG;
    case "critic":
      return NOTES_CRITIC_SLUG;
    case "planner":
      if (options?.escalate && withinLimit) {
        return NOTES_ESCALATION_SLUG;
      }
      return NOTES_PLANNER_SLUG;
    case "writer":
      if (options?.escalate && withinLimit) {
        return NOTES_ESCALATION_SLUG;
      }
      return NOTES_WRITER_SLUG;
    case "escalation":
      if (withinLimit) {
        return NOTES_ESCALATION_SLUG;
      }
      return NOTES_WRITER_SLUG;
    default:
      return NOTES_WRITER_SLUG;
  }
}

const NOTES_COMPILER_ROLE_MAP: Record<NotesCompilerModelRole, ModelRouteRole> = {
  extractor: "notes_extractor",
  critic: "notes_critic",
  planner: "notes_planner",
  writer: "notes_writer",
  escalation: "notes_escalation",
};

export function getNotesCompilerModel(
  role: NotesCompilerModelRole,
  options?: { escalate?: boolean; escalationAttempt?: number },
): {
  model: ReturnType<typeof getOpenRouterModel>;
  slug: string;
  role: NotesCompilerModelRole;
  escalated: boolean;
} {
  const targetSlug = resolveNotesCompilerSlug(role, options);
  const routeRole = NOTES_COMPILER_ROLE_MAP[role] ?? "notes_writer";
  const resolved = resolveRoute(routeRole, { modelOverride: targetSlug });

  return {
    model: resolved.model,
    slug: resolved.slug,
    role,
    escalated: resolved.slug === NOTES_ESCALATION_SLUG,
  };
}

export function getNotesV2RoutingBundle(options?: {
  escalateWriter?: boolean;
  escalationAttempt?: number;
}) {
  return {
    extractor: getNotesCompilerModel("extractor"),
    critic: getNotesCompilerModel("critic"),
    planner: getNotesCompilerModel("planner"),
    writer: getNotesCompilerModel("writer", {
      escalate: options?.escalateWriter,
      escalationAttempt: options?.escalationAttempt,
    }),
    escalationSlug: NOTES_ESCALATION_SLUG,
    maxEscalationAttempts: NOTES_MAX_ESCALATION_ATTEMPTS,
  };
}

export function computeNotesV2DeckCogsUsd(input: {
  telemetryCostUsd?: number;
  totalTokens?: number;
  visionCostUsd?: number;
  reservedCostUsd?: number;
  tokenRateUsdPerMillion?: number;
  modelSlug?: string;
  inputTokens?: number;
  outputTokens?: number;
}): number {
  let baseCost = 0;
  if (
    typeof input.telemetryCostUsd === "number" &&
    Number.isFinite(input.telemetryCostUsd) &&
    input.telemetryCostUsd > 0
  ) {
    baseCost = input.telemetryCostUsd;
  } else if (
    typeof input.inputTokens === "number" ||
    typeof input.outputTokens === "number" ||
    (input.modelSlug &&
      typeof input.totalTokens === "number" &&
      Number.isFinite(input.totalTokens) &&
      input.totalTokens > 0 &&
      !input.tokenRateUsdPerMillion)
  ) {
    baseCost = estimateModelCostUsd(input.modelSlug, {
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      totalTokens: input.totalTokens,
    });
  } else if (
    typeof input.totalTokens === "number" &&
    Number.isFinite(input.totalTokens) &&
    input.totalTokens > 0
  ) {
    const rate =
      typeof input.tokenRateUsdPerMillion === "number" &&
      Number.isFinite(input.tokenRateUsdPerMillion) &&
      input.tokenRateUsdPerMillion > 0
        ? input.tokenRateUsdPerMillion
        : 0.8;
    baseCost = (input.totalTokens / 1_000_000) * rate;
  } else if (
    typeof input.reservedCostUsd === "number" &&
    Number.isFinite(input.reservedCostUsd) &&
    input.reservedCostUsd > 0
  ) {
    baseCost = input.reservedCostUsd;
  }

  const visionCost =
    typeof input.visionCostUsd === "number" &&
    Number.isFinite(input.visionCostUsd) &&
    input.visionCostUsd > 0
      ? input.visionCostUsd
      : 0;

  const total = Math.max(0, baseCost + visionCost);
  return Number(total.toFixed(6));
}

export function getDistillerModel(options?: {
  modelOverride?: string;
  reasoningEffort?: "low" | "medium" | "high" | "none";
}) {
  // Stage 1 Lossless Academic Distiller is strictly locked to Claude Haiku 5.5
  if (getOpenRouterApiKey()) {
    const { model } = resolveRoute("quiz_distiller", options);
    return Object.assign(model, { model });
  }

  const plan = resolveRoutePlan("quiz_distiller", options);
  const fallbackModel = getGenerationModel("contender", {
    modelOverride: plan.slug,
    reasoningEffort: options?.reasoningEffort,
  });
  return Object.assign(fallbackModel, { model: fallbackModel });
}

export function getCoachModel(
  _tier: string = "contender",
  options?: {
    degraded?: boolean;
    modelOverride?: string;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  },
) {
  // AI Coach is strictly locked to Claude Haiku 5.5 for high-speed Socratic chat and zero runaway COGS
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const isExplicitOtherProvider =
    provider === "local" ||
    provider === "ollama" ||
    provider === "gemini" ||
    provider === "groq";

  if (getOpenRouterApiKey() && !isExplicitOtherProvider) {
    return resolveRoute("coach", options).model;
  }

  const plan = resolveRoutePlan("coach", options);
  return getGenerationModel("contender", {
    ...options,
    modelOverride: plan.slug,
  });
}

export function getVerifierModel(options?: {
  generatorSlug?: string;
  modelOverride?: string;
  allowSameFamily?: boolean;
}) {
  return resolveRoute("quiz_verifier", options).model;
}

export function getFallbackVerifierModel(options?: {
  generatorSlug?: string;
  modelOverride?: string;
}) {
  return resolveRoute("quiz_verifier_fallback", options).model;
}

export function getGeminiApiKey(): string | null {
  const key = (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GEMINI_KEY ||
    process.env.GOOGLE_API_KEY
  )?.trim();
  if (
    key &&
    key !== "your-gemini-key-here" &&
    key !== "your-api-key-here" &&
    !key.includes("placeholder")
  ) {
    return key;
  }
  return null;
}

export function getGeminiModel(modelOverride?: string) {
  const googleApiKey = getGeminiApiKey();
  if (googleApiKey) {
    const defaultModel = "gemini-3.6-flash";
    const modelId = modelOverride || process.env.GEMINI_MODEL?.trim() || defaultModel;
    return createGoogleGenerativeAI({ apiKey: googleApiKey })(modelId);
  }
  return null;
}

export function getGroqModel(modelOverride?: string) {
  const groqApiKey = process.env.GROQ_API_KEY?.trim();
  if (groqApiKey && groqApiKey !== "your-groq-key-here") {
    const modelId =
      modelOverride || process.env.GROQ_MODEL?.trim() || "qwen/qwen3.8-27b";
    const groq = createOpenAI({
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: groqApiKey,
    });
    return groq.chat(modelId);
  }
  return null;
}

export function getLocalModel() {
  const baseURL =
    process.env.LOCAL_AI_BASE_URL?.trim() || "http://127.0.0.1:11434/v1";
  const modelId = process.env.LOCAL_AI_MODEL?.trim() || "qwen2.5:7b";
  const local = createOpenAI({
    baseURL,
    apiKey: "ollama",
  });
  return local.chat(modelId);
}

export function getGenerationModel(
  tier: string = "contender",
  options?: {
    degraded?: boolean;
    modelOverride?: string;
    reasoningEffort?: "low" | "medium" | "high" | "none";
  },
) {
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const isPriority = isPaidTier(tier);
  const openRouterKey = getOpenRouterApiKey();

  // If explicitly specified in .env.local
  if (provider === "local" || provider === "ollama") {
    const local = getLocalModel();
    if (local) return local;
  }

  const isExplicitOtherProvider =
    provider === "local" ||
    provider === "ollama" ||
    provider === "gemini" ||
    provider === "groq";

  // 1. Check OPENROUTER_API_KEY first (if set and valid, return pinned OpenRouter model)
  if (openRouterKey && !isExplicitOtherProvider) {
    const model =
      tier === "notes"
        ? getNoteSummarizerModel("contender", options)
        : getOpenRouterGeneratorModel(tier, options);
    console.log(
      `[AI Routing] Tier=${tier} | Primary=OpenRouter (${(model as any)?.modelId || PRIORITY_GENERATOR_SLUG}) | AI_PROVIDER=${provider || "none"}`,
    );
    return model;
  }

  if (provider === "gemini") {
    const envModel = process.env.GEMINI_MODEL?.trim();
    const defaultGemini = "gemini-3.6-flash";
    const gemini = getGeminiModel(envModel || defaultGemini);
    if (gemini) return gemini;
  }
  if (provider === "groq") {
    const groq = getGroqModel();
    if (groq) return groq;
  }

  // 2. Fallback to OpenRouter if configured
  if (openRouterKey) {
    return tier === "notes"
      ? getNoteSummarizerModel("contender", options)
      : getOpenRouterGeneratorModel(tier, options);
  }

  // 4. Smart Model Routing for Cram Pass and Pro/Tutor users
  if (isPriority) {
    const geminiPro = getGeminiModel(process.env.GEMINI_MODEL?.trim() || "gemini-3.6-flash");
    if (geminiPro) {
      console.log(
        `[AI Routing] Tier=${tier} | Primary=Gemini (${(geminiPro as any)?.modelId || "gemini-3.6-flash"}) (OpenRouter key was ${openRouterKey ? "bypassed due to AI_PROVIDER=" + provider : "missing"})`,
      );
      return geminiPro;
    }
  }

  // 5. Lowest-cost default: Groq (ultra-fast, zero-cost) or Gemini 3.6 Flash
  const groq = getGroqModel();
  if (groq) return groq;

  const gemini = getGeminiModel(process.env.GEMINI_MODEL?.trim() || "gemini-3.6-flash");
  if (gemini) return gemini;

  throw new IngestionError(
    "AI_NOT_CONFIGURED",
    "AI service is not configured. Add OPENROUTER_API_KEY, GROQ_API_KEY, or GEMINI_API_KEY to your environment variables.",
    503,
  );
}
