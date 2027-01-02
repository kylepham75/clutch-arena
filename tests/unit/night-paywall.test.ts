import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
vi.mock("server-only", () => ({}));
import { NextRequest } from "next/server";
import { POST as notesPOST } from "@/app/api/notes/generate/route";
import { createMultiIngestionHandler } from "@/lib/ingestion/multi-handler";
import { generateClutchNote } from "@/lib/ai/generate-notes";
import * as parseSlidesModule from "@/lib/notes/parse-slides";
import * as rateLimitModule from "@/lib/rate-limit";
import {
  getUserQuotaLedger,
  resetQuotaLedgersForTests,
  saveUserQuotaLedger,
  toClientQuota,
} from "@/lib/rate-limit";
import { MAX_EXTRACTED_CHARACTERS } from "@/lib/ingestion/limits";
import { mockMicroeconomics } from "@/data/mock-microeconomics";
import type { ClutchNote } from "@/lib/schemas/notes";
import type { GenerationResult } from "@/lib/schemas/ingestion";
import { studyText } from "../helpers/documents";

vi.mock("@/lib/ai/generate-notes", () => ({
  generateClutchNote: vi.fn(),
}));

const RAW_USD_FIELDS = [
  "cogsSpentUsd",
  "cogsCeilingUsd",
  "windowSpentUsd",
  "windowBudgetUsd",
  "windowRemainingUsd",
  "guardBudgetUsd",
  "guardRemainingUsd",
  "cycleCeilingUsd",
  "cycleRemainingUsd",
  "effectiveRemainingUsd",
] as const;

function expectNoRawUsdLeak(quotaObj: unknown) {
  expect(quotaObj).toBeDefined();
  expect(typeof quotaObj).toBe("object");
  for (const field of RAW_USD_FIELDS) {
    expect((quotaObj as Record<string, unknown>)[field]).toBeUndefined();
  }
}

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

