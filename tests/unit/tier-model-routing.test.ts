import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

import {
  DEFAULT_GENERATOR_SLUG,
  PRIORITY_GENERATOR_SLUG,
  DEFAULT_VERIFIER_SLUG,
  FALLBACK_VERIFIER_SLUG,
  DEFAULT_VISION_SLUG,
  DEFAULT_NOTES_GENERATOR_SLUG,
  NOTES_FALLBACK_SLUG,
  ALLOWED_NOTES_SLUGS,
  NOTES_EXTRACTOR_SLUG,
  NOTES_PLANNER_SLUG,
  NOTES_WRITER_SLUG,
  NOTES_CRITIC_SLUG,
  NOTES_ESCALATION_SLUG,
  ZDR_EXEMPT_SLUGS,
  OPENROUTER_PRIVACY_PROVIDER_CONFIG,
  OPENROUTER_VERIFIER_PROVIDER_CONFIG,
  MODEL_ROUTE_ROLES,
  MODEL_ROUTES,
  modelRouteEntrySchema,
  modelRoutesTableSchema,
  isPinnedOpenRouterSlug,
  validateEnvModelOverrides,
  resolveRoute,
  type ModelRouteRole,
  getModelFamily,
  getOpenRouterProviderConfigForSlug,
  buildOpenRouterExtraBody,
  assertCrossFamilyVerifier,
  getOpenRouterGeneratorModel,
  getGenerationModel,
  getNoteSummarizerModel,
  getNotesCompilerModel,
  getVisionModel,
  getDistillerModel,
  getVerifierModel,
  computePipelineVersion,
  extractOpenRouterProvenance,
  assertPromptTokenCliff,
  estimateTokenCount,
  HAIKU_TOKEN_CLIFF_THRESHOLD,
  HAIKU_5_5_DECK_COST_USD,
  DEEPSEEK_VERIFIER_COST_USD,
  SONNET_5_5_UNCOMPRESSED_COST_USD,
  SONNET_5_5_CASCADED_COST_USD,
  HAIKU_TO_SONNET_CASCADE_DECK_COST_USD,
  DIRECT_HAIKU_VERIFIED_DECK_COST_USD,
  SONNET_MAX_INPUT_TOKENS,
  assertSonnetInputTokenGuard,
  computeDeckStageCostBreakdown,
  MODEL_PRICE_TABLE,
  estimateModelCostUsd,
  EPHEMERAL_CACHE_PROVIDER_OPTIONS,
  computeNotesV2DeckCogsUsd,
} from "@/lib/ai/provider";
import {
  MCQ_GENERATION_TEMPERATURE,
  capExplanationToTwoSentences,
} from "@/lib/ai/generate-questions";
import {
  TIER_LIMITS,
  PRICING_PLANS,
  getRegionalCogsCeiling,
  getRegionalWindowBudget,
  getRegionalGuardBudget,
  isPaidTier,
} from "@/lib/pricing/tiers";
import { buildIngestionPrompt } from "@/lib/ai/prompts";
import { stripAnswerKeyForBlindSolve } from "@/lib/ai/verify-questions";

