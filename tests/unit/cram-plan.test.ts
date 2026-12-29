import { describe, expect, it, beforeEach } from "vitest";
import type { StudyPack, QuestionItem } from "@/lib/schemas/question";
import type { ConceptStats } from "@/lib/game/concept-mastery";
import {
  EXAM_GOAL_STORAGE_KEY,
  clearExamGoal,
  computeCramPlan,
  computeDaysUntilExam,
  computeExamReadiness,
  createMockFinalPack,
  readExamGoal,
  saveExamGoal,
} from "@/lib/game/cram-plan";

function makeQuestion(id: string, prompt: string): QuestionItem {
  return {
    id,
    question: prompt,
    options: ["Option A", "Option B", "Option C", "Option D"],
    correctIndex: 0,
    explanation: `Explanation for ${id}`,
    conceptVariant: {
      question: `Variant: ${prompt}`,
      options: ["Var A", "Var B", "Var C", "Var D"],
      correctIndex: 1,
      explanation: `Variant explanation for ${id}`,
    },
  };
}

function makePack(
  topics: Array<{ id: string; topic: string; chapter?: string }>,
): StudyPack {
  const metadata: StudyPack["metadata"] = {};
  const questions = topics.map((t) => {
    metadata[t.id] = {
      topic: t.topic,
      chapter: t.chapter ?? "Ch 1",
      citation: `Slide ${t.id}`,
      rule: `Rule for ${t.topic}`,
    };
    return makeQuestion(t.id, `Question on ${t.topic}?`);
  });
  return {
    id: "fin201-course",
    title: "Corporate Finance",
    subtitle: "Weeks 1–12",
    questions,
    metadata,
  };
}

function makeStats(
  topic: string,
  total: number,
  correct: number,
  history: boolean[],
): ConceptStats {
  return {
    topic,
    totalAttempts: total,
    correctAttempts: correct,
    consecutiveCorrect: history.at(-1) ? 2 : 0,
    lastAttemptedAt: "2026-12-29T00:00:00.000Z",
    history,
  };
}

