import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST as postPublishVaultRoute } from "@/app/api/kits/[slug]/publish-vault/route";
import { POST as postKitReportRoute } from "@/app/api/kits/[slug]/report/route";
import {
  KitServiceError,
  createCourseKit,
  getKitBySlug,
  requestVaultPublish,
  resetInMemoryKitStoreForTests,
} from "@/lib/kits/kit-service";
import { resetQuotaLedgersForTests } from "@/lib/rate-limit";
import type { PublishedHandout } from "@/lib/schemas/notes";
import type { QuestionItem, StudyPack } from "@/lib/schemas/question";
import {
  MAX_VAULT_REWARDS_PER_30_DAYS,
  MIN_VAULT_QUESTIONS,
  MIN_VAULT_VERIFIED_FORMULAS,
  VAULT_REWARD_WINDOW_MS,
  claimVaultPublishReward,
  containsRawSourceBlob,
  evaluateVaultModerationGate,
  getKitTakedownReportsForTests,
  resetVaultModerationStateForTests,
  scrubHandoutNightsAndPack,
  scrubPiiText,
  validateFormulaLatex,
} from "@/lib/vault/moderation-gate";

function makeQuestions(count: number, prefix = "q"): QuestionItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `${prefix}-${idx + 1}`,
    question: `FIN 301 Q${idx + 1}: A project costs $1,000 in 2026 and pays $1,200. What is the return?`,
    options: ["10%", "20%", "30%", "40%"],
    correctIndex: 1,
    explanation: "Return = (1,200 - 1,000) / 1,000 = 20%.",
    conceptVariant: {
      question: `FIN 301 Concept ${idx + 1}: When is NPV positive?`,
      options: [
        "When PV < Initial Cost",
        "When PV > Initial Cost",
        "When r = 0",
        "Never",
      ],
      correctIndex: 1,
      explanation: "NPV is positive when discounted cash inflows exceed cost.",
    },
  }));
}

function makeStudyPack(count: number, prefix = "pack"): StudyPack {
  const questions = makeQuestions(count, prefix);
  const metadata: StudyPack["metadata"] = {};
  for (const q of questions) {
    metadata[q.id] = {
      topic: "Valuation",
      chapter: "FIN 301",
      citation: "Slide 4",
      rule: "NPV = PV - Cost",
    };
  }
  return {
    id: `study-${prefix}`,
    title: "FIN 301 Quantitative Drills",
    subtitle: "2026 exam prep ($1,000 baseline)",
    questions,
    metadata,
  };
}

function makeHandoutNights(
  formulas: Array<{
    name?: string;
    latex: string;
    status?: "verified" | "derived" | "needs_review" | "unsupported" | "contradicted";
    reviewReason?: string;
  }>,
  overrides?: Partial<PublishedHandout>,
): PublishedHandout[] {
  return [
    {
      id: "night-1",
      title: "NIGHT 1: VALUATION & WACC",
      subject: "Corporate Finance (FIN 301)",
      createdAt: "2026-10-01T00:00:00.000Z",
      originalFileName: "FIN301_Lecture_2026.pdf",
      originalSlideCount: 25,
      estimatedDistilledPages: 3,
      noiseReductionRate: 86,
      executiveSummary: "Core valuation formulas for FIN 301.",
      sections: [
        {
          id: "sec-a",
          letter: "A",
          titleVi: "A. VALUATION FORMULAS",
          titleEn: "Valuation Formulas",
          overview: "",
          bulletPoints: ["Use market values and $1,000 par value baseline."],
          formulas: formulas.map((f, idx) => ({
            name: f.name ?? `Formula ${idx + 1}`,
            latex: f.latex,
            variables: [],
            status: f.status ?? "verified",
            ...(f.reviewReason !== undefined ? { reviewReason: f.reviewReason } : {}),
          })),
          subSections: [],
          keyTakeaways: null,
          sourceSlides: [1, 2],
        },
      ],
      divergenceNotices: [],
      ...overrides,
    },
  ];
}

