import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  FEATURED_SAMPLE_KITS,
  FEATURED_SAMPLE_SUMMARIES,
  KIT_REFERRAL_TARGET,
  MAX_KIT_PAYLOAD_BYTES,
  computePercentileFromHistogram,
  countVerifiedFormulas,
  createCourseKit,
  generateKitSlug,
  getKitBySlug,
  getReferralProgress,
  hashVisitorIdentity,
  recordKitAttemptAndReferral,
  resetInMemoryKitStoreForTests,
  sanitizeHandoutNights,
} from "@/lib/kits/kit-service";
import { studyPackSchema, type StudyPack } from "@/lib/schemas/question";
import type { ClutchNote } from "@/lib/schemas/notes";
import {
  GET as getKitsRoute,
  POST as postKitsRoute,
} from "@/app/api/kits/route";
import { GET as getKitBySlugRoute } from "@/app/api/kits/[slug]/route";
import { POST as postKitAttemptRoute } from "@/app/api/kits/[slug]/attempt/route";
import { POST as postPublishVaultRoute } from "@/app/api/kits/[slug]/publish-vault/route";

function makeValidStudyPack(idSuffix = "1"): StudyPack {
  return {
    id: `pack-test-${idSuffix}`,
    title: "Corporate Finance Drills",
    subtitle: "2 test questions",
    questions: [
      {
        id: `q1-${idSuffix}`,
        question: "What is NPV if PV of inflows is $120 and initial cost is $100?",
        options: ["$10", "$20", "$100", "$220"],
        correctIndex: 1,
        explanation: "NPV = PV - Cost = 120 - 100 = $20.",
        conceptVariant: {
          question: "When should an independent project be accepted under NPV?",
          options: [
            "When NPV < 0",
            "When NPV > 0",
            "When payback > 5 years",
            "When sunk cost > 0",
          ],
          correctIndex: 1,
          explanation: "Positive NPV projects add value to the firm.",
        },
      },
    ],
    metadata: {
      [`q1-${idSuffix}`]: {
        topic: "NPV",
        chapter: "Capital Budgeting",
        citation: "Slide 4",
        rule: "Accept independent projects with NPV > 0.",
      },
    },
  };
}

function makeNoisyClutchNote(): ClutchNote & Record<string, unknown> {
  return {
    id: "night-1",
    title: "NIGHT 1: CAPITAL BUDGETING",
    subject: "Corporate Finance",
    createdAt: "2027-01-01T00:00:00.000Z",
    originalFileName: "slides.pdf",
    originalSlideCount: 20,
    estimatedDistilledPages: 2,
    noiseReductionRate: 85,
    executiveSummary: "NPV and IRR fundamentals.",
    sections: [
      {
        id: "sec-a",
        letter: "A",
        titleVi: "A. NPV",
        titleEn: "Net Present Value",
        overview: "",
        bulletPoints: ["Discount cash flows at WACC"],
        groundedBullets: [
          {
            text: "Include opportunity costs",
            slide: 4,
            evidence: "Opportunity costs matter",
            status: "needs_review",
            reviewReason: "Flagged internally",
          },
        ],
        formulas: [
          {
            name: "NPV",
            latex: "\\text{NPV} = -CF_0 + \\sum_{t=1}^T \\frac{CF_t}{(1+r)^t}",
            variables: [],
            status: "verified",
            slide: 4,
          },
          {
            name: "Unverified Check",
            latex: "r_{adj} = r + 0.01",
            variables: [],
            status: "needs_review",
            reviewReason: "Internal QA review note",
            slide: 5,
          },
        ],
        subSections: [
          {
            heading: "CASE 1: Perpetuity",
            bulletPoints: ["Constant cash flow forever"],
            formulas: [
              {
                name: "Perpetuity",
                latex: "PV = \\frac{C}{r}",
                variables: [],
                status: "derived",
                derivedFrom: ["F1"],
                slide: 6,
              },
            ],
          },
        ],
        keyTakeaways: null,
        sourceSlides: [4, 5, 6],
      },
    ],
    formulaLedger: [
      {
        id: "F1",
        slide: 4,
        raw: "NPV = ...",
        latex: "\\text{NPV} = -CF_0 + \\sum_{t=1}^T \\frac{CF_t}{(1+r)^t}",
        origin: "text",
        variables: [],
      },
    ],
    omitted: [{ formulaId: "F2", reason: "duplicate" }],
    verification: {
      status: "marked",
      repairAttempted: false,
      coverageRatio: 1,
      totalLedgerFormulas: 1,
      placedFormulaIds: ["F1"],
      uncapturedFormulaIds: [],
      unsupportedClaimsRemoved: 0,
      needsReviewCount: 1,
      contradictedFormulaCount: 0,
      evidenceMatchRatio: 1,
      numberGroundingPassed: true,
      ungroundedNumbers: [],
      symbolGroundingPassed: true,
      ungroundedSymbols: [],
      claimVerdicts: [],
      formulaResults: [],
      divergenceNotices: [],
      warnings: ["internal-only"],
    },
    rawPdf: "JVBERi0xLjQK...",
    fileBuffer: "secret-buffer",
    sourceBlob: "blob://secret",
    base64File: "AAAA",
  };
}

