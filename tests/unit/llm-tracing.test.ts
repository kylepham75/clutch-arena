import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import * as Sentry from "@sentry/nextjs";
import type { LanguageModel } from "ai";

const { openRouterModelOverride, aiMockHooks } = vi.hoisted(() => ({
  openRouterModelOverride: {
    current: null as ((slug: string) => LanguageModel | null) | null,
  },
  aiMockHooks: {
    generateObject: null as ((...args: any[]) => any) | null,
    generateText: null as ((...args: any[]) => any) | null,
  },
}));

vi.mock("ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("ai")>();
  return {
    ...actual,
    generateObject: vi.fn((...args: Parameters<typeof actual.generateObject>) =>
      aiMockHooks.generateObject
        ? aiMockHooks.generateObject(...args)
        : actual.generateObject(...args),
    ),
    generateText: vi.fn((...args: Parameters<typeof actual.generateText>) =>
      aiMockHooks.generateText
        ? aiMockHooks.generateText(...args)
        : actual.generateText(...args),
    ),
  };
});

vi.mock("@/lib/ai/provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/provider")>();
  return {
    ...actual,
    getOpenRouterModel: vi.fn(
      (
        slug: string,
        ...rest: [Parameters<typeof actual.getOpenRouterModel>[1]?]
      ) => {
        const override = openRouterModelOverride.current?.(slug);
        if (override) {
          return override;
        }
        return actual.getOpenRouterModel(slug, ...rest);
      },
    ),
  };
});

import {
  MAX_LLM_SPAN_BUFFER,
  buildAiTelemetry,
  clearRecentLlmSpans,
  getRecentLlmSpans,
  recordLlmSpan,
  traceLlmCall,
  type LlmCallSpanRecord,
} from "@/lib/ai/tracing";
import { generateQuestions } from "@/lib/ai/generate-questions";
import { verifyQuestionsBlindly } from "@/lib/ai/verify-questions";
import { writeSectionDraftsParallel } from "@/lib/ai/note-compiler";
import { resetCircuitBreakerForTests } from "@/lib/ai/resilience";
import { createCoachHandler } from "@/lib/coach/handler";
import { ingestionOptionsSchema, type ParsedDocument } from "@/lib/schemas/ingestion";
import type { AcceptedFormula, DocumentBlueprint, SourceAtom, SymbolBinding } from "@/lib/schemas/notes";
import { mockMicroeconomics } from "@/data/mock-microeconomics";
import { studyText } from "../helpers/documents";

vi.mock("@sentry/nextjs", () => ({
  startSpan: vi.fn(),
  captureException: vi.fn(),
}));

const startSpanMock = vi.mocked(Sentry.startSpan);

