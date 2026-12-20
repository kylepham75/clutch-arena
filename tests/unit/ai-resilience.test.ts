import { beforeEach, describe, expect, it, vi } from "vitest";
import { APICallError } from "ai";

vi.mock("server-only", () => ({}));

const { mockGetRedisClient } = vi.hoisted(() => ({
  mockGetRedisClient: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  getRedisClient: mockGetRedisClient,
}));

import {
  CIRCUIT_BREAKER_COOLDOWN_MS,
  CIRCUIT_BREAKER_FAILURE_THRESHOLD,
  CIRCUIT_BREAKER_KEY_PREFIX,
  DEFAULT_REQUEST_DEADLINE_MS,
  MIN_FALLBACK_REMAINING_MS,
  RequestDeadlineBudget,
  isRetryableAiError,
  isSlugCircuitOpen,
  normalizeCircuitSlug,
  recordSlugFailure,
  recordSlugSuccess,
  resetCircuitBreakerForTests,
  withSameSlugRetry,
} from "@/lib/ai/resilience";

function makeApiCallError(
  statusCode: number | undefined,
  options?: { isRetryable?: boolean; message?: string },
): APICallError {
  return new APICallError({
    message: options?.message ?? `HTTP ${statusCode ?? "error"}`,
    url: "https://openrouter.ai/api/v1/chat/completions",
    requestBodyValues: {},
    statusCode,
    isRetryable: options?.isRetryable,
  });
}

function createMockRedis() {
  const store = new Map<string, { value: string | number; expiresAt?: number }>();

  const readLive = (key: string) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== undefined && Date.now() >= entry.expiresAt) {
      store.delete(key);
      return null;
    }
    return entry;
  };

  return {
    store,
    get: vi.fn(async (key: string) => {
      const entry = readLive(key);
      return entry ? entry.value : null;
    }),
    set: vi.fn(
      async (key: string, value: string | number, opts?: { px?: number }) => {
        const expiresAt =
          opts?.px !== undefined ? Date.now() + opts.px : undefined;
        store.set(key, { value, expiresAt });
        return "OK";
      },
    ),
    incr: vi.fn(async (key: string) => {
      const entry = readLive(key);
      const next = entry ? Number(entry.value) + 1 : 1;
      store.set(key, { value: next, expiresAt: entry?.expiresAt });
      return next;
    }),
    pexpire: vi.fn(async (key: string, ms: number) => {
      const entry = readLive(key);
      if (!entry) return 0;
      store.set(key, { value: entry.value, expiresAt: Date.now() + ms });
      return 1;
    }),
    del: vi.fn(async (...keys: string[]) => {
      let deleted = 0;
      for (const key of keys) {
        if (store.delete(key)) deleted += 1;
      }
      return deleted;
    }),
  };
}

describe("RequestDeadlineBudget", () => {
  it("computes remainingMs, hasTimeForFallback, and computeAttemptTimeoutMs accurately", () => {
    const startMs = 1_000_000;
    const budget = new RequestDeadlineBudget(60_000, startMs);

    expect(budget.deadlineMs).toBe(1_060_000);
    expect(budget.remainingMs(startMs + 15_000)).toBe(45_000);
    expect(budget.remainingMs(startMs + 80_000)).toBe(0);

    expect(budget.hasTimeForFallback(MIN_FALLBACK_REMAINING_MS, startMs + 50_000)).toBe(true);
    expect(budget.hasTimeForFallback(MIN_FALLBACK_REMAINING_MS, startMs + 50_001)).toBe(false);

    expect(budget.computeAttemptTimeoutMs(30_000, startMs + 10_000)).toBe(30_000);
    expect(budget.computeAttemptTimeoutMs(30_000, startMs + 52_000)).toBe(8_000);
    expect(budget.computeAttemptTimeoutMs(30_000, startMs + 70_000)).toBe(0);
  });

  it("uses DEFAULT_REQUEST_DEADLINE_MS by default", () => {
    const startMs = 500_000;
    const budget = new RequestDeadlineBudget(undefined, startMs);
    expect(budget.deadlineMs).toBe(startMs + DEFAULT_REQUEST_DEADLINE_MS);
  });
});

