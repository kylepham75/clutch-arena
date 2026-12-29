import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  QUICK_CHECK_PASS_THRESHOLD,
  buildNightCompletionUpsertPayload,
  cramCompletionPostSchema,
  evaluateRetakeGuaranteeEligibility,
  examGoalUpsertSchema,
  nightCompletionEventSchema,
  type ExamGoalRow,
  type NightCompletionRow,
} from "@/lib/game/cram-completion";

const mockVerifyAuthToken = vi.fn();
const mockExtractAuthToken = vi.fn();
const mockGetSupabaseServerClient = vi.fn();
const mockIsAllowedOrigin = vi.fn();

vi.mock("@/lib/auth/server-guard", () => ({
  verifyAuthToken: (...args: unknown[]) => mockVerifyAuthToken(...args),
  extractAuthToken: (...args: unknown[]) => mockExtractAuthToken(...args),
}));

vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: (...args: unknown[]) =>
    mockGetSupabaseServerClient(...args),
}));

vi.mock("@/lib/utils", () => ({
  isAllowedOrigin: (...args: unknown[]) => mockIsAllowedOrigin(...args),
}));

import { GET, POST } from "@/app/api/cram/completions/route";

const GOAL_ID = "11111111-1111-4111-8111-111111111111";
const COURSE_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";

function makeCompleteRow(
  nightIndex: 1 | 2 | 3,
  overrides: Partial<NightCompletionRow> = {},
): NightCompletionRow {
  return {
    goal_id: GOAL_ID,
    night_index: nightIndex,
    sheet_viewed_at: "2026-12-28T14:00:00.000Z",
    quick_check_score: 80,
    quick_check_passed_at: "2026-12-28T15:00:00.000Z",
    ...overrides,
  };
}

describe("evaluateRetakeGuaranteeEligibility", () => {
  it("grants free retake cram pass eligibility when all 3 nights pass strictly before exam_date", () => {
    const result = evaluateRetakeGuaranteeEligibility("2026-12-30", [
      makeCompleteRow(1, { quick_check_score: 70 }),
      makeCompleteRow(2, {
        sheet_viewed_at: "2026-12-29T23:59:59.999Z",
        quick_check_score: 85,
        quick_check_passed_at: "2026-12-29T23:59:59.999Z",
      }),
      makeCompleteRow(3, { quick_check_score: 100 }),
    ]);

    expect(QUICK_CHECK_PASS_THRESHOLD).toBe(70);
    expect(result.eligible).toBe(true);
    expect(result.completedNights).toBe(3);
    expect(result.rewardType).toBe("free_retake_cram_pass");
    expect(result.cashRefundEligible).toBe(false);
    expect(result.missingRequirements).toEqual([]);
    expect(result.nights).toEqual([
      {
        nightIndex: 1,
        sheetViewedBeforeExam: true,
        quickCheckPassedBeforeExam: true,
        bestScore: 70,
        completed: true,
      },
      {
        nightIndex: 2,
        sheetViewedBeforeExam: true,
        quickCheckPassedBeforeExam: true,
        bestScore: 85,
        completed: true,
      },
      {
        nightIndex: 3,
        sheetViewedBeforeExam: true,
        quickCheckPassedBeforeExam: true,
        bestScore: 100,
        completed: true,
      },
    ]);
  });

  it("denies eligibility when Night 2 sheet_viewed_at is missing", () => {
    const result = evaluateRetakeGuaranteeEligibility("2026-12-30", [
      makeCompleteRow(1),
      makeCompleteRow(2, { sheet_viewed_at: null }),
      makeCompleteRow(3),
    ]);

    expect(result.eligible).toBe(false);
    expect(result.completedNights).toBe(2);
    expect(result.missingRequirements).toContain("night_2_sheet_viewed");
    expect(result.nights[1]).toMatchObject({
      nightIndex: 2,
      sheetViewedBeforeExam: false,
      quickCheckPassedBeforeExam: true,
      completed: false,
    });
  });

  it("denies eligibility when Night 3 score is 69%", () => {
    const result = evaluateRetakeGuaranteeEligibility("2026-12-30", [
      makeCompleteRow(1),
      makeCompleteRow(2),
      makeCompleteRow(3, {
        quick_check_score: 69,
        quick_check_passed_at: "2026-12-28T15:00:00.000Z",
      }),
    ]);

    expect(result.eligible).toBe(false);
    expect(result.completedNights).toBe(2);
    expect(result.missingRequirements).toContain("night_3_quick_check_passed");
    expect(result.nights[2]).toMatchObject({
      nightIndex: 3,
      bestScore: 69,
      quickCheckPassedBeforeExam: false,
      completed: false,
    });
  });

  it("denies eligibility when timestamps are ON or AFTER exam_date (00:00:00.000Z)", () => {
    const result = evaluateRetakeGuaranteeEligibility("2026-12-30", [
      makeCompleteRow(1, {
        sheet_viewed_at: "2026-12-30T00:00:00.000Z",
      }),
      makeCompleteRow(2, {
        quick_check_passed_at: "2026-12-30T08:30:00.000Z",
      }),
      makeCompleteRow(3),
    ]);

    expect(result.eligible).toBe(false);
    expect(result.completedNights).toBe(1);
    expect(result.missingRequirements).toContain("night_1_sheet_viewed");
    expect(result.missingRequirements).toContain("night_2_quick_check_passed");
  });

  it("denies eligibility and flags valid_exam_date when exam_date is invalid", () => {
    const invalidCalendar = evaluateRetakeGuaranteeEligibility("2026-02-30", [
      makeCompleteRow(1),
      makeCompleteRow(2),
      makeCompleteRow(3),
    ]);

    expect(invalidCalendar.eligible).toBe(false);
    expect(invalidCalendar.missingRequirements).toContain("valid_exam_date");
    expect(invalidCalendar.rewardType).toBe("free_retake_cram_pass");
    expect(invalidCalendar.cashRefundEligible).toBe(false);

    const malformed = evaluateRetakeGuaranteeEligibility("not-a-date", []);
    expect(malformed.eligible).toBe(false);
    expect(malformed.missingRequirements).toContain("valid_exam_date");
  });
});

