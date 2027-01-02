import { describe, expect, it } from "vitest";
import {
  questionBankSchema,
  questionMetadataSchema,
  questionSchema,
} from "@/lib/schemas/question";
import {
  examStylePresetSchema,
  ingestionOptionsSchema,
} from "@/lib/schemas/ingestion";
import {
  examYieldTierSchema,
  formulaLedgerEntrySchema,
  groundedBulletSchema,
  noteFormulaSchema,
} from "@/lib/schemas/notes";
import { buildParsedDocumentFromPreExtracted } from "@/lib/ingestion/read-pre-extracted";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_PDF_PAGES,
} from "@/lib/ingestion/limits";
import { mockMicroeconomics } from "@/data/mock-microeconomics";
describe("question contract", () => {
  it("provides five valid, unique microeconomics questions and variants", () => {
    expect(questionBankSchema.parse(mockMicroeconomics.questions)).toHaveLength(
      5,
    );
  });
  it("rejects a fifth option, missing variants, snake_case fields, and invalid answer indexes", () => {
    const q = mockMicroeconomics.questions[0];
    for (const invalid of [
      { ...q, options: [...q.options, "Extra"] },
      { ...q, conceptVariant: undefined },
      { ...q, correct_index: 1 },
      { ...q, correctIndex: 4 },
    ])
      expect(questionSchema.safeParse(invalid).success).toBe(false);
  });
  it("rejects empty banks and duplicate IDs", () => {
    expect(questionBankSchema.safeParse([]).success).toBe(false);
    expect(
      questionBankSchema.safeParse([
        mockMicroeconomics.questions[0],
        mockMicroeconomics.questions[0],
      ]).success,
    ).toBe(false);
  });
  it("rejects question strings >2000 chars, options >2000 chars, explanations >2000 chars, and IDs >200 chars (SA2-14)", () => {
    const q = mockMicroeconomics.questions[0];
    const longString = "a".repeat(2001);
    const longId = "i".repeat(201);

    expect(
      questionSchema.safeParse({ ...q, question: longString }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({
        ...q,
        options: [longString, q.options[1], q.options[2], q.options[3]],
      }).success,
    ).toBe(false);
    expect(
      questionSchema.safeParse({ ...q, explanation: longString }).success,
    ).toBe(false);
    expect(questionSchema.safeParse({ ...q, id: longId }).success).toBe(false);
    expect(
      questionSchema.safeParse({
        ...q,
        conceptVariant: { ...q.conceptVariant, question: longString },
      }).success,
    ).toBe(false);
  });

  it("preserves strict questionSchema invariance against unknown/metadata keys", () => {
    const q = mockMicroeconomics.questions[0];
    expect(
      questionSchema.safeParse({
        ...q,
        isPastExamClone: true,
      }).success,
    ).toBe(false);
  });
});

describe("questionMetadataSchema past-exam fields", () => {
  it("accepts optional isPastExamClone and sourceExamPattern within bounds", () => {
    const parsed = questionMetadataSchema.parse({
      topic: "WACC",
      chapter: "Ch. 14",
      citation: "Slide 12",
      rule: "After-tax cost of debt",
      isPastExamClone: true,
      sourceExamPattern: "Midterm 2024 Q3 — tax-shield adjustment",
    });
    expect(parsed.isPastExamClone).toBe(true);
    expect(parsed.sourceExamPattern).toBe(
      "Midterm 2024 Q3 — tax-shield adjustment",
    );
  });

  it("rejects sourceExamPattern longer than 500 characters", () => {
    expect(
      questionMetadataSchema.safeParse({
        sourceExamPattern: "x".repeat(501),
      }).success,
    ).toBe(false);
  });
});

describe("examStylePresetSchema & pastExamSources ingestion", () => {
  it("validates examStylePresetSchema values and ingestionOptionsSchema integration", () => {
    for (const preset of [
      "calculation_heavy",
      "conceptual_traps",
      "balanced_mixed",
    ]) {
      expect(examStylePresetSchema.parse(preset)).toBe(preset);
      expect(
        ingestionOptionsSchema.parse({ examStylePreset: preset })
          .examStylePreset,
      ).toBe(preset);
    }
    expect(examStylePresetSchema.safeParse("unknown_preset").success).toBe(
      false,
    );
  });

  it("attaches normalized non-empty pastExamSources and omits whitespace-only blocks", () => {
    const built = buildParsedDocumentFromPreExtracted(
      {
        fileName: "lecture.pdf",
        format: "pdf",
        sources: [
          {
            id: "slide-1",
            label: "Slide 1",
            text: "Net Present Value (NPV) discounts future cash flows to present value.",
          },
        ],
        pastExamSources: [
          { id: "exam-1", label: "Past Exam Q1", text: "   " },
          {
            id: "exam-2",
            label: "Past Exam Q2",
            text: "Compute NPV when WACC = 10% and initial outlay is $1,000.",
          },
        ],
      },
      { isMulti: false },
    );

    expect(built.document.pastExamSources).toEqual([
      {
        id: "exam-2",
        label: "Past Exam Q2",
        text: "Compute NPV when WACC = 10% and initial outlay is $1,000.",
      },
    ]);
  });

  it("rejects pastExamSources exceeding MAX_PDF_PAGES with 413 TOO_MANY_PAGES", () => {
    const pastExamSources = Array.from(
      { length: MAX_PDF_PAGES + 1 },
      (_, i) => ({
        id: `exam-${i + 1}`,
        label: `Exam ${i + 1}`,
        text: "Sample past exam question.",
      }),
    );

    let thrown: unknown;
    try {
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "lecture.pdf",
          format: "pdf",
          sources: [
            {
              id: "slide-1",
              label: "Slide 1",
              text: "Net Present Value (NPV) discounts future cash flows to present value.",
            },
          ],
          pastExamSources,
        },
        { isMulti: false },
      );
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toMatchObject({ status: 413, code: "TOO_MANY_PAGES" });
  });

  it("rejects combined sources + pastExamSources exceeding MAX_EXTRACTED_CHARACTERS with 413 TOO_MUCH_TEXT", () => {
    const lectureText = "a".repeat(MAX_EXTRACTED_CHARACTERS - 100);
    const examText = "b".repeat(200);

    let thrown: unknown;
    try {
      buildParsedDocumentFromPreExtracted(
        {
          fileName: "lecture.pdf",
          format: "pdf",
          sources: [{ id: "slide-1", label: "Slide 1", text: lectureText }],
          pastExamSources: [
            { id: "exam-1", label: "Exam 1", text: examText },
          ],
        },
        { isMulti: false },
      );
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toMatchObject({ status: 413, code: "TOO_MUCH_TEXT" });
  });
});

describe("examYieldTierSchema & notes calibration fields", () => {
  it("validates High-Yield calibration fields on ledger, grounded bullet, and note formula schemas", () => {
    expect(examYieldTierSchema.parse("high")).toBe("high");
    expect(examYieldTierSchema.parse("medium")).toBe("medium");
    expect(examYieldTierSchema.parse("standard")).toBe("standard");
    expect(examYieldTierSchema.safeParse("critical").success).toBe(false);

    const ledger = formulaLedgerEntrySchema.parse({
      id: "F1",
      slide: 3,
      raw: "NPV = sum CF_t / (1+r)^t",
      latex: "NPV = \\sum \\frac{CF_t}{(1+r)^t}",
      origin: "text",
      pastExamHitCount: 4,
      examYieldTier: "high",
      examTrapNote: "Do not forget to subtract initial outlay CF_0.",
    });
    expect(ledger.examYieldTier).toBe("high");

    const bullet = groundedBulletSchema.parse({
      text: "Accept projects when NPV > 0.",
      slide: 3,
      evidence: "Accept if NPV > 0",
      pastExamHitCount: 2,
      examYieldTier: "medium",
      examTrapNote: "Watch out for mutually exclusive projects.",
    });
    expect(bullet.pastExamHitCount).toBe(2);

    const formula = noteFormulaSchema.parse({
      latex: "P_0 = \\frac{D_1}{R - g}",
      pastExamHitCount: 50,
      examYieldTier: "high",
      examTrapNote: "Requires g < R.",
    });
    expect(formula.pastExamHitCount).toBe(50);

    expect(
      noteFormulaSchema.safeParse({
        latex: "P_0 = D_1 / (R - g)",
        pastExamHitCount: 51,
      }).success,
    ).toBe(false);
    expect(
      noteFormulaSchema.safeParse({
        latex: "P_0 = D_1 / (R - g)",
        examTrapNote: "x".repeat(301),
      }).success,
    ).toBe(false);
  });
});
