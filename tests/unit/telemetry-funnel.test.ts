import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  activeAiCreditWallSourceSchema,
  clientTelemetryPayloadSchema,
  growthFunnelEventNameSchema,
  growthFunnelEventSchema,
} from "@/lib/schemas/telemetry";
import { createTelemetryHandler } from "@/lib/telemetry/handler";
import {
  clearRecentTelemetryEvents,
  formatTelemetryWebhookSummary,
  getRecentTelemetryEvents,
  recordTelemetryEvent,
  resetTelemetryRateLimits,
} from "@/lib/telemetry/recorder";

describe("growth funnel telemetry schema", () => {
  const allEvents = growthFunnelEventNameSchema.options;

  it("accepts all 8 growth funnel event names", () => {
    expect(allEvents).toHaveLength(8);
    expect(allEvents).toEqual([
      "sample_kit_opened",
      "vault_page_viewed",
      "kit_drill_completed",
      "kit_share_copied",
      "kit_referral_pdf_unlocked",
      "kit_vault_opt_in_submitted",
      "active_ai_credit_wall_hit",
      "clean_pdf_upgrade_clicked",
    ]);

    for (const eventName of allEvents) {
      const payload =
        eventName === "active_ai_credit_wall_hit"
          ? { kind: "growth_funnel", event: eventName, source: "remix" }
          : { kind: "growth_funnel", event: eventName };

      const directResult = growthFunnelEventSchema.safeParse(payload);
      expect(directResult.success).toBe(true);

      const unionResult = clientTelemetryPayloadSchema.safeParse(payload);
      expect(unionResult.success).toBe(true);
    }
  });

  it("requires source for active_ai_credit_wall_hit and accepts all valid sources", () => {
    const missingSource = growthFunnelEventSchema.safeParse({
      kind: "growth_funnel",
      event: "active_ai_credit_wall_hit",
      slug: "neu-eco-101",
    });
    expect(missingSource.success).toBe(false);
    if (!missingSource.success) {
      expect(missingSource.error.issues.some((issue) => issue.path.includes("source"))).toBe(true);
    }

    const unionMissingSource = clientTelemetryPayloadSchema.safeParse({
      kind: "growth_funnel",
      event: "active_ai_credit_wall_hit",
    });
    expect(unionMissingSource.success).toBe(false);

    for (const source of activeAiCreditWallSourceSchema.options) {
      const valid = clientTelemetryPayloadSchema.safeParse({
        kind: "growth_funnel",
        event: "active_ai_credit_wall_hit",
        source,
      });
      expect(valid.success).toBe(true);
    }
  });

  it("rejects PII and unexpected fields via strict object validation", () => {
    const unexpectedFields = [
      { email: "student@example.edu" },
      { contact: "@student_handle" },
      { rawPrompt: "leak my slides" },
      { answers: [0, 1, 2] },
    ];

    for (const extra of unexpectedFields) {
      const res = clientTelemetryPayloadSchema.safeParse({
        kind: "growth_funnel",
        event: "sample_kit_opened",
        slug: "hcmut-calc-1",
        ...extra,
      });
      expect(res.success).toBe(false);
    }
  });
});

describe("growth funnel telemetry recorder & handler", () => {
  beforeEach(() => {
    clearRecentTelemetryEvents();
    resetTelemetryRateLimits();
  });

  afterEach(() => {
    clearRecentTelemetryEvents();
    resetTelemetryRateLimits();
    vi.restoreAllMocks();
  });

  it("sanitizes growth_funnel fields in webhook summaries", () => {
    const summary = formatTelemetryWebhookSummary(
      {
        kind: "growth_funnel",
        event: "kit_share_copied",
        slug: "econ-101\n@everyone [click](https://evil.example)",
        schoolSlug: "neu\r\n<@12345>",
        courseCode: "ECO-101",
        language: "vi",
        isFeaturedSample: true,
        hasPastExamCalibration: false,
      },
      { userId: "user_1", ip: "127.0.0.1" },
    );

    expect(summary).toContain("Growth Funnel");
    expect(summary).toContain("kit_share_copied");
    expect(summary).toContain("@\u200beveryone");
    expect(summary).toContain("<@\u200b12345>");
    expect(summary).toContain("\\[click\\]");
    expect(summary).not.toContain("econ-101\n");
    expect(summary).not.toContain("neu\r\n");
  });

  it("persists growth_funnel to pilot_telemetry with category=event.event and null message/contact", async () => {
    const insertMock = vi.fn().mockResolvedValue({ error: null });
    const fromMock = vi.fn().mockReturnValue({ insert: insertMock });
    const mockSupabase = { from: fromMock } as unknown as SupabaseClient;

    const result = await recordTelemetryEvent(
      {
        kind: "growth_funnel",
        event: "active_ai_credit_wall_hit",
        source: "coach_steps",
        slug: "ftu-fin-202",
        schoolSlug: "ftu",
        courseCode: "FIN202",
        language: "en",
        isFeaturedSample: false,
        hasPastExamCalibration: true,
      },
      {
        userId: "user-abc",
        supabaseClient: mockSupabase,
        webhookUrl: "",
      },
    );

    expect(result.recorded).toBe(true);
    expect(result.persistedToSupabase).toBe(true);
    expect(fromMock).toHaveBeenCalledWith("pilot_telemetry");
    expect(insertMock).toHaveBeenCalledWith({
      user_id: "user-abc",
      event_kind: "growth_funnel",
      category: "active_ai_credit_wall_hit",
      message: null,
      contact: null,
      payload: {
        kind: "growth_funnel",
        event: "active_ai_credit_wall_hit",
        source: "coach_steps",
        slug: "ftu-fin-202",
        schoolSlug: "ftu",
        courseCode: "FIN202",
        language: "en",
        isFeaturedSample: false,
        hasPastExamCalibration: true,
      },
    });
  });

  it("createTelemetryHandler accepts and records growth_funnel events", async () => {
    const handler = createTelemetryHandler({
      checkRateLimit: () => ({ allowed: true, retryAfter: 0 }),
      recordTelemetry: (event, meta) =>
        recordTelemetryEvent(event, {
          ...meta,
          supabaseClient: null,
          webhookUrl: "",
        }),
    });

    const req = new Request("http://localhost:3000/api/telemetry", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        kind: "growth_funnel",
        event: "vault_page_viewed",
        schoolSlug: "ueh",
        courseCode: "STAT101",
        language: "vi",
        isFeaturedSample: true,
        hasPastExamCalibration: true,
      }),
    });

    const res = await handler(req);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true, recorded: true });

    const recent = getRecentTelemetryEvents();
    expect(recent).toHaveLength(1);
    expect(recent[0]).toMatchObject({
      kind: "growth_funnel",
      event: "vault_page_viewed",
      schoolSlug: "ueh",
      courseCode: "STAT101",
      language: "vi",
      isFeaturedSample: true,
      hasPastExamCalibration: true,
    });
  });
});