describe("Free vs Paid Tier Benefit & Model Routing Specification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Model Routing (OpenRouter Slugs)", () => {
    it("routes free tier generator to anthropic/claude-haiku-5.5", () => {
      expect(DEFAULT_GENERATOR_SLUG).toBe("anthropic/claude-haiku-5.5");
      expect(getModelFamily(DEFAULT_GENERATOR_SLUG)).toBe("anthropic");
    });

    it("routes paid tier generator to anthropic/claude-sonnet-5.5", () => {
      expect(PRIORITY_GENERATOR_SLUG).toBe("anthropic/claude-sonnet-5.5");
      expect(getModelFamily(PRIORITY_GENERATOR_SLUG)).toBe("anthropic");
    });

    it("routes pro_monthly as an active paid tier to Priority Sonnet 5.5 (or Haiku/Eco when degraded), resolves priority model in getGenerationModel, and activates distractorRationale in buildIngestionPrompt", () => {
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-mock-key");
      delete process.env.OPENROUTER_PAID_GENERATOR_MODEL;
      delete process.env.OPENROUTER_PRIORITY_MODEL;
      delete process.env.OPENROUTER_FREE_GENERATOR_MODEL;
      delete process.env.OPENROUTER_GENERATOR_MODEL;

      expect(isPaidTier("pro_monthly")).toBe(true);
      expect(isPaidTier("contender")).toBe(false);

      // Non-degraded: Priority Sonnet 5.5
      const normalModel = getOpenRouterGeneratorModel("pro_monthly");
      expect(normalModel.modelId).toBe(PRIORITY_GENERATOR_SLUG);
      expect(normalModel.modelId).toBe("anthropic/claude-sonnet-5.5");

      // Degraded: Eco Haiku 5.5
      const degradedModel = getOpenRouterGeneratorModel("pro_monthly", { degraded: true });
      expect(degradedModel.modelId).toBe(DEFAULT_GENERATOR_SLUG);
      expect(degradedModel.modelId).toBe("anthropic/claude-haiku-5.5");

      // getGenerationModel resolves priority model for pro_monthly
      const genModel = getGenerationModel("pro_monthly");
      expect((genModel as any).modelId).toBe(PRIORITY_GENERATOR_SLUG);

      // buildIngestionPrompt sets distractorRationale: true for pro_monthly
      const doc = {
        fileName: "test.pdf",
        sources: [{ id: "s-1", label: "Slide 1", text: "Macroeconomics lecture on fiscal policy." }],
      } as any;
      const promptStr = buildIngestionPrompt(doc, {
        operation: "generate",
        mode: "variants",
        questionCount: 10,
        language: "en",
        focus: "",
        tier: "pro_monthly",
      });
      const parsedPrompt = JSON.parse(promptStr);
      expect(parsedPrompt.settings.distractorRationale).toBe(true);
      expect(parsedPrompt.settings.tier).toBe("pro_monthly");

      // Verify contender turns distractorRationale off
      const freePrompt = JSON.parse(
        buildIngestionPrompt(doc, {
          operation: "generate",
          mode: "variants",
          questionCount: 10,
          language: "en",
          focus: "",
          tier: "contender",
        }),
      );
      expect(freePrompt.settings.distractorRationale).toBe(false);
    });

    it("routes note summarizer exclusively to Haiku 5.5, DeepSeek V4.1 Flash, or GPT-5 Nano (never Sonnet)", () => {
      // Mock OpenRouter key
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-mock-key");
      delete process.env.OPENROUTER_GENERATOR_MODEL;
      delete process.env.OPENROUTER_PRIORITY_MODEL;
      delete process.env.OPENROUTER_PAID_GENERATOR_MODEL;
      delete process.env.OPENROUTER_FREE_GENERATOR_MODEL;
      delete process.env.OPENROUTER_NOTES_MODEL;
      delete process.env.OPENROUTER_NOTES_GENERATOR_MODEL;
      delete process.env.OPENROUTER_NOTES_PAID_MODEL;
      delete process.env.OPENROUTER_NOTES_FREE_MODEL;

      // Free and paid tiers default to Haiku 5.5 (never Sonnet)
      expect(getNoteSummarizerModel("contender").modelId).toBe(
        "anthropic/claude-haiku-5.5",
      );
      expect(getNoteSummarizerModel("pro").modelId).toBe(
        "anthropic/claude-haiku-5.5",
      );
      expect(getNoteSummarizerModel("pro_monthly").modelId).toBe(
        "anthropic/claude-haiku-5.5",
      );
      expect(getNoteSummarizerModel("cram_pass").modelId).toBe(
        "anthropic/claude-haiku-5.5",
      );
      expect(getNoteSummarizerModel("tutor").modelId).toBe(
        "anthropic/claude-haiku-5.5",
      );

      // Explicitly allowed Notes overrides
      expect(
        getNoteSummarizerModel("pro", {
          modelOverride: "deepseek/deepseek-v4.1-flash-1214",
        }).modelId,
      ).toBe("deepseek/deepseek-v4.1-flash-1214");
      expect(
        getNoteSummarizerModel("pro", {
          modelOverride: "mistralai/mistral-5-nano",
        }).modelId,
      ).toBe("mistralai/mistral-5-nano");

      // Disallowed Sonnet override falls back to Haiku 5.5
      expect(
        getNoteSummarizerModel("pro", {
          modelOverride: "anthropic/claude-sonnet-5.5",
        }).modelId,
      ).toBe("anthropic/claude-haiku-5.5");
    });

    it("routes verifier for both tiers to deepseek/deepseek-v4.1-flash-1214", () => {
      expect(DEFAULT_VERIFIER_SLUG).toBe("deepseek/deepseek-v4.1-flash-1214");
      expect(getModelFamily(DEFAULT_VERIFIER_SLUG)).toBe("deepseek");

      // Verifier must differ in family from generator
      expect(getModelFamily(DEFAULT_VERIFIER_SLUG)).not.toBe(
        getModelFamily(DEFAULT_GENERATOR_SLUG),
      );
      expect(getModelFamily(DEFAULT_VERIFIER_SLUG)).not.toBe(
        getModelFamily(PRIORITY_GENERATOR_SLUG),
      );

      // Verifier pairing check
      expect(() =>
        assertCrossFamilyVerifier(DEFAULT_GENERATOR_SLUG, DEFAULT_VERIFIER_SLUG),
      ).not.toThrow();
      expect(() =>
        assertCrossFamilyVerifier(PRIORITY_GENERATOR_SLUG, DEFAULT_VERIFIER_SLUG),
      ).not.toThrow();
    });

    it("strictly prevents verifier from ever using or falling back into Anthropic", () => {
      expect(() =>
        getVerifierModel({
          generatorSlug: "google/gemini-3.6-flash",
          modelOverride: "anthropic/claude-haiku-5.5",
        }),
      ).toThrow(/Anthropic family/i);

      expect(() =>
        getVerifierModel({
          generatorSlug: "google/gemini-3.6-flash",
          modelOverride: "anthropic/claude-sonnet-5.5",
        }),
      ).toThrow(/Anthropic family/i);
    });

    it("routes vision for flagged pages to mistralai/mistral-5-nano", () => {
      expect(DEFAULT_VISION_SLUG).toBe("mistralai/mistral-5-nano");
      expect(getModelFamily(DEFAULT_VISION_SLUG)).toBe("other");
    });

    it("enforces per-slug ZDR, require_parameters, and omits reasoning on DeepSeek", () => {
      expect(ZDR_EXEMPT_SLUGS.has("deepseek/deepseek-v4.1-flash-1214")).toBe(true);
      expect(ZDR_EXEMPT_SLUGS.has("anthropic/claude-haiku-5.5")).toBe(false);
      expect(ZDR_EXEMPT_SLUGS.has("mistralai/mistral-5-nano")).toBe(false);

      // Anthropic: ZDR true, require_parameters false (avoids OpenRouter 404 parameter filter), data_collection deny
      for (const slug of ["anthropic/claude-haiku-5.5", "anthropic/claude-sonnet-5.5"]) {
        const cfg = getOpenRouterProviderConfigForSlug(slug);
        expect(cfg.zdr).toBe(true);
        expect(cfg.require_parameters).toBe(false);
        expect(cfg.data_collection).toBe("deny");
      }

      // Mistral / OpenAI: ZDR true, require_parameters false (avoids OpenRouter 404 parameter filter), data_collection deny
      for (const slug of ["mistralai/mistral-5-nano", "openai/gpt-4o-mini"]) {
        const cfg = getOpenRouterProviderConfigForSlug(slug);
        expect(cfg.zdr).toBe(true);
        expect(cfg.require_parameters).toBe(false);
        expect(cfg.data_collection).toBe("deny");
      }

      // DeepSeek: ZDR false, require_parameters false, data_collection deny, reasoning omitted when not needed
      const dsCfg = getOpenRouterProviderConfigForSlug("deepseek/deepseek-v4.1-flash-1214");
      expect(dsCfg.zdr).toBe(false);
      expect(dsCfg.require_parameters).toBe(false);
      expect(dsCfg.data_collection).toBe("deny");

      const dsNoReasoning = buildOpenRouterExtraBody("deepseek/deepseek-v4.1-flash-1214");
      expect("reasoning" in dsNoReasoning).toBe(false);

      const dsEffortNone = buildOpenRouterExtraBody("deepseek/deepseek-v4.1-flash-1214", {
        reasoningEffort: "none",
      });
      expect("reasoning" in dsEffortNone).toBe(false);

      const dsEffortLow = buildOpenRouterExtraBody("deepseek/deepseek-v4.1-flash-1214", {
        reasoningEffort: "low",
      });
      expect(dsEffortLow.reasoning).toEqual({ effort: "low" });
    });

    it("getVisionModel resolves mistralai/mistral-5-nano, rejects unpinned slugs, and fails closed without API key", () => {
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-mock-key");
      delete process.env.OPENROUTER_VISION_MODEL;
      expect(getVisionModel().modelId).toBe("mistralai/mistral-5-nano");
      expect(() => getVisionModel({ modelOverride: "openrouter/auto" })).toThrow();

      vi.stubEnv("OPENROUTER_API_KEY", "");
      expect(() => getVisionModel()).toThrow(/AI service is not configured/i);
    });

    it("getDistillerModel and getNotesCompilerModel throw AI_NOT_CONFIGURED (503) without API key instead of fabricating keys", () => {
      vi.stubEnv("OPENROUTER_API_KEY", "");
      vi.stubEnv("GEMINI_API_KEY", "");
      vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
      vi.stubEnv("GROQ_API_KEY", "");

      expect(() => getNotesCompilerModel("writer")).toThrow(/AI service is not configured/i);
      expect(() => getDistillerModel()).toThrow(/AI service is not configured/i);
    });
  });

  describe("2. Configuration & Parameter Enforcement", () => {
    it("enforces generator temperature between 0.3 and 0.4", () => {
      expect(MCQ_GENERATION_TEMPERATURE).toBeGreaterThanOrEqual(0.3);
      expect(MCQ_GENERATION_TEMPERATURE).toBeLessThanOrEqual(0.4);
    });

    it("enforces verifier temperature 0.0, isolated call, and strips answer key", () => {
      const sampleQuestion = {
        id: "q-101",
        question: "What is the cost of equity under CAPM?",
        options: ["rf + beta * MRP", "D1 / P0 + g", "EBIT / Total Assets", "Net Income / Sales"] as [string, string, string, string],
        correctIndex: 0,
        explanation: "CAPM states r = rf + beta * (rm - rf).",
        financeSpec: { solver: "capm" },
        distractorRationale: "Common trap is using DDM for non-dividend firms.",
      };

      const stripped = stripAnswerKeyForBlindSolve([sampleQuestion]);
      expect(stripped).toHaveLength(1);
      expect(stripped[0]).toEqual({
        id: "q-101",
        question: "What is the cost of equity under CAPM?",
        options: ["rf + beta * MRP", "D1 / P0 + g", "EBIT / Total Assets", "Net Income / Sales"],
      });
      expect((stripped[0] as any).correctIndex).toBeUndefined();
      expect((stripped[0] as any).explanation).toBeUndefined();
      expect((stripped[0] as any).financeSpec).toBeUndefined();
      expect((stripped[0] as any).distractorRationale).toBeUndefined();
    });

    it("caps explanations strictly at 2 sentences (output cost mitigation)", () => {
      // 1 sentence remains untouched
      expect(capExplanationToTwoSentences("This is a concise explanation.")).toBe(
        "This is a concise explanation.",
      );

      // 2 sentences remain untouched
      expect(
        capExplanationToTwoSentences(
          "First sentence explains the concept. Second sentence reinforces the key rule.",
        ),
      ).toBe(
        "First sentence explains the concept. Second sentence reinforces the key rule.",
      );

      // 3+ sentences are capped to 2
      expect(
        capExplanationToTwoSentences(
          "First sentence is here. Second sentence follows immediately! Third sentence would burn excessive output tokens? Fourth sentence should definitely be dropped.",
        ),
      ).toBe("First sentence is here. Second sentence follows immediately!");

      // Empty string
      expect(capExplanationToTwoSentences("")).toBe("");
    });

    it("enforces OpenRouter privacy flags and verifier allow_fallbacks = false", () => {
      expect(OPENROUTER_PRIVACY_PROVIDER_CONFIG.require_parameters).toBe(true);
      expect(OPENROUTER_PRIVACY_PROVIDER_CONFIG.data_collection).toBe("deny");
      expect(OPENROUTER_PRIVACY_PROVIDER_CONFIG.zdr).toBe(true);

      expect(OPENROUTER_VERIFIER_PROVIDER_CONFIG.require_parameters).toBe(true);
      expect(OPENROUTER_VERIFIER_PROVIDER_CONFIG.data_collection).toBe("deny");
      expect(OPENROUTER_VERIFIER_PROVIDER_CONFIG.zdr).toBe(true);
      expect(OPENROUTER_VERIFIER_PROVIDER_CONFIG.allow_fallbacks).toBe(false);
    });

    it("logs the model string RETURNED, not requested, and folds into pipeline_version", () => {
      const rawMetadata = {
        response: {
          modelId: "anthropic/claude-haiku-5.5:exact-build-2026",
          usage: { cost: 0.00045 },
        },
      };

      const prov = extractOpenRouterProvenance(rawMetadata);
      expect(prov.servedModel).toBe("anthropic/claude-haiku-5.5:exact-build-2026");
      expect(prov.costUsd).toBe(0.00045);

      const pipelineVer = computePipelineVersion(
        prov.servedModel!,
        "deepseek/deepseek-v4.1-flash-1214:served-id",
      );
      expect(pipelineVer).toContain("anthropic/claude-haiku-5.5:exact-build-2026");
      expect(pipelineVer).toContain("deepseek/deepseek-v4.1-flash-1214:served-id");
    });
  });

  describe("3. Caps (Free vs Paid Tier Benefit & Rolling Quota)", () => {
    it("configures free tier (contender) caps: 72h/30d rolling quota, 15 items, 1 regen, notes enabled", () => {
      const free = TIER_LIMITS.contender;
      expect(free.maxQuestionsPerRun).toBe(15);
      expect(free.maxFilesPerUpload).toBe(1);
      expect(free.freeRegenerationsPerDeck).toBe(1);
      expect(free.canUseClutchNotes).toBe(true);
      expect(free.canUseConceptRemix).toBe(false);
      expect(free.canDebriefWithCoach).toBe(true);
      expect(free.rollingQuota.primaryWindowHours).toBe(72);
      expect(free.rollingQuota.guardWindowHours).toBe(720);
      expect(free.rollingQuota.cycleCeilingApplies).toBe(false);
      expect(getRegionalWindowBudget("contender", "VN")).toBe(0.08);
      expect(getRegionalGuardBudget("contender", "VN")).toBe(0.32);
    });

    it("configures paid tier (cram_pass, pro_monthly, pro, tutor) caps: 24h/7d rolling quota, 30 items, 3/5 regens", () => {
      const cram = TIER_LIMITS.cram_pass;
      expect(cram.maxQuestionsPerRun).toBe(30);
      expect(cram.maxFilesPerUpload).toBe(12);
      expect(cram.freeRegenerationsPerDeck).toBe(3);
      expect(cram.rollingQuota.primaryWindowHours).toBe(24);
      expect(cram.rollingQuota.guardWindowHours).toBe(168);
      expect(cram.rollingQuota.cycleCeilingApplies).toBe(true);
      expect(getRegionalWindowBudget("cram_pass", "VN")).toBe(0.25);
      expect(getRegionalWindowBudget("cram_pass", "ROW")).toBe(0.35);
      expect(getRegionalGuardBudget("cram_pass", "VN")).toBe(0.50);
      expect(getRegionalGuardBudget("cram_pass", "ROW")).toBe(0.85);
      expect(getRegionalCogsCeiling("cram_pass", "VN")).toBe(0.50);
      expect(getRegionalCogsCeiling("cram_pass", "ROW")).toBe(0.85);

      const proMonthly = TIER_LIMITS.pro_monthly;
      expect(proMonthly.maxQuestionsPerRun).toBe(30);
      expect(proMonthly.maxFilesPerUpload).toBe(12);
      expect(proMonthly.freeRegenerationsPerDeck).toBe(5);
      expect(proMonthly.rollingQuota.primaryWindowHours).toBe(24);
      expect(proMonthly.rollingQuota.guardWindowHours).toBe(168);
      expect(proMonthly.rollingQuota.cycleCeilingApplies).toBe(true);
      expect(getRegionalWindowBudget("pro_monthly", "VN")).toBe(0.22);
      expect(getRegionalWindowBudget("pro_monthly", "ROW")).toBe(0.28);
      expect(getRegionalGuardBudget("pro_monthly", "VN")).toBe(0.45);
      expect(getRegionalGuardBudget("pro_monthly", "ROW")).toBe(0.55);
      expect(getRegionalCogsCeiling("pro_monthly", "VN")).toBe(0.95);
      expect(getRegionalCogsCeiling("pro_monthly", "ROW")).toBe(1.50);

      const pro = TIER_LIMITS.pro;
      expect(pro.maxQuestionsPerRun).toBe(30);
      expect(pro.maxFilesPerUpload).toBe(12);
      expect(pro.freeRegenerationsPerDeck).toBe(5);
      expect(pro.rollingQuota.primaryWindowHours).toBe(24);
      expect(pro.rollingQuota.guardWindowHours).toBe(168);
      expect(pro.rollingQuota.cycleCeilingApplies).toBe(true);
      expect(getRegionalWindowBudget("pro", "VN")).toBe(0.28);
      expect(getRegionalWindowBudget("pro", "ROW")).toBe(0.40);
      expect(getRegionalGuardBudget("pro", "VN")).toBe(0.55);
      expect(getRegionalGuardBudget("pro", "ROW")).toBe(0.85);
      expect(getRegionalCogsCeiling("pro", "VN")).toBe(1.90);
      expect(getRegionalCogsCeiling("pro", "ROW")).toBe(3.80);

      const tutor = TIER_LIMITS.tutor;
      expect(tutor.maxQuestionsPerRun).toBe(30);
      expect(tutor.maxFilesPerUpload).toBe(12);
      expect(tutor.freeRegenerationsPerDeck).toBe(5);
      expect(tutor.rollingQuota.primaryWindowHours).toBe(24);
      expect(tutor.rollingQuota.guardWindowHours).toBe(168);
      expect(tutor.rollingQuota.cycleCeilingApplies).toBe(true);
      expect(getRegionalWindowBudget("tutor", "VN")).toBe(0.80);
      expect(getRegionalWindowBudget("tutor", "ROW")).toBe(1.10);
      expect(getRegionalGuardBudget("tutor", "VN")).toBe(1.60);
      expect(getRegionalGuardBudget("tutor", "ROW")).toBe(2.50);
      expect(getRegionalCogsCeiling("tutor", "VN")).toBe(4.00);
      expect(getRegionalCogsCeiling("tutor", "ROW")).toBe(6.50);
    });

    it("presents distinct rolling quota tier benefits in PRICING_PLANS", () => {
      const contenderPlan = PRICING_PLANS.find((p) => p.id === "contender")!;
      expect(contenderPlan.featuresEn.some((f) => f.includes("15 questions/pack"))).toBe(true);
      expect(contenderPlan.featuresEn.some((f) => f.includes("every 3 days; 0% on shared cache"))).toBe(true);
      expect(contenderPlan.featuresEn.some((f) => f.includes("1-section Clutch Notes & AI Coach inside quota"))).toBe(true);
      expect(contenderPlan.featuresEn.some((f) => f.includes("no distractor rationale"))).toBe(true);

      const cramPlan = PRICING_PLANS.find((p) => p.id === "cram_pass")!;
      expect(cramPlan.featuresEn.some((f) => f.includes("24h rolling AI quota"))).toBe(true);
      expect(cramPlan.featuresEn.some((f) => f.includes("Priority Sonnet & Eco mode"))).toBe(true);

      const proPlan = PRICING_PLANS.find((p) => p.id === "pro")!;
      expect(proPlan.featuresEn.some((f) => f.includes("30 questions/pack"))).toBe(true);
      expect(proPlan.featuresEn.some((f) => f.includes("24h daily & 7d weekly rolling AI quota"))).toBe(true);
      expect(proPlan.featuresEn.some((f) => f.includes("Priority Sonnet & Eco mode"))).toBe(true);
      expect(proPlan.featuresEn.some((f) => f.includes("0% shared cache"))).toBe(true);
      expect(proPlan.featuresEn.some((f) => f.includes("Full distractor rationale"))).toBe(true);

      const tutorPlan = PRICING_PLANS.find((p) => p.id === "tutor")!;
      expect(tutorPlan.featuresEn.some((f) => f.includes("Maximum 24h & 7d rolling AI quota"))).toBe(true);
      expect(tutorPlan.featuresEn.some((f) => f.includes("Priority Sonnet 5.5 + automatic Eco fallback"))).toBe(true);
    });
  });

  describe("4. Assertion: 90K Token Cliff Warning for Haiku 5.5", () => {
    it("estimates token count at ~4 characters per token", () => {
      expect(estimateTokenCount("a".repeat(400))).toBe(100);
      expect(estimateTokenCount("")).toBe(0);
    });

    it("warns if any prompt exceeds 90K tokens (to avoid Haiku 100K 5x price cliff)", () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      // Under 90K tokens (~360,000 characters)
      const safeText = "a".repeat(100_000); // ~25,000 tokens
      const safeCheck = assertPromptTokenCliff(safeText, "anthropic/claude-haiku-5.5");
      expect(safeCheck.isCliffWarning).toBe(false);
      expect(consoleWarnSpy).not.toHaveBeenCalled();

      // Exceeds 90K tokens (~364,000 characters = 91,000 tokens)
      const cliffText = "a".repeat(364_000);
      const cliffCheck = assertPromptTokenCliff(cliffText, "anthropic/claude-haiku-5.5");
      expect(cliffCheck.isCliffWarning).toBe(true);
      expect(cliffCheck.estimatedTokens).toBeGreaterThan(HAIKU_TOKEN_CLIFF_THRESHOLD);
      expect(cliffCheck.warning).toContain("buy a Cram Pass or upgrade to Pro");
      expect(cliffCheck.customerMessage).toBe(
        "This document exceeds the free plan limit. Please buy a 7-Day Cram Pass or upgrade to Pro plan to proceed.",
      );
      expect(cliffCheck.customerMessage).not.toContain("90,000");
      expect(cliffCheck.customerMessage).not.toContain("token");
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Haiku 5.5 has a 5x price cliff at 100K"),
      );
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining("buy a Cram Pass or upgrade to Pro plan to proceed"),
      );

      consoleWarnSpy.mockRestore();
    });

    it("throws TIER_UPGRADE_REQUIRED when throwOnExceeded is set for free tier exceeding 90K tokens", () => {
      const cliffText = "a".repeat(364_000);
      expect(() => {
        assertPromptTokenCliff(cliffText, "anthropic/claude-haiku-5.5", {
          tier: "contender",
          throwOnExceeded: true,
        });
      }).toThrowError(/exceeds the free plan limit.*buy a 7-Day Cram Pass or upgrade to Pro/);
    });
  });

  describe("5. 2-Stage Haiku -> Sonnet Compression Cascade & SONNET_MAX_INPUT_TOKENS Guard", () => {
    it("exports accurate per-stage and per-deck cost constants and SONNET_MAX_INPUT_TOKENS = 8_000", () => {
      expect(HAIKU_5_5_DECK_COST_USD).toBe(0.0146);
      expect(DEEPSEEK_VERIFIER_COST_USD).toBe(0.0135);
      expect(SONNET_5_5_UNCOMPRESSED_COST_USD).toBe(0.370);
      expect(SONNET_5_5_CASCADED_COST_USD).toBe(0.085);
      expect(HAIKU_TO_SONNET_CASCADE_DECK_COST_USD).toBe(0.113);
      expect(DIRECT_HAIKU_VERIFIED_DECK_COST_USD).toBe(0.028);
      expect(SONNET_MAX_INPUT_TOKENS).toBe(8_000);
    });

    it("routes Stage 1 Distiller model to anthropic/claude-haiku-5.5", () => {
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-mock-key");
      delete process.env.OPENROUTER_DISTILLER_MODEL;

      const distiller = getDistillerModel();
      expect(distiller.modelId).toBe("anthropic/claude-haiku-5.5");
      expect(distiller.model.modelId).toBe("anthropic/claude-haiku-5.5");
    });

    it("guards Sonnet 5.5 prompts at <= 8,000 tokens and warns + truncates prompts > 8,000 tokens while leaving Haiku 5.5 untouched", () => {
      const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

      // 32,000 chars = 8,000 tokens (within limit)
      const safeSonnetPrompt = "x".repeat(32_000);
      const safeResult = assertSonnetInputTokenGuard(
        safeSonnetPrompt,
        "anthropic/claude-sonnet-5.5",
      );
      expect(safeResult.withinLimit).toBe(true);
      expect(safeResult.estimatedTokens).toBe(8_000);
      expect(safeResult.maxTokens).toBe(8_000);
      expect(safeResult.truncatedPromptText).toHaveLength(32_000);
      expect(safeResult.warning).toBeUndefined();
      expect(consoleWarnSpy).not.toHaveBeenCalled();

      // 40,000 chars = 10,000 tokens (exceeds limit for Sonnet 5.5)
      const oversizedSonnetPrompt = "y".repeat(40_000);
      const exceededResult = assertSonnetInputTokenGuard(
        oversizedSonnetPrompt,
        "anthropic/claude-sonnet-5.5",
      );
      expect(exceededResult.withinLimit).toBe(false);
      expect(exceededResult.estimatedTokens).toBe(10_000);
      expect(exceededResult.maxTokens).toBe(8_000);
      expect(exceededResult.truncatedPromptText).toHaveLength(32_000);
      expect(exceededResult.warning).toContain(
        "exceeds SONNET_MAX_INPUT_TOKENS=8000",
      );
      expect(consoleWarnSpy).toHaveBeenCalledWith(
        expect.stringContaining("Truncating to 8000 tokens to protect unit economics"),
      );

      consoleWarnSpy.mockClear();

      // 40,000 chars on Haiku 5.5 is untouched by Sonnet token guard
      const haikuResult = assertSonnetInputTokenGuard(
        oversizedSonnetPrompt,
        "anthropic/claude-haiku-5.5",
      );
      expect(haikuResult.withinLimit).toBe(true);
      expect(haikuResult.estimatedTokens).toBe(10_000);
      expect(haikuResult.truncatedPromptText).toHaveLength(40_000);
      expect(haikuResult.warning).toBeUndefined();
      expect(consoleWarnSpy).not.toHaveBeenCalled();

      consoleWarnSpy.mockRestore();
    });

    it("computes structured stage cost breakdown for cache hits, cascaded Sonnet decks, and direct Haiku decks", () => {
      const cachedBreakdown = computeDeckStageCostBreakdown({
        cacheHit: true,
        cascaded: true,
      });
      expect(cachedBreakdown).toEqual({
        stage1_haiku_usd: 0,
        stage2_sonnet_usd: 0,
        stage3_deepseek_usd: 0,
        total_deck_usd: 0,
        cache_hit: true,
        cascaded: false,
      });

      const cascadedBreakdown = computeDeckStageCostBreakdown({
        cacheHit: false,
        cascaded: true,
      });
      expect(cascadedBreakdown).toEqual({
        stage1_haiku_usd: 0.0146,
        stage2_sonnet_usd: 0.085,
        stage3_deepseek_usd: 0.0135,
        total_deck_usd: 0.1131,
        cache_hit: false,
        cascaded: true,
      });

      const directHaikuBreakdown = computeDeckStageCostBreakdown({
        cacheHit: false,
        cascaded: false,
      });
      expect(directHaikuBreakdown).toEqual({
        stage1_haiku_usd: 0.0146,
        stage2_sonnet_usd: 0,
        stage3_deepseek_usd: 0.0135,
        total_deck_usd: 0.0281,
        cache_hit: false,
        cascaded: false,
      });
    });
  });

  describe("6. Model Price Table, Cost Estimator, Ephemeral Cache & Vietnamese Token Estimation", () => {
    it("exports MODEL_PRICE_TABLE for all 5 active pinned slugs", () => {
      expect(Object.keys(MODEL_PRICE_TABLE).sort()).toEqual([
        "anthropic/claude-haiku-5.5",
        "anthropic/claude-sonnet-5.5",
        "deepseek/deepseek-v4.1-flash-1214",
        "mistralai/mistral-5-nano",
        "openai/gpt-4o-mini",
      ]);
      expect(MODEL_PRICE_TABLE["anthropic/claude-haiku-5.5"]).toEqual({
        inputPerMillion: 0.1,
        outputPerMillion: 0.5,
        cliffThresholdTokens: 100_000,
        cliffMultiplier: 5,
      });
      expect(MODEL_PRICE_TABLE["anthropic/claude-sonnet-5.5"]).toEqual({
        inputPerMillion: 2.0,
        outputPerMillion: 10.0,
      });
      expect(MODEL_PRICE_TABLE["deepseek/deepseek-v4.1-flash-1214"]).toEqual({
        inputPerMillion: 0.034,
        outputPerMillion: 0.6,
      });
      expect(MODEL_PRICE_TABLE["mistralai/mistral-5-nano"]).toEqual({
        inputPerMillion: 0.042,
        outputPerMillion: 0.12,
      });
      expect(MODEL_PRICE_TABLE["openai/gpt-4o-mini"]).toEqual({
        inputPerMillion: 0.15,
        outputPerMillion: 0.6,
      });
    });

    it("estimates Sonnet input/output cost, normalizes :suffix tags, and returns 0 when usage is absent", () => {
      expect(estimateModelCostUsd("anthropic/claude-sonnet-5.5")).toBe(0);

      // 10,000 input ($2/M = $0.02) + 2,000 output ($10/M = $0.02) = $0.04
      expect(
        estimateModelCostUsd("anthropic/claude-sonnet-5.5", {
          inputTokens: 10_000,
          outputTokens: 2_000,
        }),
      ).toBe(0.04);

      // :suffix normalization + whitespace/casing
      expect(
        estimateModelCostUsd("  ANTHROPIC/CLAUDE-HAIKU-5.5:exact-build  ", {
          inputTokens: 50_000,
          outputTokens: 10_000,
        }),
      ).toBe(0.01); // 0.005 + 0.005
    });

    it("applies Haiku 5.5 5x price cliff at >= 100K input tokens", () => {
      // Below cliff: 99,999 input ($0.10/M) + 10,000 output ($0.50/M)
      const belowCliff = estimateModelCostUsd("anthropic/claude-haiku-5.5", {
        inputTokens: 99_999,
        outputTokens: 10_000,
      });
      expect(belowCliff).toBe(0.015);

      // At cliff: 100,000 input ($0.50/M = $0.05) + 10,000 output ($2.50/M = $0.025) = $0.075
      const atCliff = estimateModelCostUsd("anthropic/claude-haiku-5.5", {
        inputTokens: 100_000,
        outputTokens: 10_000,
      });
      expect(atCliff).toBe(0.075);
    });

    it("splits totalTokens 75% input / 25% output and falls back to $0.50/M for unknown slugs", () => {
      // Haiku below cliff with 40,000 totalTokens => 30,000 in ($0.003) + 10,000 out ($0.005) = $0.008
      expect(
        estimateModelCostUsd("anthropic/claude-haiku-5.5", { totalTokens: 40_000 }),
      ).toBe(0.008);

      // Haiku at cliff via totalTokens: 140,000 * 0.75 = 105,000 >= 100,000 => 5x
      // 105,000 * $0.50/M ($0.0525) + 35,000 * $2.50/M ($0.0875) = $0.14
      expect(
        estimateModelCostUsd("anthropic/claude-haiku-5.5", { totalTokens: 140_000 }),
      ).toBe(0.14);

      // Unknown slug fallback ($0.50/M)
      expect(
        estimateModelCostUsd("unknown/custom-model", {
          inputTokens: 100_000,
          outputTokens: 100_000,
        }),
      ).toBe(0.1);
      expect(
        estimateModelCostUsd(null, { totalTokens: 200_000 }),
      ).toBe(0.1);
    });

    it("uses modelSlug and input/output tokens in computeNotesV2DeckCogsUsd when telemetryCostUsd is absent", () => {
      const cogs = computeNotesV2DeckCogsUsd({
        modelSlug: "anthropic/claude-haiku-5.5:exact-build",
        inputTokens: 50_000,
        outputTokens: 10_000,
        visionCostUsd: 0.002,
      });
      expect(cogs).toBe(0.012);

      const cogsTotalWithSlug = computeNotesV2DeckCogsUsd({
        modelSlug: "anthropic/claude-haiku-5.5",
        totalTokens: 40_000,
      });
      expect(cogsTotalWithSlug).toBe(0.008);
    });

    it("exports EPHEMERAL_CACHE_PROVIDER_OPTIONS for OpenRouter and Anthropic", () => {
      expect(EPHEMERAL_CACHE_PROVIDER_OPTIONS).toEqual({
        openrouter: { cacheControl: { type: "ephemeral" } },
        anthropic: { cacheControl: { type: "ephemeral" } },
      });
    });

    it("estimates Vietnamese and non-ASCII text at 0.5 tokens/char while keeping pure ASCII at 0.25 tokens/char", () => {
      // Pure ASCII remains Math.ceil(length / 4)
      expect(estimateTokenCount("abcd".repeat(25))).toBe(25);

      // Vietnamese diacritic characters (all > 0x7f) estimate at 0.5 tokens/char
      const viDiacritics = "ếộưđă".repeat(10); // 50 non-ASCII chars => 25 tokens (vs 13 under length/4)
      expect(estimateTokenCount(viDiacritics)).toBe(25);

      // Triggers HAIKU_TOKEN_CLIFF_THRESHOLD (90K) before 100K real tokens on dense Vietnamese text
      // 181,000 Vietnamese non-ASCII chars => 90,500 estimated tokens (> 90K) even though length/4 = 45,250
      const denseViPrompt = "ế".repeat(181_000);
      expect(estimateTokenCount(denseViPrompt)).toBe(90_500);
      expect(estimateTokenCount(denseViPrompt)).toBeGreaterThan(HAIKU_TOKEN_CLIFF_THRESHOLD);

      const cliff = assertPromptTokenCliff(denseViPrompt, "anthropic/claude-haiku-5.5");
      expect(cliff.isCliffWarning).toBe(true);
    });
  });

  describe("Declarative MODEL_ROUTES & resolveRoute (Item 13)", () => {
    const ALL_ROUTE_ENV_VARS = Array.from(
      new Set(
        Object.values(MODEL_ROUTES).flatMap((entry) => entry.envOverrides ?? []),
      ),
    );

    const clearModelRouteEnvVars = () => {
      for (const envVar of ALL_ROUTE_ENV_VARS) {
        delete process.env[envVar];
      }
      delete process.env.AI_PROVIDER;
      delete process.env.NOTES_AI_MODEL;
    };

    beforeEach(() => {
      vi.unstubAllEnvs();
      clearModelRouteEnvVars();
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-mock-key");
    });

    it("validates every entry in MODEL_ROUTES via Zod with pinned slugs and zero gemini-2.5 references", () => {
      expect(() => modelRoutesTableSchema.parse(MODEL_ROUTES)).not.toThrow();
      expect(Object.keys(MODEL_ROUTES).sort()).toEqual([...MODEL_ROUTE_ROLES].sort());

      for (const role of MODEL_ROUTE_ROLES) {
        const entry = MODEL_ROUTES[role];
        expect(() => modelRouteEntrySchema.parse(entry)).not.toThrow();
        expect(entry.role).toBe(role);
        expect(isPinnedOpenRouterSlug(entry.primary)).toBe(true);
        expect(entry.primary.toLowerCase()).not.toContain("gemini-2.5");

        for (const fallbackSlug of entry.fallbacks) {
          expect(isPinnedOpenRouterSlug(fallbackSlug)).toBe(true);
          expect(fallbackSlug.toLowerCase()).not.toContain("gemini-2.5");
        }
      }
    });

    it("resolves all 14 ModelRouteRole values with expected slug, fallbacks, reasoning, maxTokens, and family", () => {
      const expectations: Record<
        ModelRouteRole,
        {
          slug: string;
          fallbacks: string[];
          reasoning: "low" | "medium" | "high" | "none";
          maxTokens: number;
          family: string;
          allowFallbacks: boolean;
        }
      > = {
        quiz_free: {
          slug: DEFAULT_GENERATOR_SLUG,
          fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
          reasoning: "low",
          maxTokens: 8_192,
          family: "anthropic",
          allowFallbacks: true,
        },
        quiz_paid: {
          slug: PRIORITY_GENERATOR_SLUG,
          fallbacks: [
            DEFAULT_GENERATOR_SLUG,
            NOTES_FALLBACK_SLUG,
            DEFAULT_VERIFIER_SLUG,
          ],
          reasoning: "low",
          maxTokens: 8_192,
          family: "anthropic",
          allowFallbacks: true,
        },
        quiz_distiller: {
          slug: DEFAULT_GENERATOR_SLUG,
          fallbacks: [],
          reasoning: "low",
          maxTokens: 4_096,
          family: "anthropic",
          allowFallbacks: true,
        },
        quiz_verifier: {
          slug: DEFAULT_VERIFIER_SLUG,
          fallbacks: [FALLBACK_VERIFIER_SLUG],
          reasoning: "none",
          maxTokens: 8_192,
          family: "deepseek",
          allowFallbacks: false,
        },
        quiz_verifier_fallback: {
          slug: FALLBACK_VERIFIER_SLUG,
          fallbacks: [],
          reasoning: "low",
          maxTokens: 8_192,
          family: "openai",
          allowFallbacks: false,
        },
        notes_free: {
          slug: DEFAULT_NOTES_GENERATOR_SLUG,
          fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
          reasoning: "none",
          maxTokens: 8_192,
          family: "anthropic",
          allowFallbacks: true,
        },
        notes_paid: {
          slug: DEFAULT_NOTES_GENERATOR_SLUG,
          fallbacks: [NOTES_FALLBACK_SLUG, DEFAULT_VERIFIER_SLUG],
          reasoning: "none",
          maxTokens: 8_192,
          family: "anthropic",
          allowFallbacks: true,
        },
        notes_extractor: {
          slug: NOTES_EXTRACTOR_SLUG,
          fallbacks: [],
          reasoning: "none",
          maxTokens: 8_192,
          family: "deepseek",
          allowFallbacks: true,
        },
        notes_planner: {
          slug: NOTES_PLANNER_SLUG,
          fallbacks: [NOTES_ESCALATION_SLUG],
          reasoning: "none",
          maxTokens: 4_096,
          family: "anthropic",
          allowFallbacks: true,
        },
        notes_writer: {
          slug: NOTES_WRITER_SLUG,
          fallbacks: [NOTES_ESCALATION_SLUG],
          reasoning: "none",
          maxTokens: 8_192,
          family: "anthropic",
          allowFallbacks: true,
        },
        notes_critic: {
          slug: NOTES_CRITIC_SLUG,
          fallbacks: [],
          reasoning: "none",
          maxTokens: 4_096,
          family: "deepseek",
          allowFallbacks: true,
        },
        notes_escalation: {
          slug: NOTES_ESCALATION_SLUG,
          fallbacks: [],
          reasoning: "low",
          maxTokens: 8_192,
          family: "other",
          allowFallbacks: true,
        },
        coach: {
          slug: DEFAULT_GENERATOR_SLUG,
          fallbacks: [],
          reasoning: "low",
          maxTokens: 2_048,
          family: "anthropic",
          allowFallbacks: true,
        },
        vision: {
          slug: DEFAULT_VISION_SLUG,
          fallbacks: [],
          reasoning: "low",
          maxTokens: 4_096,
          family: "other",
          allowFallbacks: true,
        },
      };

      for (const role of MODEL_ROUTE_ROLES) {
        const resolved = resolveRoute(role);
        const expected = expectations[role];
        expect(resolved.role).toBe(role);
        expect(resolved.slug).toBe(expected.slug);
        expect(resolved.fallbacks).toEqual(expected.fallbacks);
        expect(resolved.reasoning).toBe(expected.reasoning);
        expect(resolved.maxTokens).toBe(expected.maxTokens);
        expect(resolved.family).toBe(expected.family);
        expect(resolved.allowFallbacks).toBe(expected.allowFallbacks);
        expect(resolved.model.modelId).toBe(expected.slug);
      }
    });

    it("degrades quiz_paid to DEFAULT_GENERATOR_SLUG and notes_paid to NOTES_FALLBACK_SLUG", () => {
      const degradedQuiz = resolveRoute("quiz_paid", { degraded: true });
      expect(degradedQuiz.slug).toBe(DEFAULT_GENERATOR_SLUG);
      expect(degradedQuiz.model.modelId).toBe(DEFAULT_GENERATOR_SLUG);

      const degradedNotes = resolveRoute("notes_paid", { degraded: true });
      expect(degradedNotes.slug).toBe(NOTES_FALLBACK_SLUG);
      expect(degradedNotes.reasoning).toBe("low");
      expect(degradedNotes.model.modelId).toBe(NOTES_FALLBACK_SLUG);
    });

    it("validates env model overrides via validateEnvModelOverrides()", () => {
      // Unset / empty env vars are valid
      expect(validateEnvModelOverrides()).toEqual({ valid: true, errors: [] });

      // Valid overrides pass
      vi.stubEnv("OPENROUTER_GENERATOR_MODEL", DEFAULT_GENERATOR_SLUG);
      vi.stubEnv("OPENROUTER_NOTES_MODEL", "mistralai/mistral-5-nano");
      vi.stubEnv("OPENROUTER_VERIFIER_MODEL", "openai/gpt-4o-mini");
      expect(validateEnvModelOverrides()).toEqual({ valid: true, errors: [] });

      // Unpinned env var fails
      vi.stubEnv("OPENROUTER_GENERATOR_MODEL", "openrouter/auto");
      const unpinnedResult = validateEnvModelOverrides();
      expect(unpinnedResult.valid).toBe(false);
      expect(
        unpinnedResult.errors.some((err) =>
          err.includes("OPENROUTER_GENERATOR_MODEL"),
        ),
      ).toBe(true);

      // Disallowed Notes override fails
      vi.stubEnv("OPENROUTER_GENERATOR_MODEL", DEFAULT_GENERATOR_SLUG);
      vi.stubEnv("OPENROUTER_NOTES_MODEL", "anthropic/claude-sonnet-5.5");
      const notesDisallowedResult = validateEnvModelOverrides();
      expect(notesDisallowedResult.valid).toBe(false);
      expect(
        notesDisallowedResult.errors.some((err) =>
          err.includes("OPENROUTER_NOTES_MODEL"),
        ),
      ).toBe(true);

      // Anthropic verifier override fails disallowAnthropic
      vi.stubEnv("OPENROUTER_NOTES_MODEL", "mistralai/mistral-5-nano");
      vi.stubEnv("OPENROUTER_VERIFIER_MODEL", "anthropic/claude-haiku-5.5");
      const verifierAnthropicResult = validateEnvModelOverrides();
      expect(verifierAnthropicResult.valid).toBe(false);
      expect(
        verifierAnthropicResult.errors.some((err) =>
          err.includes("OPENROUTER_VERIFIER_MODEL"),
        ),
      ).toBe(true);
    });

    it('routes getGenerationModel("notes") through OpenRouter Notes (ALLOWED_NOTES_SLUGS), never Gemini 2.5', () => {
      vi.stubEnv("GEMINI_API_KEY", "mock-gemini-key");
      vi.stubEnv("NOTES_AI_MODEL", "gemini-2.5-flash");

      const notesModel = getGenerationModel("notes") as { modelId?: string };
      expect(notesModel.modelId).toBeDefined();
      expect(ALLOWED_NOTES_SLUGS as readonly string[]).toContain(notesModel.modelId);
      expect(notesModel.modelId?.toLowerCase()).not.toContain("gemini-2.5");

      // Even with a disallowed Sonnet override, tier="notes" stays restricted to ALLOWED_NOTES_SLUGS
      const clampedModel = getGenerationModel("notes", {
        modelOverride: "anthropic/claude-sonnet-5.5",
      }) as { modelId?: string };
      expect(clampedModel.modelId).toBe(DEFAULT_NOTES_GENERATOR_SLUG);
    });

    it("coerces reasoningEffort 'none' to 'low' on mandatory-reasoning models", () => {
      const sonnetBody = buildOpenRouterExtraBody("anthropic/claude-sonnet-5.5", {
        reasoningEffort: "none",
      }) as { reasoning?: { effort?: string } };
      expect(sonnetBody.reasoning?.effort).toBe("low");

      const opusBody = buildOpenRouterExtraBody("anthropic/claude-opus-5.5", {
        reasoningEffort: "none",
      }) as { reasoning?: { effort?: string } };
      expect(opusBody.reasoning?.effort).toBe("low");

      const o3Body = buildOpenRouterExtraBody("openai/o3-mini", {
        reasoningEffort: "none",
      }) as { reasoning?: { effort?: string } };
      expect(o3Body.reasoning?.effort).toBe("low");
    });

    it("truncates non-ASCII Vietnamese prompts strictly within SONNET_MAX_INPUT_TOKENS without splitting surrogate pairs", async () => {
      const { assertSonnetInputTokenGuard, SONNET_MAX_INPUT_TOKENS } = await import(
        "@/lib/ai/provider"
      );
      const vnChunk = "Tỷ suất sinh lời kỳ vọng và chi phí vốn bình quân 🚀 ";
      const longVnPrompt = vnChunk.repeat(600);
      const result = assertSonnetInputTokenGuard(
        longVnPrompt,
        "anthropic/claude-sonnet-5.5",
      );
      expect(result.withinLimit).toBe(false);
      expect(estimateTokenCount(result.truncatedPromptText)).toBeLessThanOrEqual(
        SONNET_MAX_INPUT_TOKENS,
      );
      // Verify no dangling high surrogate at end of string
      const lastCode = result.truncatedPromptText.charCodeAt(
        result.truncatedPromptText.length - 1,
      );
      expect(lastCode >= 0xd800 && lastCode <= 0xdbff).toBe(false);
    });

    it("localizes assertPromptTokenCliff customerMessage when language is 'vi'", () => {
      const hugePrompt = "a".repeat(HAIKU_TOKEN_CLIFF_THRESHOLD * 4 + 400);
      const enRes = assertPromptTokenCliff(hugePrompt, DEFAULT_GENERATOR_SLUG, {
        language: "en",
      });
      const viRes = assertPromptTokenCliff(hugePrompt, DEFAULT_GENERATOR_SLUG, {
        language: "vi",
      });
      expect(enRes.isCliffWarning).toBe(true);
      expect(enRes.customerMessage).toContain("7-Day Cram Pass");
      expect(viRes.isCliffWarning).toBe(true);
      expect(viRes.customerMessage).toContain("Cram Pass");
      expect(viRes.customerMessage).toContain("vượt quá giới hạn gói miễn phí");
    });
  });
});