describe("Metered AI Credit Trial: /api/notes/generate", () => {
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

  it("allows contender (free) users on nightIndex 1, 2, 3 and omitted/empty nightIndex while rolling % quota is available", async () => {
    vi.mocked(generateClutchNote).mockResolvedValue(mockNote);

    for (const nightIndex of [1, 2, 3] as const) {
      const request = new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": `contender-night-${nightIndex}-user`,
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: `Night_${nightIndex}_Deck.pptx`,
          nightIndex,
          sources: [
            {
              id: "slide-1",
              label: "Slide 1",
              text: `CAPM formula E(R) = Rf + beta*(Rm - Rf) for Night ${nightIndex}.`,
            },
          ],
        }),
      });

      const response = await notesPOST(request);
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.ok).toBe(true);
      expect(data.note).toEqual(mockNote);
      expectNoRawUsdLeak(data.quota);
      expect(data.quota).toMatchObject({
        remainingPct: expect.any(Number),
        usedPct: expect.any(Number),
        windowHours: 72,
      });
    }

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
    const resEmpty = await notesPOST(emptyNightReq);
    expect(resEmpty.status).toBe(200);
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledTimes(4);
  });

  it("allows contender (free) multipart requests on nightIndex '2' and '3' with maxAutoOcrBudgetUsd: 0", async () => {
    vi.mocked(generateClutchNote).mockResolvedValue(mockNote);
    const parseSpy = vi
      .spyOn(parseSlidesModule, "parseSlideDeck")
      .mockResolvedValue({
        fileName: "lecture.pptx",
        slideCount: 1,
        sources: [{ id: "slide-1", label: "Slide 1", text: "Modigliani-Miller proposition I." }],
        warnings: [],
        fileSha256: "a".repeat(64),
      } as any);

    for (const nightIndex of ["2", "3"] as const) {
      const formData = new FormData();
      formData.append(
        "file",
        new File([Buffer.from(`dummy-pptx-bytes-${nightIndex}`)], "lecture.pptx", {
          type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }),
      );
      formData.append("nightIndex", nightIndex);

      const request = new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": `contender-multipart-night-${nightIndex}`,
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
        },
        body: formData,
      });

      const response = await notesPOST(request);
      expect(response.status).toBe(200);
      const data = await response.json();
      expect(data.ok).toBe(true);
      expectNoRawUsdLeak(data.quota);
    }

    expect(parseSpy).toHaveBeenCalledTimes(2);
    for (const call of parseSpy.mock.calls) {
      expect(call[1]).toEqual(
        expect.objectContaining({
          maxAutoOcrBudgetUsd: 0,
        }),
      );
    }
  });

  it("returns 429 with sanitized toClientQuota() when rolling % quota is exhausted for contender on nightIndex 2 or 3", async () => {
    const userId = "contender-exhausted-notes-user";
    const ledger = await getUserQuotaLedger(userId, "contender", "ROW");
    ledger.windowSpentUsd = 0.08;
    ledger.cogsSpentUsd = 0.08;
    await saveUserQuotaLedger(ledger);

    const request = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "contender",
        "x-test-user-id": userId,
        "x-enforce-quota": "true",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fileName: "Night2_Exhausted.pptx",
        nightIndex: 2,
        sources: [{ id: "slide-1", label: "Slide 1", text: "Arbitrage pricing theory." }],
      }),
    });

    const response = await notesPOST(request);
    expect(response.status).toBe(429);
    const data = await response.json();
    expect(data.ok).toBe(false);
    expect(data.quota).toBeDefined();
    expect(data.quota.remainingPct).toBe(0);
    expect(data.quota.usedPct).toBe(100);
    expectNoRawUsdLeak(data.quota);
    expect(vi.mocked(generateClutchNote)).not.toHaveBeenCalled();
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

  it("passes pastExamSources and examStylePreset to generateClutchNote and isolates focusHash in shared_deck_cache", async () => {
    vi.mocked(generateClutchNote).mockResolvedValue(mockNote);
    const getCacheSpy = vi.spyOn(rateLimitModule, "getSharedDeckCache");
    const setCacheSpy = vi.spyOn(rateLimitModule, "setSharedDeckCache");

    const sharedSlides = [
      { id: "slide-1", label: "Slide 1", text: "Gordon Growth Model P0 = D1 / (R - g)." },
    ];
    const pastExamSources = [
      {
        id: "exam-1",
        label: "Fall 2025 Midterm",
        text: "Compute P0 given D0 = 2, g = 0.05, R = 0.10. Trap: D1 = D0*(1+g).",
      },
    ];
    const validSha = "b".repeat(64);

    // 1. Slide-only request stores under uncalibrated focusHash ("")
    const slideOnlyRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": "calibration-cache-user-1",
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: "DDM.pptx",
          fileSha256: validSha,
          sources: sharedSlides,
        }),
      }),
    );
    expect(slideOnlyRes.status).toBe(200);
    expect(setCacheSpy).toHaveBeenCalledTimes(1);
    const slideOnlyFocusHash = setCacheSpy.mock.calls[0][0].focusHash;
    expect(slideOnlyFocusHash).toBe("");

    // 2. Calibrated + preset request MUST NOT hit slide-only cache and MUST store with distinct focusHash
    const calibratedRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": "calibration-cache-user-2",
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: "DDM.pptx",
          fileSha256: validSha,
          sources: sharedSlides,
          pastExamSources,
          examStylePreset: "calculation_heavy",
        }),
      }),
    );
    expect(calibratedRes.status).toBe(200);
    const calibratedData = await calibratedRes.json();
    expect(calibratedData.cached).toBeUndefined();
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledTimes(2);
    expect(vi.mocked(generateClutchNote)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pastExamSources,
        examStylePreset: "calculation_heavy",
      }),
    );

    const calibratedLookupHash = getCacheSpy.mock.calls[1][0].focusHash;
    const calibratedStoreHash = setCacheSpy.mock.calls[1][0].focusHash;
    expect(calibratedLookupHash).toBeTruthy();
    expect(calibratedLookupHash).toBe(calibratedStoreHash);
    expect(calibratedStoreHash).not.toBe(slideOnlyFocusHash);

    // 3. Repeat identical calibrated request hits calibrated cache entry
    const calibratedHitRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": "calibration-cache-user-3",
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          fileName: "DDM.pptx",
          fileSha256: validSha,
          sources: sharedSlides,
          pastExamSources,
          examStylePreset: "calculation_heavy",
        }),
      }),
    );
    expect(calibratedHitRes.status).toBe(200);
    const hitData = await calibratedHitRes.json();
    expect(hitData.cached).toBe(true);
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledTimes(2);
  });

  it("parses optional examStylePreset in multipart requests, isolates focusHash, and rejects invalid preset", async () => {
    vi.mocked(generateClutchNote).mockResolvedValue(mockNote);
    vi.spyOn(parseSlidesModule, "parseSlideDeck").mockResolvedValue({
      fileName: "lecture.pptx",
      slideCount: 1,
      sources: [{ id: "slide-1", label: "Slide 1", text: "CAPM beta and SML." }],
      warnings: [],
      fileSha256: "c".repeat(64),
    } as any);
    const getCacheSpy = vi.spyOn(rateLimitModule, "getSharedDeckCache");

    const badForm = new FormData();
    badForm.append(
      "file",
      new File([Buffer.from("multipart-preset-bytes")], "lecture.pptx", {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    );
    badForm.append("examStylePreset", "invalid_preset_mode");

    const badRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          origin: "http://localhost:3000",
        },
        body: badForm,
      }),
    );
    expect(badRes.status).toBe(400);

    const goodForm = new FormData();
    goodForm.append(
      "file",
      new File([Buffer.from("multipart-preset-bytes")], "lecture.pptx", {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      }),
    );
    goodForm.append("examStylePreset", "conceptual_traps");

    const goodRes = await notesPOST(
      new NextRequest("http://localhost:3000/api/notes/generate", {
        method: "POST",
        headers: {
          "x-test-tier": "contender",
          "x-test-user-id": "multipart-preset-user",
          "x-enforce-quota": "true",
          origin: "http://localhost:3000",
        },
        body: goodForm,
      }),
    );
    expect(goodRes.status).toBe(200);
    expect(vi.mocked(generateClutchNote)).toHaveBeenCalledWith(
      expect.objectContaining({
        examStylePreset: "conceptual_traps",
      }),
    );
    expect(getCacheSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        focusHash: expect.stringMatching(/^[a-f0-9]{16}$/),
      }),
    );
  });

  it("returns 413 when combined sources + pastExamSources exceed MAX_EXTRACTED_CHARACTERS", async () => {
    const halfMax = Math.floor(MAX_EXTRACTED_CHARACTERS / 2);
    const request = new NextRequest("http://localhost:3000/api/notes/generate", {
      method: "POST",
      headers: {
        "x-test-tier": "cram_pass",
        "x-test-user-id": "oversized-calibration-user",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fileName: "Oversized.pptx",
        sources: [{ id: "slide-1", label: "Slide 1", text: "A".repeat(halfMax + 10) }],
        pastExamSources: [{ id: "exam-1", label: "Exam 1", text: "B".repeat(halfMax + 10) }],
      }),
    });

    const response = await notesPOST(request);
    expect(response.status).toBe(413);
    const data = await response.json();
    expect(data.ok).toBe(false);
    expect(data.error.code).toBe("TOO_MUCH_TEXT");
    expect(vi.mocked(generateClutchNote)).not.toHaveBeenCalled();
  });
});