describe("cram completion Zod schemas", () => {
  it("accepts valid examGoalUpsertSchema payloads", () => {
    const minimal = examGoalUpsertSchema.safeParse({
      action: "upsert_goal",
      courseName: "  Calculus II  ",
      examDate: "2026-12-30",
    });
    expect(minimal.success).toBe(true);
    if (minimal.success) {
      expect(minimal.data.courseName).toBe("Calculus II");
    }

    const withCourseId = cramCompletionPostSchema.safeParse({
      action: "upsert_goal",
      courseName: "Linear Algebra",
      examDate: "2028-02-29",
      courseId: COURSE_ID,
    });
    expect(withCourseId.success).toBe(true);
  });

  it("accepts valid nightCompletionEventSchema payloads", () => {
    const viewed = nightCompletionEventSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 1,
      eventType: "sheet_viewed",
    });
    expect(viewed.success).toBe(true);

    const quickCheckZero = cramCompletionPostSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 3,
      eventType: "quick_check_completed",
      scorePct: 0,
    });
    expect(quickCheckZero.success).toBe(true);
  });

  it("rejects invalid calendar dates and empty course names", () => {
    const feb30 = examGoalUpsertSchema.safeParse({
      action: "upsert_goal",
      courseName: "Biology",
      examDate: "2026-02-30",
    });
    expect(feb30.success).toBe(false);

    const nonLeapFeb29 = examGoalUpsertSchema.safeParse({
      action: "upsert_goal",
      courseName: "Biology",
      examDate: "2026-02-29",
    });
    expect(nonLeapFeb29.success).toBe(false);

    const blankCourse = examGoalUpsertSchema.safeParse({
      action: "upsert_goal",
      courseName: "   ",
      examDate: "2026-12-30",
    });
    expect(blankCourse.success).toBe(false);
  });

  it("rejects missing scorePct on quick_check_completed and invalid nightIndex", () => {
    const missingScore = nightCompletionEventSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 2,
      eventType: "quick_check_completed",
    });
    expect(missingScore.success).toBe(false);

    const badNightIndex = nightCompletionEventSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 4,
      eventType: "sheet_viewed",
    });
    expect(badNightIndex.success).toBe(false);
  });

  it("rejects extra client-tamper fields such as sheet_viewed_at, quick_check_passed_at, and user_id", () => {
    const tamperViewedAt = cramCompletionPostSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 1,
      eventType: "sheet_viewed",
      sheet_viewed_at: "2020-01-01T00:00:00.000Z",
    });
    expect(tamperViewedAt.success).toBe(false);

    const tamperPassedAt = cramCompletionPostSchema.safeParse({
      action: "record_night_event",
      goalId: GOAL_ID,
      nightIndex: 1,
      eventType: "quick_check_completed",
      scorePct: 90,
      quick_check_passed_at: "2020-01-01T00:00:00.000Z",
    });
    expect(tamperPassedAt.success).toBe(false);

    const tamperUserId = cramCompletionPostSchema.safeParse({
      action: "upsert_goal",
      courseName: "Physics",
      examDate: "2026-12-30",
      user_id: USER_ID,
    });
    expect(tamperUserId.success).toBe(false);
  });
});

