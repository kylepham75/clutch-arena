import { z } from "zod";

export const QUICK_CHECK_PASS_THRESHOLD = 70;

export type NightIndex = 1 | 2 | 3;

export interface NightCompletionRow {
  id?: string;
  user_id?: string;
  goal_id: string;
  night_index: NightIndex;
  sheet_viewed_at: string | null;
  quick_check_score: number | null;
  quick_check_passed_at: string | null;
  updated_at?: string;
}

export interface ExamGoalRow {
  id: string;
  user_id?: string;
  course_id?: string | null;
  course_name: string;
  exam_date: string;
  created_at?: string;
  updated_at?: string;
}

export interface NightEligibilityDetail {
  nightIndex: NightIndex;
  sheetViewedBeforeExam: boolean;
  quickCheckPassedBeforeExam: boolean;
  bestScore: number | null;
  completed: boolean;
}

export interface RetakeGuaranteeEligibility {
  eligible: boolean;
  completedNights: number;
  nights: NightEligibilityDetail[];
  missingRequirements: string[];
  rewardType: "free_retake_cram_pass";
  cashRefundEligible: false;
}

/**
 * Validates that a string is a real YYYY-MM-DD calendar date (e.g. rejects 2026-02-30).
 */
export function isValidCalendarDateIso(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const [yearStr, monthStr, dayStr] = dateStr.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day)
  ) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export const examGoalUpsertSchema = z
  .object({
    action: z.literal("upsert_goal"),
    courseName: z.string().trim().min(1).max(120),
    examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    courseId: z.string().uuid().optional(),
  })
  .strict()
  .refine((data) => isValidCalendarDateIso(data.examDate), {
    message: "examDate must be a valid calendar date in YYYY-MM-DD format",
    path: ["examDate"],
  });