describe("isRetryableAiError", () => {
  it("returns true for retryable APICallError status codes", () => {
    for (const status of [429, 502, 503, 504, 529]) {
      expect(isRetryableAiError(makeApiCallError(status))).toBe(true);
    }
    expect(
      isRetryableAiError(makeApiCallError(undefined, { isRetryable: true })),
    ).toBe(true);
  });

  it("returns false for non-retryable APICallError status codes even if mislabeled", () => {
    for (const status of [400, 401, 403, 404, 413, 422]) {
      expect(
        isRetryableAiError(makeApiCallError(status, { isRetryable: true })),
      ).toBe(false);
    }
    expect(
      isRetryableAiError(makeApiCallError(500, { isRetryable: false })),
    ).toBe(false);
  });

  it("returns false for AbortError, TimeoutError, and DOMException variants", () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    expect(isRetryableAiError(abortErr)).toBe(false);

    const timeoutErr = new Error("Timed out");
    timeoutErr.name = "TimeoutError";
    expect(isRetryableAiError(timeoutErr)).toBe(false);

    expect(
      isRetryableAiError(new DOMException("Aborted", "AbortError")),
    ).toBe(false);
    expect(
      isRetryableAiError(new DOMException("Timed out", "TimeoutError")),
    ).toBe(false);
  });

  it("handles wrapped errors and rejects plain Errors without status/isRetryable", () => {
    expect(isRetryableAiError(new Error("generic failure"))).toBe(false);
    expect(isRetryableAiError(null)).toBe(false);
    expect(isRetryableAiError("rate limit")).toBe(false);

    expect(isRetryableAiError({ statusCode: 429 })).toBe(true);
    expect(isRetryableAiError({ status: 503 })).toBe(true);
    expect(isRetryableAiError({ status: 400, isRetryable: true })).toBe(false);
    expect(isRetryableAiError({ statusCode: 422, isRetryable: true })).toBe(false);
    expect(isRetryableAiError({ isRetryable: true })).toBe(true);
  });
});