describe("buildNightCompletionUpsertPayload", () => {
  it("preserves earliest sheet_viewed_at, highest score, and earliest passing timestamp", () => {
    const firstPass = buildNightCompletionUpsertPayload({
      userId: USER_ID,
      goalId: GOAL_ID,
      nightIndex: 2,
      eventType: "quick_check_completed",
      scorePct: 85,
      existing: {
        sheet_viewed_at: "2026-12-27T10:00:00.000Z",
        quick_check_score: 50,
        quick_check_passed_at: null,
      },
      serverNowIso: "2026-12-28T11:00:00.000Z",
    });

    expect(firstPass).toEqual({
      user_id: USER_ID,
      goal_id: GOAL_ID,
      night_index: 2,
      sheet_viewed_at: "2026-12-27T10:00:00.000Z",
      quick_check_score: 85,
      quick_check_passed_at: "2026-12-28T11:00:00.000Z",
      updated_at: "2026-12-28T11:00:00.000Z",
    });

    const subsequentLowerAttempt = buildNightCompletionUpsertPayload({
      userId: USER_ID,
      goalId: GOAL_ID,
      nightIndex: 2,
      eventType: "quick_check_completed",
      scorePct: 60,
      existing: firstPass,
      serverNowIso: "2026-12-29T12:00:00.000Z",
    });

    expect(subsequentLowerAttempt.quick_check_score).toBe(85);
    expect(subsequentLowerAttempt.quick_check_passed_at).toBe(
      "2026-12-28T11:00:00.000Z",
    );
    expect(subsequentLowerAttempt.updated_at).toBe("2026-12-29T12:00:00.000Z");
  });
});

interface MockSupabaseOptions {
  goal?: ExamGoalRow | null;
  goalError?: { message: string; code?: string } | null;
  completions?: NightCompletionRow[];
  completionsError?: { message: string } | null;
  existingNightRow?: NightCompletionRow | null;
  upsertError?: { message: string } | null;
  onUpsert?: (payload: Record<string, unknown>) => void;
  onInsertGoal?: (payload: Record<string, unknown>) => void;
}

