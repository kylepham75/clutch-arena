import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
import { NextRequest } from "next/server";
import { POST as notesPOST } from "@/app/api/notes/generate/route";
import { createMultiIngestionHandler } from "@/lib/ingestion/multi-handler";
import { generateClutchNote } from "@/lib/ai/generate-notes";
import * as parseSlidesModule from "@/lib/notes/parse-slides";
import * as rateLimitModule from "@/lib/rate-limit";
import { resetQuotaLedgersForTests } from "@/lib/rate-limit";
import { mockMicroeconomics } from "@/data/mock-microeconomics";
import type { ClutchNote } from "@/lib/schemas/notes";
import type { GenerationResult } from "@/lib/schemas/ingestion";
import { studyText } from "../helpers/documents";

vi.mock("@/lib/ai/generate-notes", () => ({
  generateClutchNote: vi.fn(),
}));

const mockNote: ClutchNote = {
  id: "note-paywall-test-1",
  title: "CORPORATE FINANCE",
  subject: "Corporate Finance",
  createdAt: "2026-10-26T00:00:00.000Z",
  originalFileName: "Corporate_Finance.pptx",
  originalSlideCount: 1,
  estimatedDistilledPages: 2,
  noiseReductionRate: 80,
  executiveSummary: "Summary.",
  sections: [
    {
      id: "sec-a-1",
      letter: "A",
      titleVi: "A. TỔNG QUAN",
      titleEn: "",
      overview: "Overview",
      bulletPoints: ["Point 1"],
      formulas: [],
      subSections: [],
      keyTakeaways: null,
      sourceSlides: [1],
    },
  ],
  rawMarkdown: "# CORPORATE FINANCE",
};

const mockGenerationResult: GenerationResult = {
  pack: mockMicroeconomics,
  sourceKind: "lecture",
  references: {},
  warnings: [],
  usage: { inputTokens: 50, outputTokens: 100, totalTokens: 150 },
};