const THREE_VALID_FORMULAS = [
  { latex: "P_0 = \\frac{D_1}{r - g}" },
  { latex: "\\text{NPV} = -CF_0 + \\sum_{t=1}^{T} \\frac{CF_t}{(1+r)^t}" },
  { latex: "\\Sigma_{i=1}^{n} w_i R_i = E[R_p]" },
];

describe("Stage 3.1: Automated Vault Moderation, PII Gate, Rewards & Takedown", () => {
  beforeEach(() => {
    resetInMemoryKitStoreForTests();
    resetVaultModerationStateForTests();
    resetQuotaLedgersForTests();
  });

  describe("LaTeX validation & raw source blob detection", () => {
    it("validates well-formed LaTeX and rejects malformed LaTeX deterministically", () => {
      expect(validateFormulaLatex("P_0 = \\frac{D_1}{r - g}")).toBe(true);
      expect(validateFormulaLatex("\\Sigma_{i=1}^{n} x_i")).toBe(true);

      expect(validateFormulaLatex("")).toBe(false);
      expect(validateFormulaLatex("   ")).toBe(false);
      expect(validateFormulaLatex("\\frac{1}{")).toBe(false);
      expect(validateFormulaLatex("\\left( x + y")).toBe(false);
    });

    it("detects raw file blob keys and base64 PDF data URIs", () => {
      expect(containsRawSourceBlob({ title: "clean", nested: [{ ok: 1 }] })).toBe(false);
      expect(containsRawSourceBlob({ rawPdf: "JVBERi0xLjQK..." })).toBe(true);
      expect(containsRawSourceBlob({ nested: { fileBuffer: "abc" } })).toBe(true);
      expect(containsRawSourceBlob({ sourceBlob: {} })).toBe(true);
      expect(containsRawSourceBlob({ base64File: "xyz" })).toBe(true);
      expect(containsRawSourceBlob({ rawFile: "xyz" })).toBe(true);
      expect(containsRawSourceBlob({ pdfBase64: "xyz" })).toBe(true);
      expect(containsRawSourceBlob({ fileBytes: [1, 2, 3] })).toBe(true);
      expect(
        containsRawSourceBlob({
          notes: "embedded data:application/pdf;base64,JVBERi0xLjQ=",
        }),
      ).toBe(true);
    });
  });

  describe("Deterministic PII scanner & scrubber", () => {
    it("scrubs emails, VN/US/international phones, and student IDs while preserving LaTeX, course codes, years, and currency", () => {
      const input = [
        "Lecturer email: prof.nguyen@ueh.edu.vn or ta_finance@gmail.com.",
        "Call 0901234567, +84 90 123 4567, 028 3822 1234, (415) 555-0192, or 415-555-0192.",
        "Student records: MSSV: 21520123, Student ID: K214061234, SID: 901234567.",
        "Keep FIN 301, 2026, $1,000, \\Sigma_{i=1}^{n}, and \\frac{D_1}{r - g} intact.",
      ].join(" ");

      const res = scrubPiiText(input);

      expect(res.redactionsCount).toBe(10);
      expect(res.text).not.toContain("prof.nguyen@ueh.edu.vn");
      expect(res.text).not.toContain("ta_finance@gmail.com");
      expect(res.text).not.toContain("0901234567");
      expect(res.text).not.toContain("+84 90 123 4567");
      expect(res.text).not.toContain("028 3822 1234");
      expect(res.text).not.toContain("(415) 555-0192");
      expect(res.text).not.toContain("415-555-0192");
      expect(res.text).not.toContain("21520123");
      expect(res.text).not.toContain("K214061234");
      expect(res.text).not.toContain("901234567");

      // Preserved tokens
      expect(res.text).toContain("FIN 301");
      expect(res.text).toContain("2026");
      expect(res.text).toContain("$1,000");
      expect(res.text).toContain("\\Sigma_{i=1}^{n}");
      expect(res.text).toContain("\\frac{D_1}{r - g}");
    });

    it("scrubs PII across handoutNights and studyPack without mutating inputs", () => {
      const nights = makeHandoutNights(THREE_VALID_FORMULAS, {
        originalFileName: "MSSV_21520123_slides.pdf",
        executiveSummary: "Contact student@uni.edu.vn or 0912345678 for FIN 301 ($1,000).",
      });
      const pack = makeStudyPack(MIN_VAULT_QUESTIONS);
      pack.questions[0].question =
        "Student ID: 20249988 asks: in FIN 301 (2026), what is PV of $1,000?";

      const result = scrubHandoutNightsAndPack(nights, pack);
      expect(result.piiRedactionsCount).toBe(4);
      expect(result.scrubbedHandoutNights[0].executiveSummary).not.toContain("student@uni.edu.vn");
      expect(result.scrubbedHandoutNights[0].executiveSummary).not.toContain("0912345678");
      expect(result.scrubbedHandoutNights[0].executiveSummary).toContain("FIN 301 ($1,000)");
      expect(result.scrubbedStudyPack.questions[0].question).toContain("FIN 301 (2026), what is PV of $1,000?");
      expect(result.scrubbedStudyPack.questions[0].question).not.toContain("20249988");

      // Original objects remain unmutated
      expect(nights[0].executiveSummary).toContain("student@uni.edu.vn");
    });
  });

  describe("evaluateVaultModerationGate rejection & approval rules", () => {
    it("rejects kits with fewer than 3 verified formulas", () => {
      const result = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights(THREE_VALID_FORMULAS.slice(0, MIN_VAULT_VERIFIED_FORMULAS - 1)),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
      });

      expect(result.approved).toBe(false);
      expect(result.verifiedFormulaCount).toBe(2);
      expect(result.reasons).toContain("INSUFFICIENT_VERIFIED_FORMULAS");
    });

    it("rejects kits with fewer than 10 validated questions", () => {
      const result = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights(THREE_VALID_FORMULAS),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS - 1),
      });

      expect(result.approved).toBe(false);
      expect(result.questionCount).toBe(9);
      expect(result.reasons).toContain("INSUFFICIENT_QUESTIONS");
    });

    it("rejects kits containing malformed LaTeX", () => {
      const result = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights([
          ...THREE_VALID_FORMULAS,
          { latex: "\\frac{D_1}{" },
        ]),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
      });

      expect(result.approved).toBe(false);
      expect(result.reasons).toContain("MALFORMED_LATEX");
    });

    it("rejects kits containing contradicted formulas or non-empty internal review error fields", () => {
      const contradicted = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights([
          ...THREE_VALID_FORMULAS,
          { latex: "E = mc^2", status: "contradicted" },
        ]),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
      });
      expect(contradicted.approved).toBe(false);
      expect(contradicted.reasons).toContain("CONTRADICTED_FORMULA");

      const reviewErr = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights([
          ...THREE_VALID_FORMULAS,
          {
            latex: "R = R_f + \\beta (R_m - R_f)",
            status: "verified",
            reviewReason: "Mismatch with slide 12 exponent",
          },
        ]),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
      });
      expect(reviewErr.approved).toBe(false);
      expect(reviewErr.reasons).toContain("FORMULA_REVIEW_ERROR");
    });

    it("rejects kits containing raw file blobs or PDF data URIs", () => {
      const withKey = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights(THREE_VALID_FORMULAS),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
        rawPdf: "JVBERi0xLjQK",
      });
      expect(withKey.approved).toBe(false);
      expect(withKey.reasons).toContain("RAW_SOURCE_BLOB_DETECTED");

      const withDataUri = evaluateVaultModerationGate({
        handoutNights: makeHandoutNights(THREE_VALID_FORMULAS, {
          executiveSummary: "data:application/pdf;base64,JVBERi0xLjQ=",
        }),
        studyPack: makeStudyPack(MIN_VAULT_QUESTIONS),
      });
      expect(withDataUri.approved).toBe(false);
      expect(withDataUri.reasons).toContain("RAW_SOURCE_BLOB_DETECTED");
    });
  });

  describe("Vault publish approval, idempotent reward, and 30-day cap", () => {
    it("enforces 30-day cap of 2 rewards and idempotency per (userId, kitId)", async () => {
      const t0 = Date.UTC(2027, 0, 1, 12, 0, 0);

      const r1 = await claimVaultPublishReward("user-1", "kit-1", t0);
      expect(r1).toEqual({
        bonusGranted: true,
        rewardsUsedInWindow: 1,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      });

      // Same (user, kit) must be idempotent and not consume a second slot
      const r1Repeat = await claimVaultPublishReward("user-1", "kit-1", t0 + 1000);
      expect(r1Repeat).toEqual({
        bonusGranted: false,
        rewardsUsedInWindow: 1,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      });

      const r2 = await claimVaultPublishReward("user-1", "kit-2", t0 + 2000);
      expect(r2).toEqual({
        bonusGranted: true,
        rewardsUsedInWindow: 2,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      });

      // 3rd kit within 30-day window is capped
      const r3 = await claimVaultPublishReward("user-1", "kit-3", t0 + 3000);
      expect(r3).toEqual({
        bonusGranted: false,
        rewardsUsedInWindow: 2,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      });

      // After 30 days, window rolls over
      const r4 = await claimVaultPublishReward(
        "user-1",
        "kit-4",
        t0 + VAULT_REWARD_WINDOW_MS + 60_000,
      );
      expect(r4).toEqual({
        bonusGranted: true,
        rewardsUsedInWindow: 1,
        maxRewardsPerWindow: MAX_VAULT_REWARDS_PER_30_DAYS,
      });
    });

    it("publishes an approved kit to vault_public, scrubs PII, and avoids re-granting reward on republish", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Corporate Finance Mastery",
          language: "en",
          handoutNights: makeHandoutNights(THREE_VALID_FORMULAS, {
            executiveSummary: "Prepared by ta@ueh.edu.vn (0901234567) for FIN 301.",
          }),
          studyPack: makeStudyPack(MIN_VAULT_QUESTIONS, "fin"),
        },
        null,
      );

      const res = await postPublishVaultRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/publish-vault`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            schoolSlug: "ueh",
            courseCode: "FIN 301",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );

      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.slug).toBe(slug);
      expect(body.visibility).toBe("vault_public");
      expect(body.piiRedactionsCount).toBe(2);
      expect(JSON.stringify(body)).not.toContain("cogsSpentUsd");
      expect(JSON.stringify(body)).not.toContain("Usd");

      const updated = await getKitBySlug(slug);
      expect(updated?.visibility).toBe("vault_public");
      expect(updated?.schoolSlug).toBe("ueh");
      expect(updated?.courseCode).toBe("FIN 301");
      expect(updated?.handoutNights[0].executiveSummary).not.toContain("ta@ueh.edu.vn");
      expect(updated?.handoutNights[0].executiveSummary).not.toContain("0901234567");
      expect(updated?.handoutNights[0].executiveSummary).toContain("FIN 301");
    });

    it("grants reward once on first publish for an authenticated owner and never leaks USD figures", async () => {
      const k1 = await createCourseKit(
        {
          title: "Owner Kit One",
          language: "en",
          handoutNights: makeHandoutNights(THREE_VALID_FORMULAS),
          studyPack: makeStudyPack(MIN_VAULT_QUESTIONS, "k1"),
        },
        "owner-123",
      );

      const first = await requestVaultPublish(
        k1.slug,
        { schoolSlug: "ueh", courseCode: "FIN 301" },
        "owner-123",
      );
      expect(first.visibility).toBe("vault_public");
      expect(first.reward).toEqual({
        bonusGranted: true,
        rewardsUsedInWindow: 1,
        maxRewardsPerWindow: 2,
      });

      // Republishing already vault_public kit must not grant another bonus
      const second = await requestVaultPublish(
        k1.slug,
        { schoolSlug: "ueh", courseCode: "FIN 301" },
        "owner-123",
      );
      expect(second.reward).toEqual({
        bonusGranted: false,
        rewardsUsedInWindow: 1,
        maxRewardsPerWindow: 2,
      });

      // Non-owner must get 403
      await expect(
        requestVaultPublish(
          k1.slug,
          { schoolSlug: "ueh", courseCode: "FIN 301" },
          "other-user",
        ),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
        status: 403,
      } satisfies Partial<KitServiceError>);
    });

    it("returns 422 VAULT_QUALITY_GATE_FAILED with reasons when route receives an under-threshold kit", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Too Short Kit",
          language: "en",
          handoutNights: makeHandoutNights(THREE_VALID_FORMULAS.slice(0, 1)),
          studyPack: makeStudyPack(2, "short"),
        },
        null,
      );

      const res = await postPublishVaultRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/publish-vault`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            schoolSlug: "ueh",
            courseCode: "FIN 301",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );

      expect(res.status).toBe(422);
      const body = await res.json();
      expect(body.error).toBe("VAULT_QUALITY_GATE_FAILED");
      expect(body.reasons).toContain("INSUFFICIENT_VERIFIED_FORMULAS");
      expect(body.reasons).toContain("INSUFFICIENT_QUESTIONS");

      const stillUnlisted = await getKitBySlug(slug);
      expect(stillUnlisted?.visibility).toBe("unlisted");
    });
  });

  describe("POST /api/kits/[slug]/report", () => {
    it("enforces origin guard, validation, 413 payload guard, 404, and 201 intake", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Reportable Kit",
          language: "en",
          handoutNights: makeHandoutNights(THREE_VALID_FORMULAS),
          studyPack: makeStudyPack(MIN_VAULT_QUESTIONS, "rep"),
        },
        null,
      );

      // 403 cross-origin
      const res403 = await postKitReportRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/report`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "https://evil.example",
          },
          body: JSON.stringify({ reason: "spam" }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(res403.status).toBe(403);

      // 413 oversized payload (> 16 KB)
      const res413 = await postKitReportRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/report`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            reason: "copyright",
            details: "x".repeat(17 * 1024),
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(res413.status).toBe(413);
      expect(await res413.json()).toEqual({ error: "PAYLOAD_TOO_LARGE" });

      // 400 strict Zod validation failure
      const res400 = await postKitReportRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/report`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            reason: "copyright",
            unexpectedField: "nope",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(res400.status).toBe(400);
      expect(await res400.json()).toEqual({ error: "VALIDATION_ERROR" });

      // 404 unknown kit
      const res404 = await postKitReportRoute(
        new Request("http://localhost:3000/api/kits/missing-kit-slug-999/report", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({ reason: "pii_leak" }),
        }),
        { params: Promise.resolve({ slug: "missing-kit-slug-999" }) },
      );
      expect(res404.status).toBe(404);
      expect(await res404.json()).toEqual({ error: "KIT_NOT_FOUND" });

      // 201 valid report
      const res201 = await postKitReportRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/report`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            reason: "copyright",
            details: "Slide deck belongs to Prof. Tran.",
            reporterRole: "lecturer",
            contact: "lecturer@ueh.edu.vn",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(res201.status).toBe(201);
      const body201 = await res201.json();
      expect(body201.ok).toBe(true);
      expect(body201.status).toBe("received");
      expect(typeof body201.reportId).toBe("string");

      const stored = getKitTakedownReportsForTests();
      expect(stored).toHaveLength(1);
      expect(stored[0].slug).toBe(slug);
      expect(stored[0].reason).toBe("copyright");
      expect(stored[0].reporterRole).toBe("lecturer");
    });
  });
});
