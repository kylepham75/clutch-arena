import { z } from "zod";
import {
  type StudyPack,
  type QuestionItem,
  isPrototypePollutionKey,
} from "@/lib/schemas/question";
import {
  type ConceptStats,
  getMasteryLevel,
  normalizeTopicKey,
} from "./concept-mastery";

export const EXAM_GOAL_STORAGE_KEY = "clutch:exam-goal:v1";
const MS_PER_DAY = 86_400_000;

export const examGoalSchema = z.object({
  courseName: z.string().trim().max(120),
  examDateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal("")),
  targetPassScore: z.number().int().min(50).max(100).default(75),
  mockFinalBestScore: z.number().int().min(0).max(100).optional(),
  mockFinalPassedAt: z.string().optional(),
});

export type ExamGoal = z.infer<typeof examGoalSchema>;

export type ReadinessStatus =
  | "not_started"
  | "at_risk"
  | "on_track"
  | "exam_ready";

export interface ExamReadinessSummary {
  totalTopics: number;
  masteredCount: number;
  learningCount: number;
  weakCount: number;
  untestedCount: number;
  coveragePct: number;
  masteryPct: number;
  readinessPct: number;
  status: ReadinessStatus;
  mockFinalBestScore: number | null;
  targetPassScore: number;
  mockFinalPassed: boolean;
  guaranteeEligible: boolean;
}

export type CramStageId =
  | "night1_triage"
  | "night2_weak_spots"
  | "night3_mock_final";

export type CramNextAction =
  | "upload"
  | "diagnostic_drill"
  | "weak_spot_sprint"
  | "mock_final"
  | "review_cheat_sheet";

export interface CramStageSummary {
  id: CramStageId;
  status: "done" | "current" | "upcoming";
  progressPct: number;
}

export interface CramPlanSummary {
  activeStage: CramStageId;
  stages: CramStageSummary[];
  nextAction: CramNextAction;
  weakTopics: string[];
  readiness: ExamReadinessSummary;
}

export function readExamGoal(): ExamGoal | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(EXAM_GOAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const result = examGoalSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function saveExamGoal(goal: ExamGoal): ExamGoal {
  const parsed = examGoalSchema.parse(goal);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(EXAM_GOAL_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      /* Storage unavailable or full */
    }
  }
  return parsed;
}

export function clearExamGoal(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(EXAM_GOAL_STORAGE_KEY);
  } catch {
    /* Storage unavailable */
  }
}

export function computeDaysUntilExam(
  examDateIso?: string | null,
  now: Date = new Date(),
): number | null {
  if (!examDateIso) return null;
  const match = examDateIso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const target = new Date(year, month - 1, day);
  if (
    target.getFullYear() !== year ||
    target.getMonth() !== month - 1 ||
    target.getDate() !== day
  ) {
    return null;
  }

  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const targetMs = target.getTime();
  return Math.max(0, Math.ceil((targetMs - todayStart) / MS_PER_DAY));
}