describe("Night 1 Free / Nights 2-3 Paid paywall: /api/notes/generate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("OPENROUTER_API_KEY", "sk-or-v1-test-key");
    resetQuotaLedgersForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetQuotaLedgersForTests();
  });

  it("blocks contender (free) users on nightIndex 2 and 3 (JSON) with 403 NIGHT_PAYWALL_REQUIRED before cache, parse, or quota", async () => {
    const cacheSpy = vi.spyOn(rateLimitModule, "getSharedDeckCache");
    const quotaSpy = vi.spyOn(rateLimitModule, "checkAndReserveDeckQuota");
    const parseSpy = vi.spyOn(parseSlidesModule, "parseSlideDeck");

    for (const nightIndex of [2, 3] as const) {
      const request = new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": "contender-paywall-user-1",
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: "Night_Deck.pptx",
          nightIndex,
          sources: [{ id: "slide-1", label: "Slide 1", text: "CAPM formula E(R) = Rf + beta*(Rm - Rf)." }],
        }),
      });

      const response = await notesPOST(request);
      expect(response.status).toBe(403);
      const data = await response.json();
      expect(data.ok).toBe(false);
      expect(data.error).toMatchObject({
        code: "NIGHT_PAYWALL_REQUIRED",
        nightIndex,
        requiredTier: "cram_pass",
      });
      expect(data.error.message).toContain("Night 1 is free");
    }

    expect(cacheSpy).not.toHaveBeenCalled();
    expect(quotaSpy).not.toHaveBeenCalled();
    expect(parseSpy).not.toHaveBeenCalled();
    expect(vi.mocked(generateClutchNote)).not.toHaveBeenCalled();
  });

  it("blocks contender (free) users on multipart nightIndex '3' with 403 NIGHT_PAYWALL_REQUIRED before cache or parseSlideDeck", async () => {
    const cacheSpy = vi.spyOn(rateLimitModule, "getSharedDeckCache");
    const quotaSpy = vi.spyOn(rateLimitModule, "checkAndReserveDeckQuota");
    const parseSpy = vi.spyOn(parseSlidesModule, "parseSlideDeck");

    const formData = new FormData();
    formData.append(
      "file",
      new File([Buffer.from("dummy-pptx-bytes")], "lecture.pptx", {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    );
    formData.append("nightIndex", "3");

    const request = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "contender",
        "x-test-user-id": "contender-paywall-multipart",
        "x-enforce-quota": "true",
        origin: "http://localhost:3000",
      },
      body: formData,
    });

    const response = await notesPOST(request);
    expect(response.status).toBe(403);
    const data = await response.json();
    expect(data.ok).toBe(false);
    expect(data.error).toMatchObject({
      code: "NIGHT_PAYWALL_REQUIRED",
      nightIndex: 3,
      requiredTier: "cram_pass",
    });

    expect(cacheSpy).not.toHaveBeenCalled();
    expect(quotaSpy).not.toHaveBeenCalled();
    expect(parseSpy).not.toHaveBeenCalled();
    expect(vi.mocked(generateClutchNote)).not.toHaveBeenCalled();
  });

  it("allows contender (free) users on nightIndex 1 and omitted/empty nightIndex", async () => {
    vi.mocked(generateClutchNote).mockResolvedValue(mockNote);

    const night1Req = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "contender",
        "x-test-user-id": "contender-night1-user",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fileName: "Night1.pptx",
        nightIndex: 1,
        sources: [{ id: "slide-1", label: "Slide 1", text: "Supply and Demand." }],
      }),
    });
    const res1 = await notesPOST(night1Req);
    expect(res1.status).toBe(200);

    const emptyNightReq = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "contender",
        "x-test-user-id": "contender-night-empty-user",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fileName: "OmittedNight.pptx",
        nightIndex: "",
        sources: [{ id: "slide-1", label: "Slide 1", text: "Consumer surplus." }],
      }),
    });
    const res2 = await notesPOST(emptyNightReq);
    expect(res2.status).toBe(200);
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledTimes(2);
  });

  it("allows paid (cram_pass) users on nightIndex 2 and 3", async () => {
    vi.mocked(generateClutchNote).mockResolvedValueOnce(mockNote);

    const request = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "cram_pass",
        "x-test-user-id": "cram-pass-night2-user",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fileName: "Night2_Paid.pptx",
        nightIndex: 2,
        sources: [{ id: "slide-1", label: "Slide 1", text: "Modigliani-Miller theorem." }],
      }),
    });

    const response = await notesPOST(request);
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.ok).toBe(true);
    expect(data.note).toEqual(mockNote);
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledTimes(1);
  });

  it("returns 400 INVALID_SLIDES_PAYLOAD when nightIndex is invalid (e.g. 4, 0, 'abc', 1.5)", async () => {
    for (const badNightIndex of [4, 0, "abc", 1.5]) {
      const request = new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "cram_pass",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: "Invalid_Night.pptx",
          nightIndex: badNightIndex,
          sources: [{ id: "slide-1", label: "Slide 1", text: "Valid slide content." }],
        }),
      });

      const response = await notesPOST(request);
      expect(response.status).toBe(400);
      const data = await response.json();
      expect(data.ok).toBe(false);
      expect(data.error.code).toBe("INVALID_SLIDES_PAYLOAD");
    }

    const badForm = new FormData();
    badForm.append(
      "file",
      new File([Buffer.from("dummy")], "lecture.pptx", {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    );
    badForm.append("nightIndex", "4");
    const multipartRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "cram_pass",
          origin: "http://localhost:3000",
        },
        body: badForm,
      }),
    );
    expect(multipartRes.status).toBe(400);
    const multipartData = await multipartRes.json();
    expect(multipartData.error.code).toBe("INVALID_SLIDES_PAYLOAD");
  });
});

