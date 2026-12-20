import "server-only";

import { APICallError } from "ai";
import { getRedisClient } from "@/lib/rate-limit";

export const DEFAULT_REQUEST_DEADLINE_MS = 240_000;
export const MIN_FALLBACK_REMAINING_MS = 10_000;

export const CIRCUIT_BREAKER_FAILURE_THRESHOLD = 3;
export const CIRCUIT_BREAKER_COOLDOWN_MS = 60_000;
export const CIRCUIT_BREAKER_KEY_PREFIX = "clutch:ai:cb:";

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404, 413, 422]);
const RETRYABLE_STATUS_CODES = new Set([429, 502, 503, 504, 529]);

interface LocalCircuitEntry {
  failures: number;
  openUntil: number;
}

const localCircuitMap = new Map<string, LocalCircuitEntry>();

/**
 * Tracks a per-request total wall-clock budget so retries and model fallbacks
 * never exceed the remaining time window.
 */
export class RequestDeadlineBudget {
  readonly deadlineMs: number;

  constructor(
    budgetMs: number = DEFAULT_REQUEST_DEADLINE_MS,
    startMs: number = Date.now(),
  ) {
    this.deadlineMs = startMs + budgetMs;
  }

  remainingMs(now: number = Date.now()): number {
    return Math.max(0, this.deadlineMs - now);
  }

  hasTimeForFallback(
    minRemainingMs: number = MIN_FALLBACK_REMAINING_MS,
    now: number = Date.now(),
  ): boolean {
    return this.remainingMs(now) >= minRemainingMs;
  }

  computeAttemptTimeoutMs(
    stageTimeoutMs: number,
    now: number = Date.now(),
  ): number {
    return Math.max(0, Math.min(stageTimeoutMs, this.remainingMs(now)));
  }
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const name = (err as { name?: unknown }).name;
  return name === "AbortError" || name === "TimeoutError";
}

function isUserAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  return (err as { name?: unknown }).name === "AbortError";
}

/**
 * Classifies whether a failed AI SDK / provider call is safe to retry on the same model slug.
 */
export function isRetryableAiError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }

  if (isAbortOrTimeoutError(err)) {
    return false;
  }

  if (APICallError.isInstance(err)) {
    if (
      typeof err.statusCode === "number" &&
      NON_RETRYABLE_STATUS_CODES.has(err.statusCode)
    ) {
      return false;
    }
    return Boolean(
      err.isRetryable ||
        (typeof err.statusCode === "number" &&
          RETRYABLE_STATUS_CODES.has(err.statusCode)),
    );
  }

  const record = err as {
    statusCode?: unknown;
    status?: unknown;
    isRetryable?: unknown;
  };
  const status =
    typeof record.statusCode === "number"
      ? record.statusCode
      : typeof record.status === "number"
        ? record.status
        : undefined;

  if (status !== undefined) {
    if (NON_RETRYABLE_STATUS_CODES.has(status)) {
      return false;
    }
    if (RETRYABLE_STATUS_CODES.has(status)) {
      return true;
    }
  }

  return record.isRetryable === true;
}

function createAbortError(reason?: unknown): Error {
  if (reason instanceof Error) {
    return reason;
  }
  const err = new Error(
    typeof reason === "string" ? reason : "The operation was aborted",
  );
  err.name = "AbortError";
  return err;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason !== undefined ? signal.reason : createAbortError(),
    );
  }

  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timer);
      reject(
        signal?.reason !== undefined ? signal.reason : createAbortError(),
      );
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface SameSlugRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  deadline?: RequestDeadlineBudget;
  minRemainingMs?: number;
  slug?: string;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  randomFn?: () => number;
}

/**
 * Retries a transient provider error on the same slug with jittered backoff,
 * respecting abort signals and remaining request deadline budget.
 */
export async function withSameSlugRetry<T>(
  fn: (attempt: number) => Promise<T>,
  options?: SameSlugRetryOptions,
): Promise<T> {
  const maxRetries = Math.max(0, options?.maxRetries ?? 1);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 500);
  const maxDelayMs = Math.max(0, options?.maxDelayMs ?? 2_000);
  const minRemainingMs =
    options?.minRemainingMs ?? MIN_FALLBACK_REMAINING_MS;
  const sleepFn = options?.sleepFn ?? defaultSleep;
  const randomFn = options?.randomFn ?? Math.random;

  let attempt = 0;
  while (true) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (
        attempt >= maxRetries ||
        options?.signal?.aborted ||
        !isRetryableAiError(err)
      ) {
        throw err;
      }

      const jittered = Math.round(baseDelayMs * (0.5 + randomFn()));
      const delayMs = Math.max(0, Math.min(maxDelayMs, jittered));

      if (
        options?.deadline &&
        options.deadline.remainingMs() - delayMs < minRemainingMs
      ) {
        throw err;
      }

      await sleepFn(delayMs, options?.signal);
      attempt += 1;
    }
  }
}

/**
 * Normalizes a model slug for consistent circuit breaker key lookups.
 */
