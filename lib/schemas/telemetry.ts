import { z } from "zod";

export const MAX_TELEMETRY_BODY_BYTES = 32 * 1024;

export const feedbackCategorySchema = z.enum([
  "parser_edge_case",
  "citation_mismatch",
  "gameplay_bug",
  "smoke_test_intent",
  "general",
]);
export type FeedbackCategory = z.infer<typeof feedbackCategorySchema>;

export const feedbackContextSchema = z.strictObject({
  packTitle: z.string().trim().max(200).optional(),
  questionId: z.string().trim().max(100).optional(),
  citation: z.string().trim().max(300).optional(),
  planId: z.string().trim().max(50).optional(),
  currency: z.enum(["vnd", "usd"]).optional(),
  tier: z.string().trim().max(40).optional(),
  language: z.enum(["en", "vi"]).optional(),
  userAgent: z.string().trim().max(300).optional(),
});
export type FeedbackContext = z.infer<typeof feedbackContextSchema>;

export const feedbackSubmissionSchema = z.strictObject({
  kind: z.literal("feedback"),
  category: feedbackCategorySchema,
  message: z.string().trim().min(1).max(2000),
  contact: z.string().trim().max(160).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  context: feedbackContextSchema.optional(),
});
export type FeedbackSubmission = z.infer<typeof feedbackSubmissionSchema>;

export const smokeTestIntentSchema = z.strictObject({
  kind: z.literal("smoke_test_intent"),
  planId: z.enum(["cram_pass", "cram_squad_3", "pro_monthly", "pro", "tutor"]),
  currency: z.enum(["vnd", "usd"]),
  action: z.enum(["plan_selected", "verify_clicked", "early_access_requested"]),
  contact: z.string().trim().max(160).optional(),
  language: z.enum(["en", "vi"]).optional(),
});
export type SmokeTestIntent = z.infer<typeof smokeTestIntentSchema>;

export const growthFunnelEventNameSchema = z.enum([
  "sample_kit_opened",
  "vault_page_viewed",
  "kit_drill_completed",
  "kit_share_copied",
  "kit_referral_pdf_unlocked",
  "kit_vault_opt_in_submitted",
  "active_ai_credit_wall_hit",
  "clean_pdf_upgrade_clicked",
]);
export type GrowthFunnelEventName = z.infer<typeof growthFunnelEventNameSchema>;

export const activeAiCreditWallSourceSchema = z.enum([
  "remix",
  "coach_steps",
  "self_upload",
]);
export type ActiveAiCreditWallSource = z.infer<typeof activeAiCreditWallSourceSchema>;

export const growthFunnelEventSchema = z
  .strictObject({
    kind: z.literal("growth_funnel"),
    event: growthFunnelEventNameSchema,
    source: activeAiCreditWallSourceSchema.optional(),
    slug: z.string().trim().max(120).optional(),
    schoolSlug: z.string().trim().max(80).optional(),
    courseCode: z.string().trim().max(40).optional(),
    language: z.enum(["en", "vi"]).optional(),
    isFeaturedSample: z.boolean().optional(),
    hasPastExamCalibration: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.event === "active_ai_credit_wall_hit" && !data.source) {
      ctx.addIssue({
        code: "custom",
        path: ["source"],
        message: "source is required when event is active_ai_credit_wall_hit",
      });
    }
  });
export type GrowthFunnelEvent = z.infer<typeof growthFunnelEventSchema>;

export const clientTelemetryPayloadSchema = z.discriminatedUnion("kind", [
  feedbackSubmissionSchema,
  smokeTestIntentSchema,
  growthFunnelEventSchema,
]);
export type ClientTelemetryPayload = z.infer<typeof clientTelemetryPayloadSchema>;

export const citationRejectionReasonSchema = z.enum([
  "missing_or_short_excerpt",
  "unknown_source_id",
  "unmatched_excerpt_in_source",
  "annotation_count_mismatch",
]);
export type CitationRejectionReason = z.infer<typeof citationRejectionReasonSchema>;

export const citationRejectionEventSchema = z.strictObject({
  kind: z.literal("citation_rejection"),
  reason: citationRejectionReasonSchema,
  requestId: z.string().trim().max(100).optional(),
  documentTitle: z.string().trim().max(200).optional(),
  sourceKind: z.enum(["testbank", "lecture", "mixed"]).optional(),
  sourceId: z.string().trim().max(100).optional(),
  excerptPreview: z.string().trim().max(240).optional(),
  questionId: z.string().trim().max(100).optional(),
  totalSources: z.number().int().min(0).max(5000).optional(),
});
export type CitationRejectionEvent = z.infer<typeof citationRejectionEventSchema>;

export type TelemetryEvent = ClientTelemetryPayload | CitationRejectionEvent;
