import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { extractAuthToken, verifyAuthToken } from "@/lib/auth/server-guard";
import {
  buildNightCompletionUpsertPayload,
  cramCompletionPostSchema,
  evaluateRetakeGuaranteeEligibility,
  type ExamGoalRow,
  type NightCompletionRow,
} from "@/lib/game/cram-completion";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedOrigin } from "@/lib/utils";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16_384;

const GOAL_COLUMNS =
  "id, user_id, course_id, course_name, exam_date, created_at, updated_at";
const COMPLETION_COLUMNS =
  "id, user_id, goal_id, night_index, sheet_viewed_at, quick_check_score, quick_check_passed_at, updated_at";

function jsonResponse(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

async function fetchGoalCompletions(
  supabase: SupabaseClient,
  userId: string,
  goalId: string,
): Promise<{ completions: NightCompletionRow[] | null; error: unknown }> {
  const { data, error } = await supabase
    .from("night_completions")
    .select(COMPLETION_COLUMNS)
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .order("night_index", { ascending: true });

  if (error) {
    return { completions: null, error };
  }

  return {
    completions: (data ?? []) as NightCompletionRow[],
    error: null,
  };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isAllowedOrigin(request.headers.get("origin"), request)) {
    return jsonResponse({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
  }

  try {
    const auth = await verifyAuthToken(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: "UNAUTHENTICATED" }, 401);
    }

    const token = extractAuthToken(request);
    const supabase = getSupabaseServerClient(token ?? undefined);
    if (!supabase || !token) {
      return jsonResponse({ ok: false, error: "STORAGE_UNAVAILABLE" }, 503);
    }

    const { data: goal, error: goalError } = await supabase
      .from("user_exam_goals")
      .select(GOAL_COLUMNS)
      .eq("user_id", auth.user.id)
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (goalError) {
      console.error("[CramCompletionsAPI] GET goal query failed", goalError);
      return jsonResponse({ ok: false, error: "GOAL_LOOKUP_FAILED" }, 500);
    }

    if (!goal) {
      return jsonResponse({
        ok: true,
        goal: null,
        completions: [],
        eligibility: null,
      });
    }

    const typedGoal = goal as ExamGoalRow;
    const { completions, error: completionsError } = await fetchGoalCompletions(
      supabase,
      auth.user.id,
      typedGoal.id,
    );

    if (completionsError || !completions) {
      console.error(
        "[CramCompletionsAPI] GET completions query failed",
        completionsError,
      );
      return jsonResponse(
        { ok: false, error: "COMPLETIONS_LOOKUP_FAILED" },
        500,
      );
    }

    const eligibility = evaluateRetakeGuaranteeEligibility(
      typedGoal.exam_date,
      completions,
    );

    return jsonResponse({
      ok: true,
      goal: typedGoal,
      completions,
      eligibility,
    });
  } catch (err) {
    console.error("[CramCompletionsAPI] GET unexpected error", err);
    return jsonResponse({ ok: false, error: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!isAllowedOrigin(request.headers.get("origin"), request)) {
    return jsonResponse({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
  }

  try {
    const auth = await verifyAuthToken(request);
    if (!auth.authenticated) {
      return jsonResponse({ ok: false, error: "UNAUTHENTICATED" }, 401);
    }

    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: "PAYLOAD_TOO_LARGE" }, 413);
    }

    let rawBody: unknown;
    try {
      if (typeof request.text === "function") {
        const rawText = await request.text();
        if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
          return jsonResponse({ ok: false, error: "PAYLOAD_TOO_LARGE" }, 413);
        }
        rawBody = JSON.parse(rawText);
      } else {
        rawBody = await request.json();
      }
    } catch {
      return jsonResponse({ ok: false, error: "INVALID_PAYLOAD" }, 400);
    }

    const parsed = cramCompletionPostSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse(
        {
          ok: false,
          error: "INVALID_PAYLOAD",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            code: issue.code,
          })),
        },
        400,
      );
    }

    const token = extractAuthToken(request);
    const supabase = getSupabaseServerClient(token ?? undefined);
    if (!supabase || !token) {
      return jsonResponse({ ok: false, error: "STORAGE_UNAVAILABLE" }, 503);
    }

    const serverNowIso = new Date().toISOString();
    const payload = parsed.data;

    if (payload.action === "upsert_goal") {
      let existingQuery = supabase
        .from("user_exam_goals")
        .select(GOAL_COLUMNS)
        .eq("user_id", auth.user.id);

      if (payload.courseId) {
        existingQuery = existingQuery.eq("course_id", payload.courseId);
      }

      const { data: existingGoal, error: existingError } = await existingQuery
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingError) {
        console.error(
          "[CramCompletionsAPI] POST goal lookup failed",
          existingError,
        );
        return jsonResponse({ ok: false, error: "GOAL_LOOKUP_FAILED" }, 500);
      }

      let savedGoal: ExamGoalRow | null = null;

      if (existingGoal) {
        const updateFields: {
          course_name: string;
          exam_date: string;
          updated_at: string;
          course_id?: string;
        } = {
          course_name: payload.courseName,
          exam_date: payload.examDate,
          updated_at: serverNowIso,
        };
        if (payload.courseId !== undefined) {
          updateFields.course_id = payload.courseId;
        }

        const { data: updated, error: updateError } = await supabase
          .from("user_exam_goals")
          .update(updateFields)
          .eq("id", (existingGoal as ExamGoalRow).id)
          .eq("user_id", auth.user.id)
          .select(GOAL_COLUMNS)
          .single();

        if (updateError || !updated) {
          console.error("[CramCompletionsAPI] POST goal update failed", updateError);
          const pgCode = (updateError as { code?: string } | null)?.code;
          if (pgCode === "23503") {
            return jsonResponse({ ok: false, error: "INVALID_COURSE_ID" }, 400);
          }
          return jsonResponse({ ok: false, error: "GOAL_SAVE_FAILED" }, 500);
        }

        savedGoal = updated as ExamGoalRow;
      } else {
        const insertFields: {
          user_id: string;
          course_name: string;
          exam_date: string;
          created_at: string;
          updated_at: string;
          course_id?: string;
        } = {
          user_id: auth.user.id,
          course_name: payload.courseName,
          exam_date: payload.examDate,
          created_at: serverNowIso,
          updated_at: serverNowIso,
        };
        if (payload.courseId !== undefined) {
          insertFields.course_id = payload.courseId;
        }

        const { data: inserted, error: insertError } = await supabase
          .from("user_exam_goals")
          .insert(insertFields)
          .select(GOAL_COLUMNS)
          .single();

        if (insertError || !inserted) {
          console.error("[CramCompletionsAPI] POST goal insert failed", insertError);
          const pgCode = (insertError as { code?: string } | null)?.code;
          if (pgCode === "23503") {
            return jsonResponse({ ok: false, error: "INVALID_COURSE_ID" }, 400);
          }
          return jsonResponse({ ok: false, error: "GOAL_SAVE_FAILED" }, 500);
        }

        savedGoal = inserted as ExamGoalRow;
      }

      const { completions, error: completionsError } =
        await fetchGoalCompletions(supabase, auth.user.id, savedGoal.id);

      if (completionsError || !completions) {
        console.error(
          "[CramCompletionsAPI] POST goal completions fetch failed",
          completionsError,
        );
        return jsonResponse(
          { ok: false, error: "COMPLETIONS_LOOKUP_FAILED" },
          500,
        );
      }

      const eligibility = evaluateRetakeGuaranteeEligibility(
        savedGoal.exam_date,
        completions,
      );

      return jsonResponse({
        ok: true,
        goal: savedGoal,
        completions,
        eligibility,
      });
    }

    const { data: goal, error: goalError } = await supabase
      .from("user_exam_goals")
      .select(GOAL_COLUMNS)
      .eq("id", payload.goalId)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (goalError) {
      console.error("[CramCompletionsAPI] POST goal verify failed", goalError);
      return jsonResponse({ ok: false, error: "GOAL_LOOKUP_FAILED" }, 500);
    }

    if (!goal) {
      return jsonResponse({ ok: false, error: "GOAL_NOT_FOUND" }, 404);
    }

    const typedGoal = goal as ExamGoalRow;

    const { data: existingRow, error: existingRowError } = await supabase
      .from("night_completions")
      .select(COMPLETION_COLUMNS)
      .eq("user_id", auth.user.id)
      .eq("goal_id", typedGoal.id)
      .eq("night_index", payload.nightIndex)
      .maybeSingle();

    if (existingRowError) {
      console.error(
        "[CramCompletionsAPI] POST night lookup failed",
        existingRowError,
      );
      return jsonResponse(
        { ok: false, error: "COMPLETIONS_LOOKUP_FAILED" },
        500,
      );
    }

    const upsertRow = buildNightCompletionUpsertPayload({
      userId: auth.user.id,
      goalId: typedGoal.id,
      nightIndex: payload.nightIndex,
      eventType: payload.eventType,
      scorePct: payload.scorePct,
      existing: (existingRow as NightCompletionRow | null) ?? null,
      serverNowIso,
    });

    const { error: upsertError } = await supabase
      .from("night_completions")
      .upsert(upsertRow, { onConflict: "user_id,goal_id,night_index" });

    if (upsertError) {
      console.error(
        "[CramCompletionsAPI] POST night upsert failed",
        upsertError,
      );
      return jsonResponse({ ok: false, error: "COMPLETION_SAVE_FAILED" }, 500);
    }

    const { completions, error: completionsError } = await fetchGoalCompletions(
      supabase,
      auth.user.id,
      typedGoal.id,
    );

    if (completionsError || !completions) {
      console.error(
        "[CramCompletionsAPI] POST completions refetch failed",
        completionsError,
      );
      return jsonResponse(
        { ok: false, error: "COMPLETIONS_LOOKUP_FAILED" },
        500,
      );
    }

    const eligibility = evaluateRetakeGuaranteeEligibility(
      typedGoal.exam_date,
      completions,
    );

    return jsonResponse({
      ok: true,
      goal: typedGoal,
      completions,
      eligibility,
    });
  } catch (err) {
    console.error("[CramCompletionsAPI] POST unexpected error", err);
    return jsonResponse({ ok: false, error: "INTERNAL_ERROR" }, 500);
  }
}