export function normalizeCircuitSlug(slug: string): string {
  return slug.trim().toLowerCase();
}

function getCircuitRedisKeys(normalizedSlug: string): {
  failKey: string;
  openKey: string;
} {
  return {
    failKey: `${CIRCUIT_BREAKER_KEY_PREFIX}${normalizedSlug}:failures`,
    openKey: `${CIRCUIT_BREAKER_KEY_PREFIX}${normalizedSlug}:open`,
  };
}

function updateLocalFailure(
  normalizedSlug: string,
  threshold: number,
  cooldownMs: number,
  now: number,
): boolean {
  const existing = localCircuitMap.get(normalizedSlug);

  if (existing && existing.openUntil > now) {
    return true;
  }

  // Reset expired cooldown or closed prior state before counting new failures.
  const baseFailures =
    existing && existing.openUntil === 0 ? existing.failures : 0;
  const failures = baseFailures + 1;

  if (failures >= threshold) {
    const openUntil = now + cooldownMs;
    localCircuitMap.set(normalizedSlug, { failures, openUntil });
    return openUntil > now;
  }

  localCircuitMap.set(normalizedSlug, { failures, openUntil: 0 });
  return false;
}

/**
 * Checks whether the circuit breaker for a given model slug is currently open.
 */
export async function isSlugCircuitOpen(
  slug: string,
  now: number = Date.now(),
): Promise<boolean> {
  const normalized = normalizeCircuitSlug(slug);
  if (!normalized) {
    return false;
  }

  const local = localCircuitMap.get(normalized);
  if (local) {
    if (local.openUntil > now) {
      return true;
    }
    if (local.openUntil > 0 && local.openUntil <= now) {
      localCircuitMap.delete(normalized);
    }
  }

  const redis = getRedisClient();
  if (!redis) {
    return false;
  }

  const { openKey } = getCircuitRedisKeys(normalized);
  try {
    const rawOpenUntil = await redis.get<number | string>(openKey);
    if (rawOpenUntil === null || rawOpenUntil === undefined) {
      return false;
    }

    const openUntil =
      typeof rawOpenUntil === "number" ? rawOpenUntil : Number(rawOpenUntil);

    if (Number.isFinite(openUntil) && openUntil > 0) {
      if (openUntil > now) {
        localCircuitMap.set(normalized, {
          failures: CIRCUIT_BREAKER_FAILURE_THRESHOLD,
          openUntil,
        });
        return true;
      }
      localCircuitMap.delete(normalized);
      return false;
    }

    return Boolean(rawOpenUntil);
  } catch {
    return false;
  }
}

export interface RecordSlugFailureOptions {
  threshold?: number;
  cooldownMs?: number;
  now?: number;
}

/**
 * Records a provider/timeout failure for a slug and opens its circuit once threshold is reached.
 * Ignores user-initiated AbortError.
 */
export async function recordSlugFailure(
  slug: string,
  err?: unknown,
  options?: RecordSlugFailureOptions,
): Promise<boolean> {
  const normalized = normalizeCircuitSlug(slug);
  if (!normalized) {
    return false;
  }

  if (isUserAbortError(err)) {
    return false;
  }

  const threshold = Math.max(
    1,
    options?.threshold ?? CIRCUIT_BREAKER_FAILURE_THRESHOLD,
  );
  const cooldownMs = Math.max(
    0,
    options?.cooldownMs ?? CIRCUIT_BREAKER_COOLDOWN_MS,
  );
  const now = options?.now ?? Date.now();

  const localOpened = updateLocalFailure(normalized, threshold, cooldownMs, now);

  const redis = getRedisClient();
  if (!redis) {
    return localOpened;
  }

  const { failKey, openKey } = getCircuitRedisKeys(normalized);
  try {
    const failures = await redis.incr(failKey);
    if (failures === 1 && cooldownMs > 0) {
      await redis.pexpire(failKey, cooldownMs);
    }

    if (failures >= threshold) {
      const openUntil = now + cooldownMs;
      if (cooldownMs > 0) {
        await redis.set(openKey, openUntil, { px: cooldownMs });
      }
      localCircuitMap.set(normalized, { failures, openUntil });
      return openUntil > now;
    }

    return localOpened;
  } catch {
    return localOpened;
  }
}

/**
 * Resets failure state for a slug after a successful call.
 */
export async function recordSlugSuccess(slug: string): Promise<void> {
  const normalized = normalizeCircuitSlug(slug);
  if (!normalized) {
    return;
  }

  localCircuitMap.delete(normalized);

  const redis = getRedisClient();
  if (!redis) {
    return;
  }

  const { failKey, openKey } = getCircuitRedisKeys(normalized);
  try {
    await redis.del(failKey, openKey);
  } catch {
    // Never allow Redis outages to block LLM execution.
  }
}

/**
 * Clears in-memory circuit breaker state. Intended for unit tests only.
 */
export function resetCircuitBreakerForTests(): void {
  localCircuitMap.clear();
}
