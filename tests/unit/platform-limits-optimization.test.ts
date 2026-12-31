import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
import {
  buildParsedDocumentFromPreExtracted,
  isJsonContentType,
  readBoundedJson,
} from "@/lib/ingestion/read-pre-extracted";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_PDF_PAGES,
  MAX_PRE_EXTRACTED_JSON_BYTES,
} from "@/lib/ingestion/limits";
import { createIngestionHandler } from "@/lib/ingestion/handler";
import { createMultiIngestionHandler } from "@/lib/ingestion/multi-handler";
import { compactDocumentForCloudSync } from "@/lib/game/library";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getSampleNote } from "@/app/api/notes/sample/route";
import { mockMicroeconomics } from "@/data/mock-microeconomics";
import type { GenerationResult, ParsedDocument } from "@/lib/schemas/ingestion";

const validSlideText =
  "Net Present Value (NPV) equals the sum of discounted cash flows minus initial investment. Accept projects with NPV > 0.";

const mockResult: GenerationResult = {
  pack: mockMicroeconomics,
  sourceKind: "lecture",
  references: {},
  warnings: [],
  usage: { inputTokens: 50, outputTokens: 100, totalTokens: 150 },
};

describe("isJsonContentType", () => {
  it("accepts exact application/json with optional charset parameter", () => {
    expect(
      isJsonContentType(
        new Request("http://localhost/api/ingest", {
          headers: { "content-type": "application/json" },
        }),
      ),
    ).toBe(true);
    expect(
      isJsonContentType(
        new Request("http://localhost/api/ingest", {
          headers: { "content-type": "Application/JSON; charset=utf-8" },
        }),
      ),
    ).toBe(true);
  });

  it("rejects non-exact json variants and multipart", () => {
    expect(
      isJsonContentType(
        new Request("http://localhost/api/ingest", {
          headers: { "content-type": "application/json-patch+json" },
        }),
      ),
    ).toBe(false);
    expect(
      isJsonContentType(
        new Request("http://localhost/api/ingest", {
          headers: { "content-type": "multipart/form-data; boundary=abc" },
        }),
      ),
    ).toBe(false);
  });
});

describe("readBoundedJson", () => {
  it("rejects payloads exceeding maxBytes via content-length and streaming", async () => {
    const controller = new AbortController();
    const oversizedHeaderReq = new Request("http://localhost/api/ingest", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(MAX_PRE_EXTRACTED_JSON_BYTES + 10),
      },
      body: "{}",
    });
    await expect(
      readBoundedJson(oversizedHeaderReq, MAX_PRE_EXTRACTED_JSON_BYTES, controller.signal),
    ).rejects.toMatchObject({ status: 413, code: "REQUEST_TOO_LARGE" });

    const oversizedBodyReq = new Request("http://localhost/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pad: "x".repeat(512) }),
    });
    await expect(
      readBoundedJson(oversizedBodyReq, 128, controller.signal),
    ).rejects.toMatchObject({ status: 413, code: "REQUEST_TOO_LARGE" });
  });

  it("rejects empty and malformed JSON with 400 INVALID_JSON", async () => {
    const controller = new AbortController();
    const emptyReq = new Request("http://localhost/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "   ",
    });
    await expect(readBoundedJson(emptyReq, 1024, controller.signal)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_JSON",
    });

    const badReq = new Request("http://localhost/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad",
    });
    await expect(readBoundedJson(badReq, 1024, controller.signal)).rejects.toMatchObject({
      status: 400,
      code: "INVALID_JSON",
    });
  });
});