describe("withSameSlugRetry", () => {
  it("retries once on 429 with jittered delay and succeeds", async () => {
    const sleepFn = vi.fn(async () => {});
    const fn = vi
      .fn<(attempt: number) => Promise<string>>()
      .mockRejectedValueOnce(makeApiCallError(429))
      .mockResolvedValueOnce("ok");

    const result = await withSameSlugRetry(fn, {
      baseDelayMs: 500,
      maxDelayMs: 2_000,
      randomFn: () => 0.5, // 500 * (0.5 + 0.5) = 500
      sleepFn,
    });

    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenNthCalledWith(1, 0);
    expect(fn).toHaveBeenNthCalledWith(2, 1);
    expect(sleepFn).toHaveBeenCalledTimes(1);
    expect(sleepFn).toHaveBeenCalledWith(500, undefined);
  });

  it("clamps jittered delay to maxDelayMs", async () => {
    const sleepFn = vi.fn(async () => {});
    const fn = vi
      .fn<(attempt: number) => Promise<string>>()
      .mockRejectedValueOnce(makeApiCallError(503))
      .mockResolvedValueOnce("recovered");

    await withSameSlugRetry(fn, {
      baseDelayMs: 2_000,
      maxDelayMs: 1_200,
      randomFn: () => 0.9,
      sleepFn,
    });

    expect(sleepFn).toHaveBeenCalledWith(1_200, undefined);
  });

  it("does not retry on 400, plain Error, or AbortError", async () => {
    const sleepFn = vi.fn(async () => {});

    const err400 = makeApiCallError(400);
    await expect(
      withSameSlugRetry(async () => {
        throw err400;
      }, { sleepFn }),
    ).rejects.toBe(err400);

    const plainErr = new Error("bad parse");
    await expect(
      withSameSlugRetry(async () => {
        throw plainErr;
      }, { sleepFn }),
    ).rejects.toBe(plainErr);

    const abortErr = new DOMException("Aborted", "AbortError");
    await expect(
      withSameSlugRetry(async () => {
        throw abortErr;
      }, { sleepFn }),
    ).rejects.toBe(abortErr);

    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("does not retry when signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const sleepFn = vi.fn(async () => {});
    const err429 = makeApiCallError(429);

    await expect(
      withSameSlugRetry(
        async () => {
          throw err429;
        },
        { signal: controller.signal, sleepFn },
      ),
    ).rejects.toBe(err429);

    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("skips retry when remaining deadline minus delay is below floor", async () => {
    const sleepFn = vi.fn(async () => {});
    const err429 = makeApiCallError(429);
    const now = Date.now();
    // Remaining ~10_200ms, delay = 500ms -> remaining - delay (~9_700ms) < 10_000ms
    const deadline = new RequestDeadlineBudget(10_200, now);

    await expect(
      withSameSlugRetry(
        async () => {
          throw err429;
        },
        {
          deadline,
          minRemainingMs: MIN_FALLBACK_REMAINING_MS,
          baseDelayMs: 500,
          randomFn: () => 0.5,
          sleepFn,
        },
      ),
    ).rejects.toBe(err429);

    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("aborts default sleep immediately when signal aborts during backoff", async () => {
    const controller = new AbortController();
    const fn = vi
      .fn<(attempt: number) => Promise<string>>()
      .mockRejectedValueOnce(makeApiCallError(429));

    const promise = withSameSlugRetry(fn, {
      baseDelayMs: 5_000,
      maxDelayMs: 5_000,
      randomFn: () => 0.5,
      signal: controller.signal,
    });

    // Wait a tick for fn to reject and enter defaultSleep, then abort.
    await Promise.resolve();
    const abortReason = new DOMException("Cancelled by user", "AbortError");
    controller.abort(abortReason);

    await expect(promise).rejects.toBe(abortReason);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe("Per-Slug Circuit Breaker", () => {
  beforeEach(() => {
    resetCircuitBreakerForTests();
    mockGetRedisClient.mockReset();
    mockGetRedisClient.mockReturnValue(null);
  });

  it("normalizes slugs by trimming and lowercasing", () => {
    expect(normalizeCircuitSlug("  OpenRouter/Anthropic-Claude  ")).toBe(
      "openrouter/anthropic-claude",
    );
    expect(normalizeCircuitSlug("   ")).toBe("");
  });

  it("opens after 3 failures in memory, stays open during cooldown, and resets after expiry", async () => {
    const slug = "  Google/Gemini-2.5-Flash  ";
    const t0 = 1_000_000;

    expect(await isSlugCircuitOpen(slug, t0)).toBe(false);
    expect(
      await recordSlugFailure(slug, makeApiCallError(503), { now: t0 }),
    ).toBe(false);
    expect(
      await recordSlugFailure(slug, makeApiCallError(429), { now: t0 + 100 }),
    ).toBe(false);
    expect(await isSlugCircuitOpen(slug, t0 + 100)).toBe(false);

    // 3rd failure hits CIRCUIT_BREAKER_FAILURE_THRESHOLD (3)
    expect(CIRCUIT_BREAKER_FAILURE_THRESHOLD).toBe(3);
    expect(
      await recordSlugFailure(slug, makeApiCallError(502), { now: t0 + 200 }),
    ).toBe(true);
    expect(await isSlugCircuitOpen(slug, t0 + 1_000)).toBe(true);

    // After cooldown expires, circuit closes automatically
    expect(
      await isSlugCircuitOpen(slug, t0 + 200 + CIRCUIT_BREAKER_COOLDOWN_MS),
    ).toBe(false);
  });

  it("resets circuit state on recordSlugSuccess", async () => {
    const slug = "deepseek/deepseek-chat";
    const t0 = 2_000_000;

    await recordSlugFailure(slug, makeApiCallError(503), { now: t0 });
    await recordSlugFailure(slug, makeApiCallError(503), { now: t0 });
    await recordSlugFailure(slug, makeApiCallError(503), { now: t0 });
    expect(await isSlugCircuitOpen(slug, t0 + 10)).toBe(true);

    await recordSlugSuccess(slug);
    expect(await isSlugCircuitOpen(slug, t0 + 20)).toBe(false);
  });

  it("ignores user AbortError but counts TimeoutError", async () => {
    const slug = "openai/gpt-5-nano";
    const t0 = 3_000_000;
    const abortErr = new DOMException("User cancelled", "AbortError");
    const timeoutErr = new DOMException("Timed out", "TimeoutError");

    expect(await recordSlugFailure(slug, abortErr, { now: t0 })).toBe(false);
    expect(await recordSlugFailure(slug, abortErr, { now: t0 })).toBe(false);
    expect(await recordSlugFailure(slug, abortErr, { now: t0 })).toBe(false);
    expect(await isSlugCircuitOpen(slug, t0)).toBe(false);

    expect(await recordSlugFailure(slug, timeoutErr, { now: t0 })).toBe(false);
    expect(await recordSlugFailure(slug, timeoutErr, { now: t0 })).toBe(false);
    expect(await recordSlugFailure(slug, timeoutErr, { now: t0 })).toBe(true);
    expect(await isSlugCircuitOpen(slug, t0 + 100)).toBe(true);
  });

  it("persists and reads circuit state with mocked Redis client", async () => {
    const redis = createMockRedis();
    mockGetRedisClient.mockReturnValue(redis);

    const slug = "OpenRouter/Model-A";
    const normalized = "openrouter/model-a";
    const t0 = 4_000_000;

    await recordSlugFailure(slug, makeApiCallError(502), { now: t0 });
    await recordSlugFailure(slug, makeApiCallError(502), { now: t0 });
    expect(
      await recordSlugFailure(slug, makeApiCallError(502), { now: t0 }),
    ).toBe(true);

    expect(redis.incr).toHaveBeenCalledWith(
      `${CIRCUIT_BREAKER_KEY_PREFIX}${normalized}:failures`,
    );
    expect(redis.pexpire).toHaveBeenCalledWith(
      `${CIRCUIT_BREAKER_KEY_PREFIX}${normalized}:failures`,
      CIRCUIT_BREAKER_COOLDOWN_MS,
    );
    expect(redis.set).toHaveBeenCalledWith(
      `${CIRCUIT_BREAKER_KEY_PREFIX}${normalized}:open`,
      t0 + CIRCUIT_BREAKER_COOLDOWN_MS,
      { px: CIRCUIT_BREAKER_COOLDOWN_MS },
    );

    // Clear process-local map to verify another instance reads open state from Redis
    resetCircuitBreakerForTests();
    expect(await isSlugCircuitOpen(slug, t0 + 5_000)).toBe(true);

    await recordSlugSuccess(slug);
    expect(redis.del).toHaveBeenCalledWith(
      `${CIRCUIT_BREAKER_KEY_PREFIX}${normalized}:failures`,
      `${CIRCUIT_BREAKER_KEY_PREFIX}${normalized}:open`,
    );
    expect(await isSlugCircuitOpen(slug, t0 + 5_000)).toBe(false);
  });

  it("survives Redis failures gracefully and falls back to in-memory state", async () => {
    const brokenRedis = {
      get: vi.fn(async () => {
        throw new Error("Redis connection refused");
      }),
      set: vi.fn(async () => {
        throw new Error("Redis connection refused");
      }),
      incr: vi.fn(async () => {
        throw new Error("Redis connection refused");
      }),
      pexpire: vi.fn(async () => {
        throw new Error("Redis connection refused");
      }),
      del: vi.fn(async () => {
        throw new Error("Redis connection refused");
      }),
    };
    mockGetRedisClient.mockReturnValue(brokenRedis);

    const slug = "anthropic/claude-haiku-5.5";
    const t0 = 5_000_000;

    await expect(
      recordSlugFailure(slug, makeApiCallError(429), { now: t0 }),
    ).resolves.toBe(false);
    await expect(
      recordSlugFailure(slug, makeApiCallError(429), { now: t0 }),
    ).resolves.toBe(false);
    await expect(
      recordSlugFailure(slug, makeApiCallError(429), { now: t0 }),
    ).resolves.toBe(true);

    await expect(isSlugCircuitOpen(slug, t0 + 100)).resolves.toBe(true);
    await expect(recordSlugSuccess(slug)).resolves.toBeUndefined();
    await expect(isSlugCircuitOpen(slug, t0 + 100)).resolves.toBe(false);
  });
});
