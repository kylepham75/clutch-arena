import { describe, it, expect } from "vitest";
import {
  QUIZ_CI_THRESHOLDS,
  QUIZ_GOLDEN_DECKS,
  evaluateQuizGoldenDeck,
  evaluateQuizGoldenSuite,
  type QuizGoldenDeckDefinition,
} from "@/lib/ai/eval/quiz-golden-eval";

function findDeck(id: string): QuizGoldenDeckDefinition {
  const deck = QUIZ_GOLDEN_DECKS.find((d) => d.id === id);
  if (!deck) {
    throw new Error(`Missing expected golden quiz deck "${id}".`);
  }
  return deck;
}

describe("QUIZ_GOLDEN_DECKS", () => {
  it("contains 3 rich academic decks with unique IDs and expected properties", () => {
    expect(QUIZ_GOLDEN_DECKS).toHaveLength(3);

    const ids = QUIZ_GOLDEN_DECKS.map((d) => d.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids).toEqual([
      "quiz-corp-fin-conceptual",
      "quiz-quant-npv-capm",
      "quiz-vn-economics",
    ]);

    const quantDeck = findDeck("quiz-quant-npv-capm");
    expect(quantDeck.language).toBe("en");
    expect(quantDeck.expectsFinanceSolver).toBe(true);
    expect(quantDeck.document.sources.length).toBeGreaterThanOrEqual(3);

    const vnDeck = findDeck("quiz-vn-economics");
    expect(vnDeck.language).toBe("vi");
    const vnCombinedText = vnDeck.document.sources
      .map((s) => s.text)
      .join(" ");
    expect(/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(vnCombinedText)).toBe(true);

    for (const deck of QUIZ_GOLDEN_DECKS) {
      expect(deck.document.sources.length).toBeGreaterThan(0);
      expect(deck.document.characterCount).toBeGreaterThan(200);
      expect(deck.questionCount).toBeGreaterThan(0);
    }
  });
});

describe("evaluateQuizGoldenDeck", () => {
  it("passes when all 4 CI thresholds are satisfied", () => {
    const deck = findDeck("quiz-quant-npv-capm");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 5,
      requestedCount: 5,
      droppedCount: 1,
      generatedCount: 6,
      verifierDisagreementCount: 1,
      verifierEvaluatedCount: 5,
      financeSolverMismatchCount: 0,
      financeSolverEvaluatedCount: 4,
      costUsd: 0.0125,
      latencyMs: 2400,
      servedGeneratorModel: "google/gemini-3.6-flash",
      servedVerifierModel: "openai/gpt-5-nano",
    });

    expect(result.passed).toBe(true);
    expect(result.deliveryRatio).toBe(1.0);
    expect(result.dropRate).toBeCloseTo(1 / 6, 4);
    expect(result.verifierDisagreementRate).toBe(0.2);
    expect(result.financeSolverMismatchRate).toBe(0);
    expect(result.violations).toEqual([]);
    expect(result.servedGeneratorModel).toBe("google/gemini-3.6-flash");
    expect(result.servedVerifierModel).toBe("openai/gpt-5-nano");
  });

  it("fails when delivery ratio is below MIN_DELIVERY_RATIO", () => {
    const deck = findDeck("quiz-corp-fin-conceptual");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 3,
      requestedCount: 5,
      costUsd: 0.005,
      latencyMs: 1200,
    });

    expect(result.passed).toBe(false);
    expect(result.deliveryRatio).toBe(0.6);
    expect(result.deliveryRatio).toBeLessThan(
      QUIZ_CI_THRESHOLDS.MIN_DELIVERY_RATIO,
    );
    expect(result.violations.some((v) => /delivery ratio/i.test(v))).toBe(true);
  });

  it("fails when drop rate exceeds MAX_DROP_RATE", () => {
    const deck = findDeck("quiz-corp-fin-conceptual");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 4,
      requestedCount: 5,
      droppedCount: 4,
      generatedCount: 8,
      costUsd: 0.008,
      latencyMs: 1500,
    });

    expect(result.passed).toBe(false);
    expect(result.dropRate).toBe(0.5);
    expect(result.dropRate).toBeGreaterThan(QUIZ_CI_THRESHOLDS.MAX_DROP_RATE);
    expect(result.violations.some((v) => /drop rate/i.test(v))).toBe(true);
  });

  it("fails when verifier disagreement rate exceeds MAX_VERIFIER_DISAGREEMENT_RATE", () => {
    const deck = findDeck("quiz-vn-economics");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 5,
      requestedCount: 5,
      verifierDisagreementCount: 2,
      verifierEvaluatedCount: 5,
      costUsd: 0.011,
      latencyMs: 1800,
    });

    expect(result.passed).toBe(false);
    expect(result.verifierDisagreementRate).toBe(0.4);
    expect(result.verifierDisagreementRate).toBeGreaterThan(
      QUIZ_CI_THRESHOLDS.MAX_VERIFIER_DISAGREEMENT_RATE,
    );
    expect(
      result.violations.some((v) => /verifier disagreement rate/i.test(v)),
    ).toBe(true);
  });

  it("fails when finance solver mismatch rate exceeds MAX_FINANCE_SOLVER_MISMATCH_RATE", () => {
    const deck = findDeck("quiz-quant-npv-capm");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 5,
      requestedCount: 5,
      financeSolverMismatchCount: 1,
      financeSolverEvaluatedCount: 5,
      costUsd: 0.014,
      latencyMs: 2100,
    });

    expect(result.passed).toBe(false);
    expect(result.financeSolverMismatchRate).toBe(0.2);
    expect(result.financeSolverMismatchRate).toBeGreaterThan(
      QUIZ_CI_THRESHOLDS.MAX_FINANCE_SOLVER_MISMATCH_RATE,
    );
    expect(
      result.violations.some((v) => /finance solver mismatch rate/i.test(v)),
    ).toBe(true);
  });

  it("fails when expectsFinanceSolver is true but financeSolverEvaluatedCount is 0", () => {
    const deck = findDeck("quiz-quant-npv-capm");
    const result = evaluateQuizGoldenDeck(deck, {
      deliveredCount: 5,
      requestedCount: 5,
      costUsd: 0.014,
      latencyMs: 2100,
    });

    expect(result.passed).toBe(false);
    expect(
      result.violations.some((v) => /financeSolverEvaluatedCount was 0/i.test(v)),
    ).toBe(true);
  });
});