export const nightCompletionEventSchema = z
  .object({
    action: z.literal("record_night_event"),
    goalId: z.string().uuid(),
    nightIndex: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    eventType: z.enum(["sheet_viewed", "quick_check_completed"]),
    scorePct: z.number().int().min(0).max(100).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.eventType !== "quick_check_completed" ||
      typeof data.scorePct === "number",
    {
      message: "scorePct is required when eventType is quick_check_completed",
      path: ["scorePct"],
    },
  );

export const cramCompletionPostSchema = z.discriminatedUnion("action", [
  examGoalUpsertSchema,
  nightCompletionEventSchema,
]);

export type ExamGoalUpsertInput = z.infer<typeof examGoalUpsertSchema>;
export type NightCompletionEventInput = z.infer<typeof nightCompletionEventSchema>;
export type CramCompletionPostInput = z.infer<typeof cramCompletionPostSchema>;

export interface NightCompletionUpsertPayload {
  user_id: string;
  goal_id: string;
  night_index: NightIndex;
  sheet_viewed_at: string | null;
  quick_check_score: number | null;
  quick_check_passed_at: string | null;
  updated_at: string;
}

/**
 * Computes the monotonic upsert payload for a night completion event using a
 * server-generated timestamp (never trusting client timestamps).
 */
export function buildNightCompletionUpsertPayload(params: {
  userId: string;
  goalId: string;
  nightIndex: NightIndex;
  eventType: NightCompletionEventInput["eventType"];
  scorePct?: number;
  existing: Pick<
    NightCompletionRow,
    "sheet_viewed_at" | "quick_check_score" | "quick_check_passed_at"
  > | null;
  serverNowIso: string;
}): NightCompletionUpsertPayload {
  const { userId, goalId, nightIndex, eventType, scorePct, existing, serverNowIso } =
    params;

  const sheetViewedAt =
    eventType === "sheet_viewed"
      ? (existing?.sheet_viewed_at ?? serverNowIso)
      : (existing?.sheet_viewed_at ?? null);

  let quickCheckScore = existing?.quick_check_score ?? null;
  let quickCheckPassedAt = existing?.quick_check_passed_at ?? null;

  if (eventType === "quick_check_completed" && typeof scorePct === "number") {
    quickCheckScore = Math.max(existing?.quick_check_score ?? -1, scorePct);
    quickCheckPassedAt =
      existing?.quick_check_passed_at ??
      (scorePct >= QUICK_CHECK_PASS_THRESHOLD ? serverNowIso : null);
  }

  return {
    user_id: userId,
    goal_id: goalId,
    night_index: nightIndex,
    sheet_viewed_at: sheetViewedAt,
    quick_check_score: quickCheckScore,
    quick_check_passed_at: quickCheckPassedAt,
    updated_at: serverNowIso,
  };
}

/**
 * Evaluates eligibility for the Free Retake Cram Pass Guarantee (no cash refunds).
 * All 3 nights must have both sheet_viewed_at and quick_check_passed_at with
 * score >= 70 recorded strictly before exam_date (00:00:00.000Z).
 */
export function evaluateRetakeGuaranteeEligibility(
  examDateIso: string,
  completions: NightCompletionRow[],
): RetakeGuaranteeEligibility {
  const isValidDate = isValidCalendarDateIso(examDateIso);
  const deadlineMs = isValidDate
    ? Date.parse(`${examDateIso}T00:00:00.000Z`)
    : Number.NaN;
  const hasValidDeadline = isValidDate && Number.isFinite(deadlineMs);

  const missingRequirements: string[] = [];
  if (!hasValidDeadline) {
    missingRequirements.push("valid_exam_date");
  }

  const rowsByNight = new Map<NightIndex, NightCompletionRow>();
  for (const row of completions) {
    rowsByNight.set(row.night_index, row);
  }

  const nights: NightEligibilityDetail[] = ([1, 2, 3] as const).map(
    (nightIndex) => {
      const row = rowsByNight.get(nightIndex);
      const viewedMs = row?.sheet_viewed_at
        ? Date.parse(row.sheet_viewed_at)
        : Number.NaN;
      const passedMs = row?.quick_check_passed_at
        ? Date.parse(row.quick_check_passed_at)
        : Number.NaN;

      const sheetViewedBeforeExam = Boolean(
        hasValidDeadline &&
          row?.sheet_viewed_at &&
          Number.isFinite(viewedMs) &&
          viewedMs < deadlineMs,
      );

      const hasValidPassingScore =
        typeof row?.quick_check_score === "number" &&
        Number.isFinite(row.quick_check_score) &&
        row.quick_check_score >= QUICK_CHECK_PASS_THRESHOLD;

      const quickCheckPassedBeforeExam = Boolean(
        hasValidDeadline &&
          row?.quick_check_passed_at &&
          hasValidPassingScore &&
          Number.isFinite(passedMs) &&
          passedMs < deadlineMs,
      );

      const bestScore =
        typeof row?.quick_check_score === "number" &&
        Number.isFinite(row.quick_check_score)
          ? row.quick_check_score
          : null;

      const completed = sheetViewedBeforeExam && quickCheckPassedBeforeExam;

      if (!sheetViewedBeforeExam) {
        missingRequirements.push(`night_${nightIndex}_sheet_viewed`);
      }
      if (!quickCheckPassedBeforeExam) {
        missingRequirements.push(`night_${nightIndex}_quick_check_passed`);
      }

      return {
        nightIndex,
        sheetViewedBeforeExam,
        quickCheckPassedBeforeExam,
        bestScore,
        completed,
      };
    },
  );

  const completedNights = nights.filter((night) => night.completed).length;
  const eligible =
    hasValidDeadline &&
    completedNights === 3 &&
    missingRequirements.length === 0;

  return {
    eligible,
    completedNights,
    nights,
    missingRequirements,
    rewardType: "free_retake_cram_pass" as const,
    cashRefundEligible: false as const,
  };
}