function createMockSupabase(opts: MockSupabaseOptions = {}) {
  return {
    from: (table: string) => {
      if (table === "user_exam_goals") {
        const selectBuilder = {
          eq: () => selectBuilder,
          order: () => selectBuilder,
          limit: () => selectBuilder,
          maybeSingle: async () => ({
            data: opts.goal ?? null,
            error: opts.goalError ?? null,
          }),
        };

        return {
          select: () => selectBuilder,
          insert: (payload: Record<string, unknown>) => {
            opts.onInsertGoal?.(payload);
            const createdGoal: ExamGoalRow = {
              id: GOAL_ID,
              user_id: USER_ID,
              course_name: String(payload.course_name ?? ""),
              exam_date: String(payload.exam_date ?? ""),
              course_id: (payload.course_id as string | undefined) ?? null,
              created_at: String(payload.created_at ?? ""),
              updated_at: String(payload.updated_at ?? ""),
            };
            return {
              select: () => ({
                single: async () => ({
                  data: opts.goalError ? null : createdGoal,
                  error: opts.goalError ?? null,
                }),
              }),
            };
          },
          update: (payload: Record<string, unknown>) => {
            const updatedGoal: ExamGoalRow = {
              ...(opts.goal ?? {
                id: GOAL_ID,
                user_id: USER_ID,
                course_name: "",
                exam_date: "2026-12-30",
              }),
              course_name: String(payload.course_name ?? ""),
              exam_date: String(payload.exam_date ?? ""),
              updated_at: String(payload.updated_at ?? ""),
            };
            const updateChain = {
              eq: () => updateChain,
              select: () => ({
                single: async () => ({
                  data: opts.goalError ? null : updatedGoal,
                  error: opts.goalError ?? null,
                }),
              }),
            };
            return updateChain;
          },
        };
      }

      if (table === "night_completions") {
        const selectChain = {
          eq: () => selectChain,
          order: async () => ({
            data: opts.completions ?? [],
            error: opts.completionsError ?? null,
          }),
          maybeSingle: async () => ({
            data: opts.existingNightRow ?? null,
            error: opts.completionsError ?? null,
          }),
        };

        return {
          select: () => selectChain,
          upsert: async (payload: Record<string, unknown>) => {
            opts.onUpsert?.(payload);
            return { error: opts.upsertError ?? null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };
}

describe("/api/cram/completions route handler", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAllowedOrigin.mockReturnValue(true);
    mockVerifyAuthToken.mockResolvedValue({
      authenticated: true,
      user: { id: USER_ID },
      token: "valid-jwt",
      tier: "contender",
      tierExpiresAt: null,
    });
    mockExtractAuthToken.mockReturnValue("valid-jwt");
  });

  it("rejects disallowed origin with 403 and unauthenticated requests with 401", async () => {
    mockIsAllowedOrigin.mockReturnValueOnce(false);
    const forbiddenRes = await GET(
      new NextRequest("http://localhost/api/cram/completions"),
    );
    expect(forbiddenRes.status).toBe(403);
    expect(await forbiddenRes.json()).toEqual({
      ok: false,
      error: "ORIGIN_NOT_ALLOWED",
    });

    mockVerifyAuthToken.mockResolvedValueOnce({
      authenticated: false,
      isGuest: true,
      tier: "guest",
      devMode: false,
    });
    const unauthRes = await POST(
      new NextRequest("http://localhost/api/cram/completions", {
        method: "POST",
        body: JSON.stringify({
          action: "upsert_goal",
          courseName: "Math",
          examDate: "2026-12-30",
        }),
      }),
    );
    expect(unauthRes.status).toBe(401);
    expect(await unauthRes.json()).toEqual({
      ok: false,
      error: "UNAUTHENTICATED",
    });
  });

  it("returns 503 when Supabase storage is unavailable", async () => {
    mockGetSupabaseServerClient.mockReturnValueOnce(null);
    const res = await GET(
      new NextRequest("http://localhost/api/cram/completions"),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: false,
      error: "STORAGE_UNAVAILABLE",
    });
  });

  it("returns null goal when user has no exam goal yet", async () => {
    mockGetSupabaseServerClient.mockReturnValueOnce(
      createMockSupabase({ goal: null }),
    );
    const res = await GET(
      new NextRequest("http://localhost/api/cram/completions"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      goal: null,
      completions: [],
      eligibility: null,
    });
  });

  it("rejects client-tamper fields on POST with 400 and does not leak raw DB errors", async () => {
    const tamperRes = await POST(
      new NextRequest("http://localhost/api/cram/completions", {
        method: "POST",
        body: JSON.stringify({
          action: "record_night_event",
          goalId: GOAL_ID,
          nightIndex: 1,
          eventType: "sheet_viewed",
          sheet_viewed_at: "2020-01-01T00:00:00.000Z",
        }),
      }),
    );
    expect(tamperRes.status).toBe(400);
    const tamperJson = await tamperRes.json();
    expect(tamperJson.ok).toBe(false);
    expect(tamperJson.error).toBe("INVALID_PAYLOAD");

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGetSupabaseServerClient.mockReturnValueOnce(
      createMockSupabase({
        goalError: { message: "postgres internal secret connection string" },
      }),
    );
    const dbErrRes = await GET(
      new NextRequest("http://localhost/api/cram/completions"),
    );
    expect(dbErrRes.status).toBe(500);
    const dbErrBody = await dbErrRes.text();
    expect(dbErrBody).not.toContain("secret connection string");
    expect(JSON.parse(dbErrBody)).toEqual({
      ok: false,
      error: "GOAL_LOOKUP_FAILED",
    });
    errSpy.mockRestore();
  });

  it("records night completion events using server-generated timestamps and returns eligibility", async () => {
    let capturedUpsert: Record<string, unknown> | undefined;
    const goal: ExamGoalRow = {
      id: GOAL_ID,
      user_id: USER_ID,
      course_name: "Algorithms",
      exam_date: "2099-12-30",
    };

    const completions: NightCompletionRow[] = [
      makeCompleteRow(1),
      makeCompleteRow(2),
      makeCompleteRow(3),
    ];

    mockGetSupabaseServerClient.mockReturnValueOnce(
      createMockSupabase({
        goal,
        existingNightRow: {
          goal_id: GOAL_ID,
          night_index: 1,
          sheet_viewed_at: "2026-12-20T10:00:00.000Z",
          quick_check_score: 75,
          quick_check_passed_at: "2026-12-20T10:30:00.000Z",
        },
        completions,
        onUpsert: (payload) => {
          capturedUpsert = payload;
        },
      }),
    );

    const res = await POST(
      new NextRequest("http://localhost/api/cram/completions", {
        method: "POST",
        body: JSON.stringify({
          action: "record_night_event",
          goalId: GOAL_ID,
          nightIndex: 1,
          eventType: "quick_check_completed",
          scorePct: 92,
        }),
      }),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.eligibility.eligible).toBe(true);
    expect(json.eligibility.rewardType).toBe("free_retake_cram_pass");
    expect(json.eligibility.cashRefundEligible).toBe(false);
    expect(capturedUpsert).toMatchObject({
      user_id: USER_ID,
      goal_id: GOAL_ID,
      night_index: 1,
      sheet_viewed_at: "2026-12-20T10:00:00.000Z",
      quick_check_score: 92,
      quick_check_passed_at: "2026-12-20T10:30:00.000Z",
    });
    expect(typeof capturedUpsert?.updated_at).toBe("string");
  });
});