describe("buildParsedDocumentFromPreExtracted", () => {
  it("builds a sanitized ParsedDocument and lowercases fileSha256", () => {
    const upperSha = "A".repeat(64);
    const built = buildParsedDocumentFromPreExtracted(
      {
        fileName: "C:\\fakepath\\finance\u0007_ch1.pdf",
        format: "pdf",
        sources: [{ id: "slide-1", label: "Slide 1", text: validSlideText }],
        pageCount: 1,
        warnings: [],
        fileSha256: upperSha,
        options: {
          operation: "generate",
          mode: "exact",
          questionCount: 10,
          language: "en",
          focus: "",
        },
      },
      { isMulti: false },
    );

    expect(built.document.fileName).toBe("finance_ch1.pdf");
    expect(built.document.fileSha256).toBe("a".repeat(64));
    expect(built.document.contentHash).toBeTruthy();
    expect(built.options.questionCount).toBe(10);
    expect(built.fileCount).toBe(1);
  });

  it("rejects prototype pollution keys in source block ids", () => {
    expect(() =>
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "deck.pdf",
          format: "pdf",
          sources: [{ id: "__proto__", label: "Slide 1", text: validSlideText }],
        },
        { isMulti: false },
      ),
    ).toThrow(/invalid/i);
  });

  it("rejects single-file payloads exceeding MAX_PDF_PAGES even if pageCount is omitted", () => {
    const sources = Array.from({ length: MAX_PDF_PAGES + 1 }, (_, i) => ({
      id: `slide-${i + 1}`,
      label: `Slide ${i + 1}`,
      text: "Short slide text content.",
    }));
    expect(() =>
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "big.pdf",
          format: "pdf",
          sources,
        },
        { isMulti: false },
      ),
    ).toThrow(/at most 150 slides/i);
  });

  it("counts id and label overhead against MAX_EXTRACTED_CHARACTERS", () => {
    const text = "x".repeat(MAX_EXTRACTED_CHARACTERS - 5);
    expect(() =>
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "deck.pdf",
          format: "pdf",
          sources: [{ id: "slide-1", label: "Slide 1 Long Label", text }],
        },
        { isMulti: false },
      ),
    ).toThrow(/exceeds/i);
  });

  it("rejects insufficient text (< 40 chars) with 422", () => {
    try {
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "tiny.pdf",
          format: "pdf",
          sources: [{ id: "slide-1", label: "Slide 1", text: "Too short" }],
        },
        { isMulti: false },
      );
      expect.fail("Expected INSUFFICIENT_TEXT error");
    } catch (err: any) {
      expect(err.status).toBe(422);
      expect(err.code).toBe("INSUFFICIENT_TEXT");
    }
  });
});

