import "server-only";
import * as Sentry from "@sentry/nextjs";

export type LlmCallRole =
  | "quiz_generator"
  | "quiz_distiller"
  | "quiz_verifier"
  | "notes_extractor"
  | "notes_planner"
  | "notes_writer"
  | "notes_critic"
  | "notes_repair"
  | "notes_synthesis"
  | "coach"
  | "vision_ocr"
  | "repair";

export interface LlmCallSpanRecord {
  role: LlmCallRole;
  slug: string;
  servedModel: string | null;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  latencyMs: number;
  attempt: number;
  failoverReason?: string;
  ok: boolean;
  errorCode?: string;
  timestamp: string;
}

export interface LlmTraceMeta {
  role: LlmCallRole;
  slug: string;
  attempt?: number;
  failoverReason?: string;
  tier?: string;
}

export interface LlmUsageSnapshot {
  servedModel?: string | null;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}

export const MAX_LLM_SPAN_BUFFER = 200;

const llmSpanBuffer: LlmCallSpanRecord[] = [];

/** Returns a shallow copy of the recent in-memory LLM span records. */
export function getRecentLlmSpans(): LlmCallSpanRecord[] {
  return [...llmSpanBuffer];
}

/** Clears all in-memory LLM span records (primarily for tests). */
export function clearRecentLlmSpans(): void {
  llmSpanBuffer.length = 0;
}

/** Appends a span record to the bounded ring buffer with FIFO eviction. */
export function recordLlmSpan(record: LlmCallSpanRecord): void {
  llmSpanBuffer.push(record);
  while (llmSpanBuffer.length > MAX_LLM_SPAN_BUFFER) {
    llmSpanBuffer.shift();
  }
}

/**
 * Builds Vercel AI SDK `experimental_telemetry` configuration with
 * prompt/output capture disabled for privacy and PII safety.
 */
export function buildAiTelemetry(input: LlmTraceMeta) {
  return {
    isEnabled: true,
    functionId: `ai.${input.role}`,
    recordInputs: false,
    recordOutputs: false,
    metadata: {
      role: input.role,
      slug: input.slug,
      attempt: input.attempt ?? 1,
      ...(input.failoverReason ? { failoverReason: input.failoverReason } : {}),
      ...(input.tier ? { tier: input.tier } : {}),
    },
  };
}

function deriveSafeErrorCode(err: unknown): string {
  if (err && typeof err === "object") {
    const candidate = err as { code?: unknown; name?: unknown };
    if (typeof candidate.code === "string" && candidate.code.trim().length > 0) {
      return candidate.code.trim();
    }
    if (typeof candidate.code === "number" && Number.isFinite(candidate.code)) {
      return String(candidate.code);
    }
    if (typeof candidate.name === "string" && candidate.name.trim().length > 0) {
      return candidate.name.trim();
    }
  }
  return "UNKNOWN_ERROR";
}

function setSpanAttributesSafe(
  span: { setAttribute?: (key: string, value: string | number | boolean) => void } | undefined,
  attrs: Record<string, string | number | boolean | undefined>,
): void {
  if (!span || typeof span.setAttribute !== "function") return;
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined) {
      span.setAttribute(key, value);
    }
  }
}

/**
 * Wraps an LLM call in a Sentry `gen_ai.request` span and records
 * structured metrics into the in-memory ring buffer without logging prompts or raw error messages.
 */
export async function traceLlmCall<T>(
  meta: LlmTraceMeta,
  fn: () => Promise<T>,
  extractUsage?: (result: T) => LlmUsageSnapshot,
): Promise<T> {
  const attempt = meta.attempt ?? 1;
  const startedAt = Date.now();

  return Sentry.startSpan(
    {
      name: `ai.${meta.role}`,
      op: "gen_ai.request",
      attributes: {
        "ai.role": meta.role,
        "ai.slug": meta.slug,
        "ai.attempt": attempt,
        ...(meta.failoverReason ? { "ai.failover_reason": meta.failoverReason } : {}),
      },
    },
    async (span) => {
      try {
        const result = await fn();
        const latencyMs = Math.max(0, Date.now() - startedAt);
        const usage = extractUsage ? extractUsage(result) : undefined;
        const servedModel = usage?.servedModel ?? null;
        const inputTokens = usage?.inputTokens ?? 0;
        const outputTokens = usage?.outputTokens ?? 0;
        const totalTokens = usage?.totalTokens ?? inputTokens + outputTokens;
        const costUsd = usage?.costUsd ?? 0;

        setSpanAttributesSafe(span, {
          "ai.served_model": servedModel ?? undefined,
          "ai.tokens.input": inputTokens,
          "ai.tokens.output": outputTokens,
          "ai.tokens.total": totalTokens,
          "ai.cost_usd": costUsd,
          "ai.latency_ms": latencyMs,
          "ai.ok": true,
        });

        recordLlmSpan({
          role: meta.role,
          slug: meta.slug,
          servedModel,
          inputTokens,
          outputTokens,
          totalTokens,
          costUsd,
          latencyMs,
          attempt,
          ...(meta.failoverReason ? { failoverReason: meta.failoverReason } : {}),
          ok: true,
          timestamp: new Date().toISOString(),
        });

        return result;
      } catch (err) {
        const latencyMs = Math.max(0, Date.now() - startedAt);
        const errorCode = deriveSafeErrorCode(err);

        setSpanAttributesSafe(span, {
          "ai.ok": false,
          "ai.error_code": errorCode,
          "ai.latency_ms": latencyMs,
        });

        recordLlmSpan({
          role: meta.role,
          slug: meta.slug,
          servedModel: null,
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          costUsd: 0,
          latencyMs,
          attempt,
          ...(meta.failoverReason ? { failoverReason: meta.failoverReason } : {}),
          ok: false,
          errorCode,
          timestamp: new Date().toISOString(),
        });

        throw err;
      }
    },
  );
}