function collectUniqueTopics(pack: StudyPack | null | undefined): Array<{
  key: string;
  label: string;
}> {
  if (!pack || !Array.isArray(pack.questions) || pack.questions.length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const topics: Array<{ key: string; label: string }> = [];

  for (const q of pack.questions) {
    if (isPrototypePollutionKey(q.id)) continue;
    const rawTopic = pack.metadata?.[q.id]?.topic?.trim() || q.id;
    if (isPrototypePollutionKey(rawTopic)) continue;
    let key: string;
    try {
      key = normalizeTopicKey(rawTopic);
    } catch {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    topics.push({ key, label: rawTopic });
  }

  return topics;
}

export function computeExamReadiness(
  pack: StudyPack | null | undefined,
  masteryStore: Record<string, ConceptStats>,
  goal?: ExamGoal | null,
): ExamReadinessSummary {
  const targetPassScore = goal?.targetPassScore ?? 75;
  const mockFinalBestScore =
    typeof goal?.mockFinalBestScore === "number"
      ? goal.mockFinalBestScore
      : null;
  const mockFinalPassed = (mockFinalBestScore ?? 0) >= targetPassScore;

  const topics = collectUniqueTopics(pack);
  const totalTopics = topics.length;

  let masteredCount = 0;
  let learningCount = 0;
  let weakCount = 0;
  let untestedCount = 0;

  for (const topic of topics) {
    const stats = Object.prototype.hasOwnProperty.call(masteryStore, topic.key)
      ? masteryStore[topic.key]
      : null;
    const { level } = getMasteryLevel(stats);
    if (level === "mastered") masteredCount += 1;
    else if (level === "learning") learningCount += 1;
    else if (level === "weak") weakCount += 1;
    else untestedCount += 1;
  }

  const coveragePct =
    totalTopics === 0
      ? 0
      : Math.round(((totalTopics - untestedCount) / totalTopics) * 100);
  const masteryPct =
    totalTopics === 0
      ? 0
      : Math.round(((masteredCount + learningCount * 0.5) / totalTopics) * 100);
  const readinessPct =
    totalTopics === 0 ? 0 : Math.round(masteryPct * 0.7 + coveragePct * 0.3);

  let status: ReadinessStatus;
  if (
    totalTopics === 0 ||
    (masteredCount === 0 && learningCount === 0 && weakCount === 0)
  ) {
    status = "not_started";
  } else if (readinessPct >= 80) {
    status = "exam_ready";
  } else if (readinessPct >= 50) {
    status = "on_track";
  } else {
    status = "at_risk";
  }

  const guaranteeEligible = readinessPct >= 80 && mockFinalPassed;

  return {
    totalTopics,
    masteredCount,
    learningCount,
    weakCount,
    untestedCount,
    coveragePct,
    masteryPct,
    readinessPct,
    status,
    mockFinalBestScore,
    targetPassScore,
    mockFinalPassed,
    guaranteeEligible,
  };
}

export function computeCramPlan(
  pack: StudyPack | null | undefined,
  masteryStore: Record<string, ConceptStats>,
  goal?: ExamGoal | null,
): CramPlanSummary {
  const readiness = computeExamReadiness(pack, masteryStore, goal);
  const topics = collectUniqueTopics(pack);

  const weakLabels: string[] = [];
  const learningLabels: string[] = [];
  for (const topic of topics) {
    const stats = Object.prototype.hasOwnProperty.call(masteryStore, topic.key)
      ? masteryStore[topic.key]
      : null;
    const { level } = getMasteryLevel(stats);
    if (level === "weak") weakLabels.push(topic.label);
    else if (level === "learning") learningLabels.push(topic.label);
  }
  const weakTopics = (weakLabels.length > 0 ? weakLabels : learningLabels).slice(
    0,
    3,
  );

  let activeStage: CramStageId;
  let nextAction: CramNextAction;

  if (!pack || pack.questions.length === 0) {
    activeStage = "night1_triage";
    nextAction = "upload";
  } else if (readiness.coveragePct < 70) {
    activeStage = "night1_triage";
    nextAction = "diagnostic_drill";
  } else if (readiness.weakCount > 0 || readiness.masteryPct < 75) {
    activeStage = "night2_weak_spots";
    nextAction = "weak_spot_sprint";
  } else if (!readiness.mockFinalPassed) {
    activeStage = "night3_mock_final";
    nextAction = "mock_final";
  } else {
    activeStage = "night3_mock_final";
    nextAction = "review_cheat_sheet";
  }

  const night1Progress = Math.min(100, Math.round((readiness.coveragePct / 70) * 100));
  const night2Progress =
    readiness.coveragePct < 70
      ? 0
      : readiness.weakCount === 0 && readiness.masteryPct >= 75
        ? 100
        : Math.min(99, Math.round((readiness.masteryPct / 75) * 100));
  const night3Progress = readiness.mockFinalPassed
    ? 100
    : readiness.mockFinalBestScore !== null
      ? Math.min(
          99,
          Math.round(
            (readiness.mockFinalBestScore / readiness.targetPassScore) * 100,
          ),
        )
      : 0;

  const stages: CramStageSummary[] = [
    {
      id: "night1_triage",
      status:
        activeStage === "night1_triage"
          ? "current"
          : "done",
      progressPct:
        activeStage === "night1_triage"
          ? pack && pack.questions.length > 0
            ? night1Progress
            : 0
          : 100,
    },
    {
      id: "night2_weak_spots",
      status:
        activeStage === "night1_triage"
          ? "upcoming"
          : activeStage === "night2_weak_spots"
            ? "current"
            : "done",
      progressPct:
        activeStage === "night3_mock_final" ? 100 : night2Progress,
    },
    {
      id: "night3_mock_final",
      status:
        activeStage !== "night3_mock_final"
          ? "upcoming"
          : readiness.mockFinalPassed
            ? "done"
            : "current",
      progressPct: night3Progress,
    },
  ];

  return {
    activeStage,
    stages,
    nextAction,
    weakTopics,
    readiness,
  };
}

export function createMockFinalPack(
  basePack: StudyPack,
  maxQuestions = 30,
): StudyPack {
  const limit = Math.max(0, Math.min(maxQuestions, basePack.questions.length));
  const buckets = new Map<string, QuestionItem[]>();

  for (const q of basePack.questions) {
    if (isPrototypePollutionKey(q.id)) continue;
    const meta = basePack.metadata?.[q.id];
    const rawGroup = meta?.chapter?.trim() || meta?.topic?.trim() || "general";
    if (isPrototypePollutionKey(rawGroup)) continue;
    const groupKey = rawGroup.toLowerCase();
    const bucket = buckets.get(groupKey);
    if (bucket) {
      bucket.push(q);
    } else {
      buckets.set(groupKey, [q]);
    }
  }

  const queues = Array.from(buckets.values());
  const selectedQuestions: QuestionItem[] = [];
  let round = 0;

  while (selectedQuestions.length < limit) {
    let addedInRound = false;
    for (const queue of queues) {
      if (selectedQuestions.length >= limit) break;
      if (round < queue.length) {
        selectedQuestions.push(queue[round]);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  const metadata: StudyPack["metadata"] = Object.create(null);
  for (const q of selectedQuestions) {
    if (isPrototypePollutionKey(q.id)) continue;
    if (basePack.metadata?.[q.id]) {
      metadata[q.id] = basePack.metadata[q.id];
    }
  }

  const baseId = basePack.id.replace(/-(mock-final|weak-spots)$/, "");

  return {
    id: `${baseId}-mock-final`,
    title: `${basePack.title} · Mock Final`,
    subtitle: `Balanced ${selectedQuestions.length}-question timed exam simulation`,
    questions: selectedQuestions,
    metadata: { ...metadata },
  };
}