describe("Night 1 Free / Nights 2-3 Paid paywall: lib/ingestion/multi-handler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetQuotaLedgersForTests();
  });

  function makeMultiRequest(
    fileCount: number,
    options: Record<string, unknown>,
  ): Request {
    const form = new FormData();
    for (let i = 0; i < fileCount; i++) {
      form.append(
        "files",
        new File([`${studyText}\nFile ${i + 1}`], `lecture-${i + 1}.txt`, {
          type: "text/plain",
        }),
      );
    }
    form.set("options", JSON.stringify(options));
    return new Request("http://localhost:3000/api/ingest/multi", {
      method: "POST",
      body: form,
    });
  }

  it("allows contender (free) on nightIndex: 1 with <= 4 files and caps questionCount at 10", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-night1-user", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn().mockResolvedValue(mockGenerationResult);

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    const response = await handler(
      makeMultiRequest(4, {
        operation: "generate",
        nightIndex: 1,
        questionCount: 25,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        nightIndex: 1,
        questionCount: 10,
        tier: "contender",
      }),
      expect.anything(),
    );
  });

  it("caps sampled cached questions at 10 for contender (free) on nightIndex: 1", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-night1-cache-user", email: "free-cache@example.com" },
      tier: "contender" as const,
    });
    const largePool = Array.from({ length: 20 }, (_, i) => ({
      ...mockMicroeconomics.questions[0],
      id: `q-${i + 1}`,
      prompt: `Question ${i + 1}`,
    }));
    const getDeckCache = vi.fn().mockResolvedValue({
      id: "cached-night1-pool",
      contentHash: "hash-night1",
      language: "en",
      mode: "variants",
      focusHash: "",
      pipelineVersion: "v2",
      questionPool: largePool,
      studyMetadata: {
        pack: { ...mockMicroeconomics, questions: largePool },
        sourceKind: "lecture",
        references: {},
        warnings: [],
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      },
      hitCount: 1,
    });
    const generate = vi.fn();

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
      getDeckCache,
    });

    const response = await handler(
      makeMultiRequest(2, {
        operation: "generate",
        nightIndex: 1,
        questionCount: 25,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.cached).toBe(true);
    expect(json.pack.questions).toHaveLength(10);
    expect(generate).not.toHaveBeenCalled();
  });

  it("blocks contender (free) on nightIndex: 2 and 3 with 403 NIGHT_PAYWALL_REQUIRED and releases active slot", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-night23-user", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn().mockResolvedValue(mockGenerationResult);

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    for (const nightIndex of [2, 3] as const) {
      const response = await handler(
        makeMultiRequest(2, {
          operation: "generate",
          nightIndex,
          questionCount: 15,
        }),
      );
      const json = await response.json();
      expect(response.status).toBe(403);
      expect(json.ok).toBe(false);
      expect(json.error).toMatchObject({
        code: "NIGHT_PAYWALL_REQUIRED",
        nightIndex,
        requiredTier: "cram_pass",
      });
    }

    // Verify a 3rd request is not blocked by leaked active concurrency slots
    const validResponse = await handler(
      makeMultiRequest(2, {
        operation: "generate",
        nightIndex: 1,
        questionCount: 10,
      }),
    );
    expect(validResponse.status).toBe(200);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("blocks contender (free) on nightIndex: 1 with 5 files using 403 NIGHT_PAYWALL_REQUIRED", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-night1-5files", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn();

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    const response = await handler(
      makeMultiRequest(5, {
        operation: "generate",
        nightIndex: 1,
        questionCount: 10,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("NIGHT_PAYWALL_REQUIRED");
    expect(json.error.message).toContain("4");
    expect(generate).not.toHaveBeenCalled();
  });

  it("keeps returning 403 TIER_UPGRADE_REQUIRED for contender (free) when nightIndex is omitted", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-no-night", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn();

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    const response = await handler(
      makeMultiRequest(2, {
        operation: "generate",
        questionCount: 15,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(403);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("TIER_UPGRADE_REQUIRED");
    expect(generate).not.toHaveBeenCalled();
  });

  it("allows paid (cram_pass) users on nightIndex: 2 and 3 without the 10Q or 4-file cap", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "paid-cram-user", email: "paid@example.com" },
      tier: "cram_pass" as const,
    });
    const generate = vi.fn().mockResolvedValue(mockGenerationResult);

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    for (const nightIndex of [2, 3] as const) {
      const response = await handler(
        makeMultiRequest(5, {
          operation: "generate",
          nightIndex,
          questionCount: 25,
        }),
      );
      const json = await response.json();
      expect(response.status).toBe(200);
      expect(json.ok).toBe(true);
    }

    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        nightIndex: 3,
        questionCount: 25,
        tier: "cram_pass",
      }),
      expect.anything(),
    );
  });
});