describe("evaluateQuizGoldenSuite", () => {
  it("aggregates passing deck results accurately", () => {
    const d1 = findDeck("quiz-corp-fin-conceptual");
    const d2 = findDeck("quiz-quant-npv-capm");
    const d3 = findDeck("quiz-vn-economics");

    const r1 = evaluateQuizGoldenDeck(d1, {
      deliveredCount: 5,
      requestedCount: 5,
      droppedCount: 0,
      generatedCount: 5,
      verifierDisagreementCount: 0,
      verifierEvaluatedCount: 5,
      costUsd: 0.01,
      latencyMs: 1000,
    });
    const r2 = evaluateQuizGoldenDeck(d2, {
      deliveredCount: 4,
      requestedCount: 5,
      droppedCount: 1,
      generatedCount: 5,
      verifierDisagreementCount: 1,
      verifierEvaluatedCount: 5,
      financeSolverMismatchCount: 0,
      financeSolverEvaluatedCount: 4,
      costUsd: 0.02,
      latencyMs: 2500,
    });
    const r3 = evaluateQuizGoldenDeck(d3, {
      deliveredCount: 5,
      requestedCount: 5,
      droppedCount: 1,
      generatedCount: 6,
      verifierDisagreementCount: 1,
      verifierEvaluatedCount: 5,
      costUsd: 0.015,
      latencyMs: 1500,
    });

    const report = evaluateQuizGoldenSuite([r1, r2, r3]);

    expect(report.passed).toBe(true);
    expect(report.totalDecks).toBe(3);
    expect(report.passedDecks).toBe(3);
    expect(report.failedDecks).toBe(0);
    expect(report.totalCostUsd).toBe(0.045);
    expect(report.totalLatencyMs).toBe(5000);
    expect(report.averageDeliveryRatio).toBeCloseTo((1 + 0.8 + 1) / 3, 4);
    expect(report.violations).toEqual([]);
  });

  it("marks suite failed and aggregates violations when any deck fails", () => {
    const d1 = findDeck("quiz-corp-fin-conceptual");
    const d2 = findDeck("quiz-quant-npv-capm");

    const r1 = evaluateQuizGoldenDeck(d1, {
      deliveredCount: 5,
      requestedCount: 5,
      costUsd: 0.01,
      latencyMs: 1000,
    });
    const r2 = evaluateQuizGoldenDeck(d2, {
      deliveredCount: 2,
      requestedCount: 5,
      financeSolverMismatchCount: 1,
      financeSolverEvaluatedCount: 2,
      costUsd: 0.02,
      latencyMs: 2000,
    });

    const report = evaluateQuizGoldenSuite([r1, r2]);

    expect(report.passed).toBe(false);
    expect(report.totalDecks).toBe(2);
    expect(report.passedDecks).toBe(1);
    expect(report.failedDecks).toBe(1);
    expect(report.totalCostUsd).toBe(0.03);
    expect(report.totalLatencyMs).toBe(3000);
    expect(report.averageDeliveryRatio).toBe(0.7);
    expect(report.violations).toHaveLength(1);
    expect(report.violations[0]).toContain("[quiz-quant-npv-capm]");
  });
});