describe("Metered AI Credit Trial: lib/ingestion/multi-handler", () => {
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

  it("allows contender (free) on nightIndex 1, 2, 3 with <= 4 files, caps questionCount at 10, and enforces maxAutoOcrBudgetUsd: 0", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-nights-user", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn().mockResolvedValue(mockGenerationResult);
    const parseMultiDocs = vi.fn().mockImplementation(async (files: File[]) => ({
      compositeDocument: {
        fileName: `${files.length} files`,
        format: "txt" as const,
        sources: files.map((f, idx) => ({
          id: `doc${idx}-1`,
          label: f.name,
          text: `${studyText} ${f.name}`,
        })),
        characterCount: 300,
        pageCount: files.length,
        warnings: [],
      },
      documents: [],
    }));

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      parseMultiDocs,
      checkConfiguration: () => {},
    });

    for (const nightIndex of [1, 2, 3] as const) {
      const response = await handler(
        makeMultiRequest(4, {
          operation: "generate",
          nightIndex,
          questionCount: 25,
        }),
      );
      const json = await response.json();

      expect(response.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(generate).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({
          nightIndex,
          questionCount: 10,
          tier: "contender",
        }),
        expect.anything(),
      );
      expect(parseMultiDocs).toHaveBeenLastCalledWith(
        expect.any(Array),
        expect.anything(),
        {
          parsePdfOptions: {
            maxAutoOcrBudgetUsd: 0,
          },
        },
      );
    }

    expect(generate).toHaveBeenCalledTimes(3);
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

  it("blocks contender (free) on > 4 files per Night chunk with 403 TIER_UPGRADE_REQUIRED and releases active slot", async () => {
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: "free-night-5files", email: "free@example.com" },
      tier: "contender" as const,
    });
    const generate = vi.fn().mockResolvedValue(mockGenerationResult);

    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
    });

    for (const nightIndex of [1, 2, 3] as const) {
      const response = await handler(
        makeMultiRequest(5, {
          operation: "generate",
          nightIndex,
          questionCount: 10,
        }),
      );
      const json = await response.json();

      expect(response.status).toBe(403);
      expect(json.ok).toBe(false);
      expect(json.error.code).toBe("TIER_UPGRADE_REQUIRED");
      expect(json.error.message).toContain("4");
    }

    // Verify active concurrency slots were released after 403 rejections
    const validRes = await handler(
      makeMultiRequest(2, {
        operation: "generate",
        nightIndex: 2,
        questionCount: 10,
      }),
    );
    expect(validRes.status).toBe(200);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("keeps returning 403 TIER_UPGRADE_REQUIRED for contender (free) when nightIndex is omitted with > 1 file", async () => {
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

  it("returns 429 with toClientQuota() (no raw USD fields) when rolling % quota is exhausted on contender Night 2 or 3", async () => {
    const userId = "contender-multi-exhausted";
    const verifyAuth = vi.fn().mockResolvedValue({
      authenticated: true,
      user: { id: userId, email: "exhausted@example.com" },
      tier: "contender" as const,
    });
    const ledger = await getUserQuotaLedger(`user:${userId}`, "contender", "ROW");
    ledger.windowSpentUsd = 0.08;
    ledger.cogsSpentUsd = 0.08;
    await saveUserQuotaLedger(ledger);

    const generate = vi.fn();
    const handler = createMultiIngestionHandler({
      verifyAuth,
      generate,
      checkConfiguration: () => {},
      getDeckCache: vi.fn().mockResolvedValue(null),
      quotaReservation: rateLimitModule.checkAndReserveDeckQuota,
    });

    const response = await handler(
      makeMultiRequest(2, {
        operation: "generate",
        nightIndex: 3,
        questionCount: 10,
      }),
    );
    const json = await response.json();

    expect(response.status).toBe(429);
    expect(json.ok).toBe(false);
    expect(json.quota).toEqual(
      toClientQuota(
        await rateLimitModule.getRollingQuotaSnapshot(`user:${userId}`, "contender", "ROW"),
      ),
    );
    expect(json.quota.remainingPct).toBe(0);
    expectNoRawUsdLeak(json.quota);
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