describe("Course Kits service & API routes", () => {
  beforeEach(() => {
    resetInMemoryKitStoreForTests();
  });

  describe("toPublishedHandout & sanitizeHandoutNights", () => {
    it("strips formulaLedger, verification, omitted, noisy statuses, and raw file blobs", () => {
      const noisy = makeNoisyClutchNote();
      const [sanitized] = sanitizeHandoutNights([noisy]);

      const serialized = JSON.stringify(sanitized);
      expect(serialized).not.toContain("formulaLedger");
      expect(serialized).not.toContain("verification");
      expect(serialized).not.toContain("omitted");
      expect(serialized).not.toContain("rawPdf");
      expect(serialized).not.toContain("fileBuffer");
      expect(serialized).not.toContain("sourceBlob");
      expect(serialized).not.toContain("base64File");
      expect(serialized).not.toContain("needs_review");
      expect(serialized).not.toContain("Internal QA review note");

      expect(sanitized.sections[0].formulas[0].status).toBe("verified");
      expect(sanitized.sections[0].formulas[1].status).toBeUndefined();
      expect(sanitized.sections[0].formulas[1].reviewReason).toBeUndefined();
      expect(sanitized.sections[0].groundedBullets?.[0].status).toBeUndefined();
      expect(countVerifiedFormulas([sanitized])).toBe(3);
    });
  });

  describe("computePercentileFromHistogram", () => {
    it("handles empty histograms gracefully", () => {
      expect(computePercentileFromHistogram([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 85)).toEqual({
        attemptCount: 0,
        percentileRank: 50,
        topPercent: 50,
      });
    });

    it("computes O(1) midpoint percentile rank and clamped topPercent", () => {
      // 9 attempts strictly below 90s, 1 attempt in 90-100 bucket
      const hist = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
      const high = computePercentileFromHistogram(hist, 95);
      expect(high.attemptCount).toBe(10);
      expect(high.percentileRank).toBe(95);
      expect(high.topPercent).toBe(5);

      const low = computePercentileFromHistogram(hist, 5);
      expect(low.attemptCount).toBe(10);
      expect(low.percentileRank).toBe(5);
      expect(low.topPercent).toBe(95);

      // Clamping out-of-range scores and topPercent >= 1
      const top1Hist = new Array(10).fill(0);
      top1Hist[0] = 99;
      top1Hist[9] = 1;
      const clampedHigh = computePercentileFromHistogram(top1Hist, 150);
      expect(clampedHigh.percentileRank).toBe(100);
      expect(clampedHigh.topPercent).toBe(1);

      const clampedLow = computePercentileFromHistogram(top1Hist, -20);
      expect(clampedLow.percentileRank).toBe(50);
      expect(clampedLow.topPercent).toBe(50);
    });
  });

  describe("Featured Sample Kits", () => {
    it("ships 4 complete quantitative sample kits with valid study packs and verified formulas", () => {
      expect(FEATURED_SAMPLE_KITS).toHaveLength(4);
      expect(FEATURED_SAMPLE_SUMMARIES).toHaveLength(4);

      const slugs = FEATURED_SAMPLE_KITS.map((k) => k.slug);
      expect(slugs).toEqual([
        "corporate-finance-sample",
        "microeconomics-sample",
        "financial-accounting-sample",
        "applied-statistics-sample",
      ]);

      for (const kit of FEATURED_SAMPLE_KITS) {
        const parsedPack = studyPackSchema.parse(kit.studyPack);
        expect(parsedPack.questions.length).toBeGreaterThanOrEqual(6);
        expect(kit.handoutNights.length).toBeGreaterThanOrEqual(2);
        expect(kit.verifiedFormulaCount).toBeGreaterThan(0);
        expect(kit.isFeaturedSample).toBe(true);
        expect(kit.visibility).toBe("vault_public");
      }
    });
  });

  describe("Slug generation & identity hashing", () => {
    it("generates URL-safe lowercase slugs with random suffix", () => {
      const slug = generateKitSlug("Tài Chính Doanh Nghiệp — Chương 9!");
      expect(slug).toMatch(/^tai-chinh-doanh-nghiep-chuong-9-[a-f0-9]{6}$/);
    });

    it("hashes visitor identities deterministically with salt", () => {
      const h1 = hashVisitorIdentity("visitor-abc");
      const h2 = hashVisitorIdentity("visitor-abc");
      const h3 = hashVisitorIdentity("visitor-xyz");
      expect(h1).toBe(h2);
      expect(h1).not.toBe(h3);
      expect(h1).toMatch(/^[a-f0-9]{64}$/);
    });
  });

  describe("Referral protection, deduplication, and 2-visitor unlock", () => {
    it("blocks self-referral attempts (ref === visitorId and owner attempting own kit)", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Corporate Finance Final",
          language: "en",
          handoutNights: [makeNoisyClutchNote()],
          studyPack: makeValidStudyPack("ref-block"),
        },
        "owner-user-1",
      );

      // 1. Same ref and visitorId
      const selfAttempt1 = await recordKitAttemptAndReferral(
        slug,
        { scorePct: 80, ref: "sharer-1", visitorId: "sharer-1" },
        null,
      );
      expect(selfAttempt1.attemptCount).toBe(1);
      expect(selfAttempt1.referralProgress).toEqual({
        uniqueReferrals: 0,
        target: KIT_REFERRAL_TARGET,
        unlocked: false,
      });

      // 2. Owner attempting their own kit
      const ownerAttempt = await recordKitAttemptAndReferral(
        slug,
        { scorePct: 90, ref: "owner-user-1", visitorId: "different-device" },
        "owner-user-1",
      );
      expect(ownerAttempt.attemptCount).toBe(2);
      expect(ownerAttempt.referralProgress?.uniqueReferrals).toBe(0);
      expect(ownerAttempt.referralProgress?.unlocked).toBe(false);

      // 3. Authenticated caller matching ref
      const selfAuthAttempt = await recordKitAttemptAndReferral(
        slug,
        { scorePct: 85, ref: "sharer-2", visitorId: "anon-device-2" },
        "sharer-2",
      );
      expect(selfAuthAttempt.referralProgress?.uniqueReferrals).toBe(0);
    });

    it("deduplicates repeat visitors and unlocks qr_pdf_export at 2 unique visitors", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Econometrics Crash Kit",
          language: "en",
          handoutNights: [makeNoisyClutchNote()],
          studyPack: makeValidStudyPack("dedup"),
        },
        "owner-abc",
      );

      // Visitor 1 attempt 1 -> 1/2
      const r1 = await recordKitAttemptAndReferral(slug, {
        scorePct: 72,
        ref: "owner-abc",
        visitorId: "friend-1",
      });
      expect(r1.referralProgress).toEqual({
        uniqueReferrals: 1,
        target: 2,
        unlocked: false,
      });

      // Visitor 1 attempt 2 (duplicate visitorId) -> still 1/2
      const r1Dup = await recordKitAttemptAndReferral(slug, {
        scorePct: 92,
        ref: "owner-abc",
        visitorId: "friend-1",
      });
      expect(r1Dup.attemptCount).toBe(2);
      expect(r1Dup.referralProgress).toEqual({
        uniqueReferrals: 1,
        target: 2,
        unlocked: false,
      });

      // Visitor 2 attempt 1 -> 2/2 unlocked!
      const r2 = await recordKitAttemptAndReferral(slug, {
        scorePct: 88,
        ref: "owner-abc",
        visitorId: "friend-2",
      });
      expect(r2.attemptCount).toBe(3);
      expect(r2.referralProgress).toEqual({
        uniqueReferrals: 2,
        target: 2,
        unlocked: true,
      });

      const progress = await getReferralProgress(slug, "owner-abc");
      expect(progress).toEqual({
        uniqueReferrals: 2,
        target: 2,
        unlocked: true,
      });
    });
  });

  describe("API route handlers", () => {
    it("GET /api/kits?featured=true returns 4 featured summaries with public cache headers", async () => {
      const req = new Request("http://localhost:3000/api/kits?featured=true");
      const res = await getKitsRoute(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("s-maxage=300");

      const data = await res.json();
      expect(data.kits).toHaveLength(4);
      expect(data.kits[0].slug).toBe("corporate-finance-sample");
    });

    it("POST /api/kits creates an unlisted sanitized kit and strips sensitive fields", async () => {
      const body = {
        title: "Corporate Finance Midterm",
        schoolSlug: "ueh",
        courseCode: "FIN 201",
        language: "en",
        examStylePreset: "calculation_heavy",
        handoutNights: [makeNoisyClutchNote()],
        studyPack: makeValidStudyPack("route"),
        hasPastExamCalibration: true,
      };

      const req = new Request("http://localhost:3000/api/kits", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(body),
      });

      const res = await postKitsRoute(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.slug).toMatch(/^corporate-finance-midterm-[a-f0-9]{6}$/);
      expect(json.url).toBe(`/kit/${json.slug}`);

      const rawJson = JSON.stringify(json);
      expect(rawJson).not.toContain("ownerUserId");
      expect(rawJson).not.toContain("cogsSpentUsd");
      expect(rawJson).not.toContain("formulaLedger");
      expect(rawJson).not.toContain("rawPdf");
      expect(rawJson).not.toContain("verification");
    });

    it("POST /api/kits returns 413 for oversized payloads (> 512KB) and 403 for bad cross-origin", async () => {
      const oversizedPayload = JSON.stringify({
        title: "Huge Kit",
        language: "en",
        handoutNights: [],
        studyPack: {
          ...makeValidStudyPack("big"),
          subtitle: "x".repeat(MAX_KIT_PAYLOAD_BYTES + 1024),
        },
      });

      const req413 = new Request("http://localhost:3000/api/kits", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: oversizedPayload,
      });
      const res413 = await postKitsRoute(req413);
      expect(res413.status).toBe(413);
      expect(await res413.json()).toEqual({ error: "PAYLOAD_TOO_LARGE" });

      const req403 = new Request("http://localhost:3000/api/kits", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        body: "{}",
      });
      const res403 = await postKitsRoute(req403);
      expect(res403.status).toBe(403);
    });

    it("POST /api/kits rejects invalid studyPack and prototype pollution keys", async () => {
      const badPack = {
        title: "Bad Pack",
        language: "en",
        handoutNights: [],
        studyPack: {
          id: "__proto__",
          title: "Bad",
          subtitle: "",
          questions: [
            {
              id: "q1",
              question: "Q?",
              options: ["A", "B", "C"], // invalid: 3 options instead of 4-tuple
              correctIndex: 0,
              explanation: "Exp",
              conceptVariant: {
                question: "Q2?",
                options: ["A", "B", "C", "D"],
                correctIndex: 0,
                explanation: "Exp",
              },
            },
          ],
          metadata: {},
        },
      };

      const req = new Request("http://localhost:3000/api/kits", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(badPack),
      });

      const res = await postKitsRoute(req);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "VALIDATION_ERROR" });
    });

    it("GET /api/kits/[slug] handles featured, unlisted, 404, and cache headers without leaking owner PII", async () => {
      // Featured sample kit -> public cache
      const resFeatured = await getKitBySlugRoute(
        new Request("http://localhost:3000/api/kits/corporate-finance-sample"),
        { params: Promise.resolve({ slug: "corporate-finance-sample" }) },
      );
      expect(resFeatured.status).toBe(200);
      expect(resFeatured.headers.get("cache-control")).toContain("s-maxage=300");

      // Create unlisted kit
      const { slug } = await createCourseKit(
        {
          title: "Unlisted Finance Kit",
          language: "en",
          handoutNights: [makeNoisyClutchNote()],
          studyPack: makeValidStudyPack("get-slug"),
        },
        "owner-secret-user-id",
      );

      const resUnlisted = await getKitBySlugRoute(
        new Request(`http://localhost:3000/api/kits/${slug}`),
        { params: Promise.resolve({ slug }) },
      );
      expect(resUnlisted.status).toBe(200);
      expect(resUnlisted.headers.get("cache-control")).toBe("private, no-store");
      const unlistedBody = await resUnlisted.json();
      expect(unlistedBody.kit.ownerUserId).toBeUndefined();

      // Mismatched sharer token should NOT receive referralProgress
      const resWrongToken = await getKitBySlugRoute(
        new Request(`http://localhost:3000/api/kits/${slug}?sharer=owner-secret-user-id`, {
          headers: { "x-kit-sharer-token": "wrong-token" },
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(resWrongToken.status).toBe(200);
      const wrongBody = await resWrongToken.json();
      expect(wrongBody.kit.referralProgress).toBeUndefined();

      // 404 on missing slug
      const res404 = await getKitBySlugRoute(
        new Request("http://localhost:3000/api/kits/non-existent-kit-123456"),
        { params: Promise.resolve({ slug: "non-existent-kit-123456" }) },
      );
      expect(res404.status).toBe(404);
      expect(await res404.json()).toEqual({ error: "KIT_NOT_FOUND" });
    });

    it("POST /api/kits/[slug]/attempt & /publish-vault work end-to-end", async () => {
      const { slug } = await createCourseKit(
        {
          title: "Stats Exam Prep",
          language: "en",
          handoutNights: [makeNoisyClutchNote()],
          studyPack: makeValidStudyPack("e2e-route"),
        },
        null,
      );

      const attempt1 = await postKitAttemptRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/attempt`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            scorePct: 84,
            ref: "sharer-xyz",
            visitorId: "visitor-a",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(attempt1.status).toBe(200);
      const attempt1Json = await attempt1.json();
      expect(attempt1Json.attemptCount).toBe(1);
      expect(attempt1Json.referralProgress).toEqual({
        uniqueReferrals: 1,
        target: 2,
        unlocked: false,
      });

      const attempt2 = await postKitAttemptRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/attempt`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            scorePct: 95,
            ref: "sharer-xyz",
            visitorId: "visitor-b",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(attempt2.status).toBe(200);
      const attempt2Json = await attempt2.json();
      expect(attempt2Json.attemptCount).toBe(2);
      expect(attempt2Json.referralProgress).toEqual({
        uniqueReferrals: 2,
        target: 2,
        unlocked: true,
      });

      const publishRes = await postPublishVaultRoute(
        new Request(`http://localhost:3000/api/kits/${slug}/publish-vault`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            schoolSlug: "ueh",
            courseCode: "STAT 210",
          }),
        }),
        { params: Promise.resolve({ slug }) },
      );
      expect(publishRes.status).toBe(422);
      const publishRejectedJson = await publishRes.json();
      expect(publishRejectedJson.error).toBe("VAULT_QUALITY_GATE_FAILED");
      expect(Array.isArray(publishRejectedJson.reasons)).toBe(true);

      const qualifiedQuestions = Array.from({ length: 10 }, (_, idx) => ({
        id: `vault-q-${idx + 1}`,
        question: `Sample statistics question ${idx + 1}?`,
        options: ["A", "B", "C", "D"] as [string, string, string, string],
        correctIndex: 0 as const,
        explanation: "Option A is correct.",
        conceptVariant: {
          question: `Concept check ${idx + 1}?`,
          options: ["A", "B", "C", "D"] as [string, string, string, string],
          correctIndex: 1 as const,
          explanation: "Option B is correct.",
        },
      }));
      const qualifiedMetadata = Object.fromEntries(
        qualifiedQuestions.map((q) => [
          q.id,
          {
            topic: "Inference",
            chapter: "STAT 210",
            citation: "Slide 1",
            rule: "Standardize via Z-score.",
          },
        ]),
      );

      const { slug: qualifiedSlug } = await createCourseKit(
        {
          title: "Qualified Stats Exam Prep",
          language: "en",
          handoutNights: [
            {
              id: "night-qualified-1",
              title: "NIGHT 1: STATS INFERENCE",
              subject: "Applied Statistics",
              createdAt: "2027-01-01T00:00:00.000Z",
              originalFileName: "stats_slides.pdf",
              originalSlideCount: 20,
              sections: [
                {
                  id: "sec-q-a",
                  letter: "A",
                  titleVi: "A. DISTRIBUTIONS",
                  titleEn: "Distributions",
                  overview: "",
                  bulletPoints: ["Z-scores and standard error"],
                  formulas: [
                    {
                      name: "Z-Score",
                      latex: "Z = \\frac{X - \\mu}{\\sigma}",
                      variables: [],
                      status: "verified",
                      slide: 4,
                    },
                    {
                      name: "Standard Error",
                      latex: "SE(\\bar{X}) = \\frac{\\sigma}{\\sqrt{n}}",
                      variables: [],
                      status: "verified",
                      slide: 5,
                    },
                    {
                      name: "Confidence Interval",
                      latex: "\\bar{X} \\pm z_{\\alpha/2} \\frac{\\sigma}{\\sqrt{n}}",
                      variables: [],
                      status: "verified",
                      slide: 6,
                    },
                  ],
                  subSections: [],
                  keyTakeaways: null,
                  sourceSlides: [4, 5, 6],
                },
              ],
            },
          ],
          studyPack: {
            id: "pack-qualified-e2e",
            title: "Applied Statistics Drills",
            subtitle: "10 exam questions",
            questions: qualifiedQuestions,
            metadata: qualifiedMetadata,
          },
        },
        null,
      );

      const qualifiedPublishRes = await postPublishVaultRoute(
        new Request(
          `http://localhost:3000/api/kits/${qualifiedSlug}/publish-vault`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: "http://localhost:3000",
            },
            body: JSON.stringify({
              schoolSlug: "ueh",
              courseCode: "STAT 210",
            }),
          },
        ),
        { params: Promise.resolve({ slug: qualifiedSlug }) },
      );
      expect(qualifiedPublishRes.status).toBe(200);
      const qualifiedPublishJson = await qualifiedPublishRes.json();
      expect(qualifiedPublishJson.slug).toBe(qualifiedSlug);
      expect(qualifiedPublishJson.visibility).toBe("vault_public");

      const updatedKit = await getKitBySlug(qualifiedSlug);
      expect(updatedKit?.visibility).toBe("vault_public");
      expect(updatedKit?.schoolSlug).toBe("ueh");
      expect(updatedKit?.courseCode).toBe("STAT 210");
    });
  });
});