describe("lib/ai/tracing", () => {
  beforeEach(() => {
    startSpanMock.mockReset();
  });

  afterEach(() => {
    clearRecentLlmSpans();
  });

  describe("buildAiTelemetry", () => {
    it("returns experimental_telemetry config with inputs/outputs disabled", () => {
      const telemetry = buildAiTelemetry({
        role: "quiz_generator",
        slug: "google/gemini-2.5-flash",
      });

      expect(telemetry).toEqual({
        isEnabled: true,
        functionId: "ai.quiz_generator",
        recordInputs: false,
        recordOutputs: false,
        metadata: {
          role: "quiz_generator",
          slug: "google/gemini-2.5-flash",
          attempt: 1,
        },
      });
    });

    it("includes optional attempt, failoverReason, and tier metadata when provided", () => {
      const telemetry = buildAiTelemetry({
        role: "notes_writer",
        slug: "openai/gpt-5-nano",
        attempt: 2,
        failoverReason: "rate_limit",
        tier: "paid",
      });

      expect(telemetry).toEqual({
        isEnabled: true,
        functionId: "ai.notes_writer",
        recordInputs: false,
        recordOutputs: false,
        metadata: {
          role: "notes_writer",
          slug: "openai/gpt-5-nano",
          attempt: 2,
          failoverReason: "rate_limit",
          tier: "paid",
        },
      });
    });
  });

  describe("traceLlmCall", () => {
    it("records span attributes and ring buffer entry on success", async () => {
      const setAttribute = vi.fn();
      startSpanMock.mockImplementation(((_opts: unknown, cb: (span: unknown) => unknown) =>
        cb({ setAttribute })) as never);

      const result = await traceLlmCall(
        {
          role: "quiz_verifier",
          slug: "anthropic/claude-haiku-4.5",
          attempt: 2,
          failoverReason: "timeout",
        },
        async () => ({ ok: true, tokens: { in: 120, out: 45 }, cost: 0.0012 }),
        (res) => ({
          servedModel: "anthropic/claude-haiku-4.5-20251001",
          inputTokens: res.tokens.in,
          outputTokens: res.tokens.out,
          totalTokens: res.tokens.in + res.tokens.out,
          costUsd: res.cost,
        }),
      );

      expect(result).toEqual({ ok: true, tokens: { in: 120, out: 45 }, cost: 0.0012 });
      expect(startSpanMock).toHaveBeenCalledTimes(1);
      expect(startSpanMock.mock.calls[0]?.[0]).toMatchObject({
        name: "ai.quiz_verifier",
        op: "gen_ai.request",
        attributes: {
          "ai.role": "quiz_verifier",
          "ai.slug": "anthropic/claude-haiku-4.5",
          "ai.attempt": 2,
          "ai.failover_reason": "timeout",
        },
      });

      expect(setAttribute).toHaveBeenCalledWith("ai.served_model", "anthropic/claude-haiku-4.5-20251001");
      expect(setAttribute).toHaveBeenCalledWith("ai.tokens.input", 120);
      expect(setAttribute).toHaveBeenCalledWith("ai.tokens.output", 45);
      expect(setAttribute).toHaveBeenCalledWith("ai.tokens.total", 165);
      expect(setAttribute).toHaveBeenCalledWith("ai.cost_usd", 0.0012);
      expect(setAttribute).toHaveBeenCalledWith("ai.latency_ms", expect.any(Number));
      expect(setAttribute).toHaveBeenCalledWith("ai.ok", true);

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        role: "quiz_verifier",
        slug: "anthropic/claude-haiku-4.5",
        servedModel: "anthropic/claude-haiku-4.5-20251001",
        inputTokens: 120,
        outputTokens: 45,
        totalTokens: 165,
        costUsd: 0.0012,
        attempt: 2,
        failoverReason: "timeout",
        ok: true,
      });
      expect(typeof spans[0]?.timestamp).toBe("string");
    });

    it("rethrows original error, records ok: false with safe errorCode, and never leaks err.message", async () => {
      const setAttribute = vi.fn();
      startSpanMock.mockImplementation(((_opts: unknown, cb: (span: unknown) => unknown) =>
        cb({ setAttribute })) as never);

      const secretErr = Object.assign(
        new Error("Upstream secret prompt leak sk-secret-12345"),
        { code: "RATE_LIMIT_EXCEEDED" },
      );

      await expect(
        traceLlmCall(
          {
            role: "coach",
            slug: "google/gemini-2.5-flash",
          },
          async () => {
            throw secretErr;
          },
        ),
      ).rejects.toBe(secretErr);

      expect(setAttribute).toHaveBeenCalledWith("ai.ok", false);
      expect(setAttribute).toHaveBeenCalledWith("ai.error_code", "RATE_LIMIT_EXCEEDED");
      expect(setAttribute).toHaveBeenCalledWith("ai.latency_ms", expect.any(Number));

      for (const [, val] of setAttribute.mock.calls) {
        expect(String(val)).not.toContain("sk-secret-12345");
        expect(String(val)).not.toContain("Upstream secret prompt leak");
      }

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        role: "coach",
        slug: "google/gemini-2.5-flash",
        servedModel: null,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        costUsd: 0,
        attempt: 1,
        ok: false,
        errorCode: "RATE_LIMIT_EXCEEDED",
      });
      expect(JSON.stringify(spans[0])).not.toContain("sk-secret-12345");
    });

    it("falls back to error name or UNKNOWN_ERROR when err.code is absent", async () => {
      startSpanMock.mockImplementation(((_opts: unknown, cb: (span: unknown) => unknown) =>
        cb({ setAttribute: vi.fn() })) as never);

      await expect(
        traceLlmCall({ role: "vision_ocr", slug: "google/gemini-2.5-flash" }, async () => {
          throw new TypeError("sensitive details");
        }),
      ).rejects.toThrow(TypeError);

      await expect(
        traceLlmCall({ role: "vision_ocr", slug: "google/gemini-2.5-flash" }, async () => {
          throw "plain string error";
        }),
      ).rejects.toBe("plain string error");

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(2);
      expect(spans[0]?.errorCode).toBe("TypeError");
      expect(spans[1]?.errorCode).toBe("UNKNOWN_ERROR");
    });
  });

  describe("span ring buffer", () => {
    it("respects MAX_LLM_SPAN_BUFFER = 200 with FIFO eviction and clears cleanly", () => {
      expect(MAX_LLM_SPAN_BUFFER).toBe(200);

      for (let i = 0; i < 205; i += 1) {
        const entry: LlmCallSpanRecord = {
          role: "notes_extractor",
          slug: `model-${i}`,
          servedModel: null,
          inputTokens: i,
          outputTokens: 1,
          totalTokens: i + 1,
          costUsd: 0,
          latencyMs: 10,
          attempt: 1,
          ok: true,
          timestamp: new Date(i * 1000).toISOString(),
        };
        recordLlmSpan(entry);
      }

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(200);
      expect(spans[0]?.slug).toBe("model-5");
      expect(spans[199]?.slug).toBe("model-204");

      clearRecentLlmSpans();
      expect(getRecentLlmSpans()).toEqual([]);
    });
  });

  describe("pipeline integration spans", () => {
    type TestModel = Exclude<LanguageModel, string>;

    const makeMockLanguageModel = (
      modelId: string,
      doGenerateImpl: TestModel["doGenerate"],
    ): TestModel => ({
      specificationVersion: "v2",
      provider: "openrouter",
      modelId,
      supportedUrls: {},
      doGenerate: vi.fn(doGenerateImpl),
      doStream: async () => {
        throw new Error("Streaming not used");
      },
    });

    beforeEach(() => {
      resetCircuitBreakerForTests();
      clearRecentLlmSpans();
      openRouterModelOverride.current = null;
      startSpanMock.mockImplementation(((_opts: unknown, cb: (span: unknown) => unknown) =>
        cb({ setAttribute: vi.fn() })) as never);
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      openRouterModelOverride.current = null;
      clearRecentLlmSpans();
      resetCircuitBreakerForTests();
    });

    it("records quiz_generator spans across failover (attempt 1 ok:false -> attempt 2 ok:true with failoverReason)", async () => {
      vi.stubEnv("OPENROUTER_API_KEY", "test-openrouter-key");

      const doc: ParsedDocument = {
        fileName: "notes.txt",
        format: "txt",
        sources: [{ id: "lines-1-1", label: "Lines 1–1", text: studyText }],
        characterCount: studyText.length,
        pageCount: null,
        warnings: [],
      };
      const options = ingestionOptionsSchema.parse({ questionCount: 1 });
      const rawOutput = {
        title: "Price elasticity",
        sourceKind: "lecture",
        questions: [structuredClone(mockMicroeconomics.questions[0])],
        annotations: [
          {
            questionId: "elasticity",
            sourceId: "lines-1-1",
            excerpt:
              "Demand is elastic when the absolute price elasticity exceeds one.",
            topic: "Elasticity",
            chapter: "Chapter 4",
            rule: "Absolute elasticity > 1 means elastic demand.",
          },
        ],
        warnings: [],
      };

      const primaryErr = Object.assign(
        new Error("Upstream secret prompt sk-secret-failover-test"),
        { name: "UpstreamError", code: "BAD_REQUEST" },
      );

      const primaryModel = makeMockLanguageModel(
        "anthropic/claude-haiku-5.5",
        async () => {
          throw primaryErr;
        },
      );
      const fallbackModel = makeMockLanguageModel(
        "mistralai/mistral-5-nano",
        async () => ({
          content: [{ type: "text", text: JSON.stringify(rawOutput) }],
          finishReason: "stop",
          usage: { inputTokens: 120, outputTokens: 240, totalTokens: 360 },
          warnings: [],
        }),
      );

      openRouterModelOverride.current = (slug) =>
        slug === "mistralai/mistral-5-nano" ? fallbackModel : null;

      const result = await generateQuestions(
        doc,
        options,
        new AbortController().signal,
        primaryModel,
        false,
      );

      expect(result.pack.questions).toHaveLength(1);

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(2);
      expect(spans[0]).toMatchObject({
        role: "quiz_generator",
        slug: "anthropic/claude-haiku-5.5",
        attempt: 1,
        ok: false,
        errorCode: "BAD_REQUEST",
      });
      expect(spans[1]).toMatchObject({
        role: "quiz_generator",
        slug: "mistralai/mistral-5-nano",
        attempt: 2,
        failoverReason: "BAD_REQUEST",
        ok: true,
        inputTokens: 120,
        outputTokens: 240,
        totalTokens: 360,
      });
      expect(spans[1]?.costUsd).toBeGreaterThan(0);
      expect(JSON.stringify(spans)).not.toContain("sk-secret-failover-test");
    });

    it("records quiz_verifier span for verifyQuestionsBlindly", async () => {
      const verifierModel = makeMockLanguageModel(
        "deepseek/deepseek-v4.1-flash-1214",
        async () => ({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                verdicts: [
                  {
                    id: "q-1",
                    selectedIndex: 1,
                    isAmbiguous: false,
                    confidence: "high",
                    reason: "Verified from source.",
                    isGrounded: true,
                    duplicateOfId: null,
                  },
                ],
              }),
            },
          ],
          finishReason: "stop",
          usage: { inputTokens: 80, outputTokens: 40, totalTokens: 120 },
          warnings: [],
        }),
      );

      const verifyRes = await verifyQuestionsBlindly(
        [
          {
            id: "q-1",
            question: "What is the primary goal of corporate finance?",
            options: [
              "Maximize accounting profit",
              "Maximize shareholder wealth",
              "Minimize revenue",
              "Eliminate debt",
            ],
            correctIndex: 1,
            sourceText: "The primary goal is to maximize shareholder wealth.",
          },
        ],
        {
          generatorSlug: "anthropic/claude-haiku-5.5",
          verifierSlug: "deepseek/deepseek-v4.1-flash-1214",
          verifierModel,
          allowFallbacks: false,
        },
      );

      expect(verifyRes.verifiedIds).toEqual(["q-1"]);

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        role: "quiz_verifier",
        slug: "deepseek/deepseek-v4.1-flash-1214",
        servedModel: "deepseek/deepseek-v4.1-flash-1214",
        attempt: 1,
        ok: true,
        inputTokens: 80,
        outputTokens: 40,
        totalTokens: 120,
      });
      expect(spans[0]?.costUsd).toBeGreaterThan(0);
    });

    it("records notes_writer span for writeSectionDraftsParallel", async () => {
      const writerModel = makeMockLanguageModel(
        "anthropic/claude-haiku-5.5",
        async () => ({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                id: "sec-a-1",
                letter: "A",
                titleVi: "A. GIÁ TRỊ HIỆN TẠI",
                titleEn: "Present Value",
                sourceSlides: [1],
                blocks: [
                  {
                    id: "sec-a-1-b1",
                    kind: "intuition",
                    heading: "Nguyên lý cơ bản",
                    text: "Giá trị tài sản bằng hiện giá dòng tiền kỳ vọng.",
                    slideCitations: [1],
                    supportAtomIds: ["S1:A1"],
                    supportMode: "faithful_paraphrase",
                    formulaRefs: ["F1"],
                    symbolBindingIds: ["SYM_1"],
                  },
                ],
              }),
            },
          ],
          finishReason: "stop",
          usage: { inputTokens: 150, outputTokens: 90, totalTokens: 240 },
          warnings: [],
        }),
      );

      const blueprint: DocumentBlueprint = {
        title: "STOCK VALUATION",
        subject: "Corporate Finance",
        primaryLanguage: "bilingual",
        executiveSummary: "Tóm tắt định giá cổ phiếu.",
        sections: [
          {
            id: "sec-a-1",
            letter: "A",
            titleVi: "A. GIÁ TRỊ HIỆN TẠI",
            titleEn: "Present Value",
            sourceSlides: [1],
            requiredFormulaIds: ["F1"],
            requiredAtomIds: ["S1:A1"],
            symbolScopeId: "sec-a",
            targetBlockBudget: 4,
          },
        ],
        glossary: [],
      };

      const acceptedFormulas: AcceptedFormula[] = [
        {
          id: "F1",
          slide: 1,
          kind: "formula",
          displayLatex: "P_0 = \\frac{D_1}{1 + R}",
          raw: "P_0 = D_1 / (1 + R)",
          origin: "text",
          evidenceIds: [],
          symbolBindingIds: ["SYM_1"],
          conditionAtomIds: [],
          sourceVariantIds: [],
          revision: 1,
        },
      ];

      const atoms: SourceAtom[] = [
        {
          id: "S1:A1",
          slide: 1,
          kind: "concept",
          topic: "Present Value",
          content: "Giá trị tài sản bằng hiện giá dòng tiền kỳ vọng.",
          evidence: "Value equals PV of expected cash flows.",
        },
      ];

      const symbolBindings: SymbolBinding[] = [
        {
          id: "SYM_1",
          symbolLatex: "P_0",
          meaning: "Giá cổ phiếu hôm nay",
          scopeId: "sec-a",
          slide: 1,
          evidenceIds: [],
        },
      ];

      const drafts = await writeSectionDraftsParallel({
        fileName: "Valuation.pptx",
        blueprint,
        slides: [{ slide: 1, label: "Slide 1", text: "P_0 = D_1 / (1 + R)" }],
        acceptedFormulas,
        atoms,
        symbolBindings,
        model: writerModel,
      });

      expect(drafts).toHaveLength(1);
      expect(drafts[0]?.blocks).toHaveLength(1);

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        role: "notes_writer",
        slug: "anthropic/claude-haiku-5.5",
        servedModel: "anthropic/claude-haiku-5.5",
        attempt: 1,
        ok: true,
        inputTokens: 150,
        outputTokens: 90,
        totalTokens: 240,
      });
    });

    it("records coach span on stream completion without duplicating", async () => {
      const mockCoachModel: any = {
        specificationVersion: "v2",
        provider: "openrouter",
        modelId: "anthropic/claude-haiku-5.5",
        supportedUrls: {},
        doStream: vi.fn(async () => ({
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: "text-start", id: "delta-1" });
              controller.enqueue({
                type: "text-delta",
                id: "delta-1",
                delta: "Elasticity measures demand sensitivity [[lines-1-10]].",
              });
              controller.enqueue({ type: "text-end", id: "delta-1" });
              controller.enqueue({
                type: "finish",
                finishReason: "stop",
                usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
              });
              controller.close();
            },
          }),
        })),
      };

      const handler = createCoachHandler({
        getModel: () => mockCoachModel,
        verifyAuth: vi.fn(async () => ({
          authenticated: true as const,
          user: { id: "user-coach-1", email: "coach@example.com" } as any,
          tier: "pro" as const,
          tierExpiresAt: null,
        })),
        rateLimiter: vi.fn(async () => ({
          allowed: true,
          limit: 10,
          remaining: 10,
          reset: 0,
          retryAfter: 0,
        })),
      });

      const req = new Request("http://localhost:3000/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            {
              id: "1",
              role: "user",
              parts: [{ type: "text", text: "Explain price elasticity" }],
            },
          ],
          document: {
            fileName: "economics.txt",
            sources: [
              {
                id: "lines-1-10",
                label: "Lines 1–10",
                text: studyText.slice(0, 500),
              },
            ],
          },
        }),
      });

      const res = await handler(req);
      expect(res.status).toBe(200);
      await res.text();

      const spans = getRecentLlmSpans();
      expect(spans).toHaveLength(1);
      expect(spans[0]).toMatchObject({
        role: "coach",
        slug: "anthropic/claude-haiku-5.5",
        servedModel: "anthropic/claude-haiku-5.5",
        attempt: 1,
        ok: true,
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 150,
      });
      expect(spans[0]?.costUsd).toBeGreaterThan(0);
      expect(spans[0]?.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe("notes_extractor, notes_critic, notes_repair & vision_ocr spans", () => {
    beforeEach(() => {
      startSpanMock.mockImplementation(async (_options, fn) =>
        fn({ setAttribute: vi.fn() } as any),
      );
    });

    it("records notes_extractor span with privacy telemetry and cost fallback", async () => {
      clearRecentLlmSpans();
      const goSpy = vi.fn().mockResolvedValueOnce({
        object: { formulas: [], claims: [] },
        usage: { inputTokens: 200, outputTokens: 100, totalTokens: 300 },
      });
      aiMockHooks.generateObject = goSpy;
      try {
        const { extractChunkedSlideInventory } = await import(
          "@/lib/notes/formula-inventory"
        );
        const onUsage = vi.fn();
        await extractChunkedSlideInventory({
          sources: [{ id: "slide-1", label: "Slide 1", text: "P_0 = D_1 / (R - g)" }],
          model: { modelId: "deepseek/deepseek-v4.1-flash-1214" } as any,
          onUsage,
        });

        const spans = getRecentLlmSpans();
        expect(spans).toHaveLength(1);
        expect(spans[0]).toMatchObject({
          role: "notes_extractor",
          slug: "deepseek/deepseek-v4.1-flash-1214",
          ok: true,
          inputTokens: 200,
          outputTokens: 100,
          totalTokens: 300,
        });
        expect(spans[0]?.costUsd).toBeGreaterThan(0);
        expect(onUsage).toHaveBeenCalledTimes(1);
        const callArg = goSpy.mock.calls[0]?.[0] as {
          maxRetries?: number;
          experimental_telemetry?: { recordInputs: boolean; recordOutputs: boolean };
        };
        expect(callArg.maxRetries).toBe(0);
        expect(callArg.experimental_telemetry?.recordInputs).toBe(false);
        expect(callArg.experimental_telemetry?.recordOutputs).toBe(false);
      } finally {
        aiMockHooks.generateObject = null;
      }
    });

    it("records notes_critic span in verifyNoteClaimsWithLlm", async () => {
      clearRecentLlmSpans();
      aiMockHooks.generateObject = vi.fn().mockResolvedValueOnce({
        object: { verdicts: [] },
        usage: { inputTokens: 150, outputTokens: 50, totalTokens: 200 },
      });
      try {
        const { verifyNoteClaimsWithLlm } = await import(
          "@/lib/notes/verifier-llm"
        );
        const onUsage = vi.fn();
        await verifyNoteClaimsWithLlm({
          sections: [
            {
              id: "sec-a",
              letter: "A",
              titleVi: "A. TEST",
              titleEn: "A. TEST",
              overview: "",
              bulletPoints: ["Discount rate must exceed growth rate."],
              formulas: [],
              subSections: [],
              sourceSlides: [1],
            },
          ],
          sources: [{ id: "slide-1", label: "Slide 1", text: "g < R" }],
          model: { modelId: "deepseek/deepseek-v4.1-flash-1214" } as any,
          onUsage,
        });

        const spans = getRecentLlmSpans();
        expect(spans).toHaveLength(1);
        expect(spans[0]).toMatchObject({
          role: "notes_critic",
          slug: "deepseek/deepseek-v4.1-flash-1214",
          ok: true,
        });
        expect(spans[0]?.costUsd).toBeGreaterThan(0);
        expect(onUsage).toHaveBeenCalledTimes(1);
      } finally {
        aiMockHooks.generateObject = null;
      }
    });

    it("records notes_repair span in runVerificationGate targeted repair", async () => {
      clearRecentLlmSpans();
      aiMockHooks.generateObject = vi.fn().mockResolvedValueOnce({
        object: {
          title: "TEST",
          subject: "Finance",
          estimatedDistilledPages: 1,
          noiseReductionRate: 80,
          executiveSummary: "Summary",
          sections: [
            {
              letter: "A",
              titleVi: "A. TEST",
              overview: "",
              bullets: [
                { text: "P_0 = D_1 / (R - g)", slide: 1, evidence: "P_0 = D_1 / (R - g)" },
              ],
              formulas: [],
              subSections: [],
              takeaways: [],
              sourceSlides: [1],
            },
          ],
          omitted: [],
        },
        usage: { inputTokens: 300, outputTokens: 120, totalTokens: 420 },
      });
      try {
        const { runVerificationGate } = await import(
          "@/lib/notes/verification-gate"
        );
        const onUsage = vi.fn();
        await runVerificationGate({
          sections: [
            {
              id: "sec-a",
              letter: "A",
              titleVi: "A. TEST",
              titleEn: "A. TEST",
              overview: "",
              bulletPoints: ["Bad claim."],
              formulas: [],
              subSections: [],
              sourceSlides: [1],
            },
          ],
          sources: [{ id: "slide-1", label: "Slide 1", text: "P_0 = D_1 / (R - g)" }],
          ledger: [
            {
              id: "F1",
              slide: 1,
              raw: "P_0 = D_1 / (R - g)",
              latex: "P_0 = \\frac{D_1}{R - g}",
              origin: "text",
              variables: [],
              isExerciseOnly: false,
            },
          ],
          options: {
            skipVerifierLlm: true,
            maxRepairAttempts: 1,
            throwOnContradictedFormula: false,
            repairModel: { modelId: "anthropic/claude-haiku-5.5" } as any,
            onUsage,
          },
        });

        const spans = getRecentLlmSpans();
        expect(spans.some((s) => s.role === "notes_repair" && s.ok)).toBe(true);
        expect(onUsage).toHaveBeenCalled();
      } finally {
        aiMockHooks.generateObject = null;
      }
    });

    it("records vision_ocr span in parse-pdf defaultOpenRouterVisionTranscriber", async () => {
      clearRecentLlmSpans();
      vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-test-key-123456");
      aiMockHooks.generateText = vi.fn().mockResolvedValueOnce({
        text: "P_0 = D_1 / (R - g)",
        usage: { inputTokens: 500, outputTokens: 30, totalTokens: 530 },
      });
      try {
        const { defaultOpenRouterVisionTranscriber } = await import(
          "@/lib/ingestion/parse-pdf"
        );
        const ocr = await defaultOpenRouterVisionTranscriber({
          imageBytes: new Uint8Array([1, 2, 3]),
          mimeType: "image/png",
          mode: "equation_crop",
          page: 1,
          signal: new AbortController().signal,
        });
        expect(ocr?.text).toBe("P_0 = D_1 / (R - g)");
        expect(ocr?.costUsd).toBeGreaterThan(0);
        const spans = getRecentLlmSpans();
        expect(spans).toHaveLength(1);
        expect(spans[0]).toMatchObject({
          role: "vision_ocr",
          ok: true,
        });
      } finally {
        aiMockHooks.generateText = null;
        vi.unstubAllEnvs();
      }
    });
  });
});