describe("cram-plan engine", () => {
  const memoryStorage = new Map<string, string>();

  beforeEach(() => {
    memoryStorage.clear();
    const mockLocalStorage = {
      getItem: (key: string) => memoryStorage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memoryStorage.set(key, value);
      },
      removeItem: (key: string) => {
        memoryStorage.delete(key);
      },
    };
    Object.defineProperty(globalThis, "window", {
      value: { localStorage: mockLocalStorage },
      configurable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: mockLocalStorage,
      configurable: true,
    });
  });

  describe("computeDaysUntilExam", () => {
    it("returns exact remaining days, 0 for today/past, and null for empty/invalid", () => {
      const now = new Date(2026, 11, 29, 15, 0, 0); // 2026-12-29
      expect(computeDaysUntilExam("2027-01-01", now)).toBe(3);
      expect(computeDaysUntilExam("2026-12-29", now)).toBe(0);
      expect(computeDaysUntilExam("2026-12-20", now)).toBe(0);
      expect(computeDaysUntilExam("", now)).toBeNull();
      expect(computeDaysUntilExam(null, now)).toBeNull();
      expect(computeDaysUntilExam("2026-02-30", now)).toBeNull();
    });
  });

  describe("exam goal storage", () => {
    it("round-trips valid exam goals and clears cleanly", () => {
      expect(readExamGoal()).toBeNull();
      const saved = saveExamGoal({
        courseName: "FIN201 Corporate Finance",
        examDateIso: "2027-01-01",
        targetPassScore: 75,
        mockFinalBestScore: 82,
      });
      expect(saved.courseName).toBe("FIN201 Corporate Finance");
      expect(memoryStorage.has(EXAM_GOAL_STORAGE_KEY)).toBe(true);
      expect(readExamGoal()).toEqual(saved);

      clearExamGoal();
      expect(readExamGoal()).toBeNull();
    });

    it("returns null on corrupted stored JSON", () => {
      memoryStorage.set(EXAM_GOAL_STORAGE_KEY, "{not-valid-json");
      expect(readExamGoal()).toBeNull();
    });
  });

  describe("computeExamReadiness", () => {
    const pack = makePack([
      { id: "q1", topic: "NPV" },
      { id: "q2", topic: "IRR" },
      { id: "q3", topic: "WACC" },
      { id: "q4", topic: "CAPM" },
    ]);

    it("reports not_started when no topics have been attempted", () => {
      const r = computeExamReadiness(pack, {});
      expect(r.status).toBe("not_started");
      expect(r.readinessPct).toBe(0);
      expect(r.coveragePct).toBe(0);
      expect(r.masteryPct).toBe(0);
      expect(r.untestedCount).toBe(4);
      expect(r.guaranteeEligible).toBe(false);
    });

    it("reports at_risk and on_track accurately as concepts improve", () => {
      const atRisk = computeExamReadiness(pack, {
        npv: makeStats("NPV", 2, 0, [false, false]),
        irr: makeStats("IRR", 2, 1, [true, false]),
      });
      expect(atRisk.status).toBe("at_risk");
      expect(atRisk.weakCount).toBe(2);
      expect(atRisk.coveragePct).toBe(50);

      const onTrack = computeExamReadiness(pack, {
        npv: makeStats("NPV", 3, 3, [true, true, true]),
        irr: makeStats("IRR", 3, 3, [true, true, true]),
        wacc: makeStats("WACC", 2, 1, [false, true]),
        capm: makeStats("CAPM", 2, 1, [true, false]),
      });
      expect(onTrack.status).toBe("on_track");
      expect(onTrack.masteredCount).toBe(2);
      expect(onTrack.coveragePct).toBe(100);
      expect(onTrack.readinessPct).toBeGreaterThanOrEqual(50);
    });

    it("requires both >=80% readiness and passing Mock Final for guarantee eligibility", () => {
      const fullMastery = {
        npv: makeStats("NPV", 3, 3, [true, true, true]),
        irr: makeStats("IRR", 3, 3, [true, true, true]),
        wacc: makeStats("WACC", 3, 3, [true, true, true]),
        capm: makeStats("CAPM", 3, 3, [true, true, true]),
      };

      const withoutMock = computeExamReadiness(pack, fullMastery, {
        courseName: "FIN201",
        examDateIso: "2027-01-01",
        targetPassScore: 75,
        mockFinalBestScore: 60,
      });
      expect(withoutMock.status).toBe("exam_ready");
      expect(withoutMock.mockFinalPassed).toBe(false);
      expect(withoutMock.guaranteeEligible).toBe(false);

      const withMock = computeExamReadiness(pack, fullMastery, {
        courseName: "FIN201",
        examDateIso: "2027-01-01",
        targetPassScore: 75,
        mockFinalBestScore: 80,
      });
      expect(withMock.status).toBe("exam_ready");
      expect(withMock.mockFinalPassed).toBe(true);
      expect(withMock.guaranteeEligible).toBe(true);
    });

    it("ignores prototype-pollution topic keys safely", () => {
      const pollutedPack: StudyPack = {
        id: "polluted",
        title: "Polluted",
        subtitle: "Security test",
        questions: [
          makeQuestion("ok1", "Safe question"),
          makeQuestion("bad1", "Bad topic"),
          makeQuestion("__proto__", "Bad id"),
        ],
        metadata: {
          ok1: { topic: "NPV", chapter: "Ch 1", citation: "Slide 1", rule: "NPV rule" },
          bad1: { topic: "constructor", chapter: "Ch 1", citation: "Slide 2", rule: "Bad rule" },
          __proto__: { topic: "prototype", chapter: "Ch 1", citation: "Slide 3", rule: "Bad rule" },
        },
      };
      const r = computeExamReadiness(pollutedPack, {
        npv: makeStats("NPV", 2, 2, [true, true]),
      });
      expect(r.totalTopics).toBe(1);
      expect(r.masteredCount).toBe(1);
    });
  });

  describe("computeCramPlan", () => {
    const pack = makePack([
      { id: "q1", topic: "NPV" },
      { id: "q2", topic: "IRR" },
      { id: "q3", topic: "WACC" },
    ]);

    it("progresses from upload -> diagnostic -> weak spots -> mock final -> review cheat sheet", () => {
      const noPackPlan = computeCramPlan(null, {});
      expect(noPackPlan.activeStage).toBe("night1_triage");
      expect(noPackPlan.nextAction).toBe("upload");

      const night1Plan = computeCramPlan(pack, {
        npv: makeStats("NPV", 2, 2, [true, true]),
      });
      expect(night1Plan.activeStage).toBe("night1_triage");
      expect(night1Plan.nextAction).toBe("diagnostic_drill");
      expect(night1Plan.stages[0].status).toBe("current");
      expect(night1Plan.stages[1].status).toBe("upcoming");

      const night2Plan = computeCramPlan(pack, {
        npv: makeStats("NPV", 2, 2, [true, true]),
        irr: makeStats("IRR", 2, 2, [true, true]),
        wacc: makeStats("WACC", 2, 0, [false, false]),
      });
      expect(night2Plan.activeStage).toBe("night2_weak_spots");
      expect(night2Plan.nextAction).toBe("weak_spot_sprint");
      expect(night2Plan.weakTopics).toEqual(["WACC"]);
      expect(night2Plan.stages[0].status).toBe("done");
      expect(night2Plan.stages[1].status).toBe("current");

      const masteredStore = {
        npv: makeStats("NPV", 2, 2, [true, true]),
        irr: makeStats("IRR", 2, 2, [true, true]),
        wacc: makeStats("WACC", 2, 2, [true, true]),
      };
      const night3Plan = computeCramPlan(pack, masteredStore, {
        courseName: "FIN201",
        examDateIso: "2027-01-01",
        targetPassScore: 75,
      });
      expect(night3Plan.activeStage).toBe("night3_mock_final");
      expect(night3Plan.nextAction).toBe("mock_final");
      expect(night3Plan.stages[1].status).toBe("done");
      expect(night3Plan.stages[2].status).toBe("current");

      const readyPlan = computeCramPlan(pack, masteredStore, {
        courseName: "FIN201",
        examDateIso: "2027-01-01",
        targetPassScore: 75,
        mockFinalBestScore: 85,
      });
      expect(readyPlan.activeStage).toBe("night3_mock_final");
      expect(readyPlan.nextAction).toBe("review_cheat_sheet");
      expect(readyPlan.stages[2].status).toBe("done");
      expect(readyPlan.readiness.guaranteeEligible).toBe(true);
    });
  });

  describe("createMockFinalPack", () => {
    it("balances questions round-robin across chapters and tags id with -mock-final", () => {
      const pack = makePack([
        { id: "c1-a", topic: "T1", chapter: "Ch 1" },
        { id: "c1-b", topic: "T2", chapter: "Ch 1" },
        { id: "c1-c", topic: "T3", chapter: "Ch 1" },
        { id: "c2-a", topic: "T4", chapter: "Ch 2" },
        { id: "c2-b", topic: "T5", chapter: "Ch 2" },
        { id: "c3-a", topic: "T6", chapter: "Ch 3" },
      ]);

      const mockFinal = createMockFinalPack(pack, 3);
      expect(mockFinal.id).toBe("fin201-course-mock-final");
      expect(mockFinal.title).toContain("Mock Final");
      expect(mockFinal.questions.map((q) => q.id)).toEqual([
        "c1-a",
        "c2-a",
        "c3-a",
      ]);
      expect(Object.keys(mockFinal.metadata).sort()).toEqual([
        "c1-a",
        "c2-a",
        "c3-a",
      ]);
    });
  });
});