describe("JSON ingestion security & Night 1 guardrails", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("marks client-supplied fileSha256 as unverified in handler.ts setDeckCache", async () => {
    const setDeckCache = vi.fn().mockResolvedValue(undefined);
    const getDeckCache = vi.fn().mockResolvedValue(null);
    const handler = createIngestionHandler({
      checkConfiguration: vi.fn(),
      generate: vi.fn().mockResolvedValue(mockResult),
      verifyAuth: vi.fn().mockResolvedValue({
        authenticated: true,
        user: { id: "user-123" },
        tier: "pro",
      }),
      getDeckCache,
      setDeckCache,
      quotaReservation: vi.fn().mockResolvedValue({
        allowed: true,
        reserved: true,
        reservedCostUsd: 0.035,
      }),
      recordCogs: vi.fn().mockResolvedValue({
        remainingPct: 90,
        usedPct: 10,
        resetsAt: new Date(Date.now() + 86_400_000).toISOString(),
        windowHours: 24,
        bottleneckScope: "primary",
        mode: "full",
      }),
      rollbackQuota: vi.fn(),
    });

    const spoofSha = "b".repeat(64);
    const req = new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        fileName: "victim.pdf",
        format: "pdf",
        fileSha256: spoofSha,
        sources: [{ id: "slide-1", label: "Slide 1", text: validSlideText }],
        options: {
          operation: "generate",
          mode: "variants",
          questionCount: 5,
          language: "en",
          focus: "",
        },
      }),
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    expect(getDeckCache).toHaveBeenCalledWith(
      expect.objectContaining({
        fileSha256: null,
        projection: "quiz",
      }),
    );
    expect(setDeckCache).toHaveBeenCalledWith(
      expect.objectContaining({
        studyMetadata: expect.objectContaining({
          fileSha256Verified: false,
          uploadedByUserId: "user:user-123",
        }),
      }),
    );
  });

  it("enforces Night 1 Free 4-file cap on /api/ingest/multi JSON payloads", async () => {
    const handler = createMultiIngestionHandler({
      checkConfiguration: vi.fn(),
      verifyAuth: vi.fn().mockResolvedValue({
        authenticated: true,
        user: { id: "free-user" },
        tier: "contender",
      }),
    });

    const req = new Request("http://localhost:3000/api/ingest/multi", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        fileName: "night1-bundle.pdf",
        format: "mixed",
        fileCount: 5,
        sources: [{ id: "doc0_slide-1", label: "Ch1 · Slide 1", text: validSlideText }],
        options: {
          operation: "generate",
          mode: "exact",
          questionCount: 10,
          language: "en",
          focus: "",
          nightIndex: 1,
        },
      }),
    });

    const res = await handler(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error?.code).toBe("NIGHT_PAYWALL_REQUIRED");
  });

  it("forces maxAutoOcrBudgetUsd: 0 for unpaid binary uploads before OCR reservation", async () => {
    const parseDoc = vi.fn().mockResolvedValue({
      fileName: "scan.txt",
      format: "txt",
      sources: [{ id: "slide-1", label: "Slide 1", text: validSlideText }],
      characterCount: validSlideText.length,
      pageCount: 1,
      warnings: [],
    } satisfies ParsedDocument);

    const quotaReservation = vi.fn().mockResolvedValue({
      allowed: true,
      reserved: true,
      reservedCostUsd: 0.02,
    });

    const handler = createIngestionHandler({
      checkConfiguration: vi.fn(),
      parseDoc,
      generate: vi.fn().mockResolvedValue(mockResult),
      verifyAuth: vi.fn().mockResolvedValue({
        authenticated: true,
        user: { id: "free-user" },
        tier: "contender",
      }),
      getDeckCache: vi.fn().mockResolvedValue(null),
      setDeckCache: vi.fn().mockResolvedValue(undefined),
      quotaReservation,
      recordCogs: vi.fn().mockResolvedValue({
        remainingPct: 80,
        usedPct: 20,
        resetsAt: new Date(Date.now() + 86_400_000).toISOString(),
        windowHours: 72,
        bottleneckScope: "primary",
        mode: "full",
      }),
      rollbackQuota: vi.fn(),
    });

    const form = new FormData();
    form.append("file", new File([validSlideText], "notes.txt", { type: "text/plain" }));
    form.append("options", JSON.stringify({ operation: "generate", questionCount: 5 }));

    const req = new Request("http://localhost:3000/api/ingest", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
      body: form,
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    expect(parseDoc).toHaveBeenCalledWith(
      expect.any(File),
      expect.any(Object),
      expect.objectContaining({
        parsePdfOptions: { maxAutoOcrBudgetUsd: 0 },
      }),
    );
  });
});

describe("compactDocumentForCloudSync", () => {
  it("strips pageVisionStatus and ocrEquations while keeping sources and imageHashes", () => {
    const doc: ParsedDocument = {
      fileName: "ch1.pdf",
      format: "pdf",
      sources: [{ id: "slide-1", label: "Slide 1", text: validSlideText }],
      characterCount: validSlideText.length,
      pageCount: 1,
      warnings: [],
      imageHashes: ["hash-1"],
      pageVisionStatus: {
        "1": {
          page: 1,
          flagged: true,
          reasons: ["low_text"],
          processed: true,
          mode: "full_page",
          cached: false,
          lowConfidence: false,
          costUsd: 0.002,
        },
      },
      ocrEquations: [
        { slide: 1, raw: "x=1", latex: "x=1", origin: "ocr", confidence: 0.9 },
      ],
    };

    const compacted = compactDocumentForCloudSync(doc);
    expect("pageVisionStatus" in compacted).toBe(false);
    expect("ocrEquations" in compacted).toBe(false);
    expect(compacted.sources).toEqual(doc.sources);
    expect(compacted.imageHashes).toEqual(["hash-1"]);
  });
});

describe("edge cache & health endpoints", () => {
  it("returns public edge Cache-Control headers on GET /api/notes/sample", async () => {
    const res = await getSampleNote();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(
      "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
    );
  });

  it("returns no-store JSON from GET /api/health", async () => {
    const res = await getHealth(new Request("http://localhost:3000/api/health"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(typeof body.ok).toBe("boolean");
    expect(typeof body.ts).toBe("string");
    expect(["ok", "skipped", "error"]).toContain(body.db);
  });
});
