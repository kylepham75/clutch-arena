import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ServerTier } from "@/lib/auth/server-guard";
import {
  TIER_LIMITS,
  evaluateCogsDegradation,
  getRegionalCogsCeiling,
  getRegionalWindowBudget,
  getRegionalGuardBudget,
  type UserTier,
  type CogsBudgetStatus,
  type BillingRegion,
} from "@/lib/pricing/tiers";
export type { BillingRegion } from "@/lib/pricing/tiers";
import {
  isSupabaseServerConfigured,
  getSupabaseServerClient as getBaseSupabaseServerClient,
} from "@/lib/supabase/server";
import { getSupabaseAdminOrServerClient } from "@/lib/supabase/server-helpers";

function getSupabaseServerClient(token?: string): SupabaseClient | null {
  return token ? getBaseSupabaseServerClient(token) : getSupabaseAdminOrServerClient();
}

// Check if Upstash Redis credentials are present in the environment (supports UPSTASH_* or Vercel KV_* prefixes)
export function assertProductionRateLimitConfig(): void {
  if (process.env.SKIP_REDIS_CHECK_FOR_TESTS === "true") {
    return;
  }
  if (process.env.NODE_ENV === "production") {
    if (process.env.NEXT_PHASE === "phase-production-build") {
      return;
    }
    const hasUpstash = Boolean(
      process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
    );
    const hasKv = Boolean(
      process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN,
    );
    if (!hasUpstash && !hasKv) {
      throw new Error(
        "[RateLimit] CRITICAL CONFIG ERROR: UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN is not configured in production! Distributed rate limiting cannot be guaranteed on serverless instances.",
      );
    }
  }
}

// Enforce configuration check on module load in production runtime
assertProductionRateLimitConfig();

const hasUpstash = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
);
const hasKv = Boolean(
  process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN,
);
const hasUpstashConfig = hasUpstash || hasKv;
const upstashUrl =
  process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const upstashToken =
  process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

let redis: Redis | null = null;
if (hasUpstashConfig) {
  try {
    redis = new Redis({
      url: upstashUrl!,
      token: upstashToken!,
    });
  } catch {
    redis = null;
  }
} else if (process.env.NODE_ENV === "production") {
  console.warn(
    "[RateLimit] Warning: UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN not configured. Distributed rate limiting is degraded to in-memory fallback.",
  );
}

export function getRedisClient(): Redis | null {
  return redis;
}

// Tier-specific Upstash anti-spam burst limiters
// (Actual usage allowances are enforced by the unified Antigravity-style rolling % quota ledger.)
const freeIngestLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(15, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:ingest:free_burst",
    })
  : null;

// Paid (Cram Pass / Pro / Tutor): up to 50 uploads per day anti-spam guard
const paidIngestLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(50, "1 d"),
      analytics: true,
      prefix: "clutch:ratelimit:ingest:paid",
    })
  : null;

// Coach limiter for Guest & Free: max 20 coach interactions per 10 minutes
const freeCoachLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:coach:free",
    })
  : null;

// Coach limiter for Paid: max 60 coach interactions per 10 minutes
const paidCoachLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:coach:paid",
    })
  : null;

// Anti-spam limiters for Clutch Notes (actual allowance governed by rolling % quota)
const freeNotesLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(10, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:notes:free_burst",
    })
  : null;

const paidNotesLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(30, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:notes:paid_burst",
    })
  : null;

const arenaLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, "1 m"),
      analytics: true,
      prefix: "clutch:ratelimit:arena",
    })
  : null;

const telemetryLimiter = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(20, "10 m"),
      analytics: true,
      prefix: "clutch:ratelimit:telemetry",
    })
  : null;

// In-memory sliding window fallback for local testing & dev without Redis
interface LocalRateRecord {
  timestamps: number[];
}

export const MAX_LOCAL_RATE_ENTRIES = 2000;
export const MAX_SHARED_DECK_CACHE_ENTRIES = 250;
export const MAX_USER_QUOTA_LEDGER_ENTRIES = 1000;

/**
 * Sets an entry in a Map with bounded maximum size and LRU/FIFO eviction semantics.
 * If the key already exists, it is deleted first so insertion moves it to the newest position.
 * If the map size meets or exceeds maxEntries, the oldest key is evicted (and onEvict called).
 */
export function setBoundedMapEntry<K, V>(
  map: Map<K, V>,
  key: K,
  value: V,
  maxEntries: number,
  onEvict?: (evictedKey: K, evictedValue: V) => void,
): void {
  if (maxEntries <= 0) return;
  if (map.has(key)) {
    map.delete(key);
  }
  while (map.size >= maxEntries && map.size > 0) {
    const oldest = map.entries().next();
    if (oldest.done) break;
    const [oldestKey, oldestVal] = oldest.value;
    map.delete(oldestKey);
    onEvict?.(oldestKey, oldestVal);
  }
  map.set(key, value);
}

const localMemoryStore = new Map<string, LocalRateRecord>();

export function getLocalRateMemoryStoreSize(): number {
  return localMemoryStore.size;
}

export function checkInMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; remaining: number; reset: number } {
  const now = Date.now();
  const windowStart = now - windowMs;

  let record = localMemoryStore.get(key);
  if (!record) {
    record = { timestamps: [] };
  }

  // Filter out expired timestamps
  record.timestamps = record.timestamps.filter((ts) => ts > windowStart);

  // Opportunistically prune stale records when near capacity
  if (localMemoryStore.size >= MAX_LOCAL_RATE_ENTRIES) {
    for (const [k, v] of localMemoryStore.entries()) {
      v.timestamps = v.timestamps.filter((ts) => ts > windowStart);
      if (v.timestamps.length === 0) {
        localMemoryStore.delete(k);
      }
    }
  }

  if (record.timestamps.length >= limit) {
    const oldest = record.timestamps[0];
    const reset = Math.ceil((oldest + windowMs - now) / 1000);
    setBoundedMapEntry(localMemoryStore, key, record, MAX_LOCAL_RATE_ENTRIES);
    return {
      allowed: false,
      remaining: 0,
      reset: Math.max(1, reset),
    };
  }

  record.timestamps.push(now);
  setBoundedMapEntry(localMemoryStore, key, record, MAX_LOCAL_RATE_ENTRIES);
  return {
    allowed: true,
    remaining: limit - record.timestamps.length,
    reset: Math.ceil(windowMs / 1000),
  };
}

export type RateLimitType = "ingest" | "coach" | "notes" | "arena" | "telemetry";

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  reset: number;
  retryAfter: number;
}

/**
 * Normalizes any server, client, or external tier string into a valid UserTier.
 * Explicitly preserves pro_monthly and maps variations safely (SA-07).
 */
export function toUserTier(tier?: ServerTier | UserTier | string | null): UserTier {
  if (!tier) return "contender";
  const normalized = String(tier).toLowerCase().trim();
  if (
    normalized === "pro_monthly" ||
    normalized === "pro-monthly" ||
    normalized === "monthly"
  ) {
    return "pro_monthly";
  }
  if (
    normalized === "cram_pass" ||
    normalized === "crampass" ||
    normalized === "cram-pass"
  ) {
    return "cram_pass";
  }
  if (
    normalized === "pro" ||
    normalized === "pro_semester" ||
    normalized === "pro-semester" ||
    normalized === "semester"
  ) {
    return "pro";
  }
  if (
    normalized === "tutor" ||
    normalized === "tutor_guild" ||
    normalized === "tutor-guild"
  ) {
    return "tutor";
  }
  return "contender";
}

/**
 * Checks rate limits using Upstash Redis if configured,
 * or gracefully falls back to an in-memory sliding window.
 */
export async function checkRateLimit(
  identifier: string,
  type: RateLimitType,
  tier: ServerTier | UserTier = "guest",
): Promise<RateLimitResult> {
  assertProductionRateLimitConfig();
  const isNotes = type === "notes";
  const isIngest = type === "ingest";
  const isArena = type === "arena";
  const isTelemetry = type === "telemetry";
  const normTier = toUserTier(tier);
  const isPaid =
    normTier === "cram_pass" ||
    normTier === "pro_monthly" ||
    normTier === "pro" ||
    normTier === "tutor";

  let limit: number;
  let windowMs: number;

  if (isArena) {
    limit = isPaid ? 120 : 60;
    windowMs = 60 * 1000;
  } else if (isTelemetry) {
    limit = 20;
    windowMs = 10 * 60 * 1000;
  } else if (isNotes) {
    limit = isPaid ? 30 : 10;
    windowMs = 10 * 60 * 1000; // 10 minutes anti-spam guard
  } else if (isIngest) {
    limit = isPaid ? 50 : 15;
    windowMs = isPaid ? 24 * 60 * 60 * 1000 : 10 * 60 * 1000;
  } else {
    // coach
    limit = isPaid ? 60 : 20;
    windowMs = 10 * 60 * 1000;
  }

  if (limit <= 0) {
    const windowSeconds = Math.ceil(windowMs / 1000);
    return {
      allowed: false,
      limit: 0,
      remaining: 0,
      reset: windowSeconds,
      retryAfter: windowSeconds,
    };
  }

  // 1. Try Upstash Redis if available
  const limiter = isArena
    ? arenaLimiter
    : isTelemetry
      ? telemetryLimiter
      : isNotes
        ? isPaid
          ? paidNotesLimiter
          : freeNotesLimiter
        : isIngest
          ? isPaid
            ? paidIngestLimiter
            : freeIngestLimiter
          : isPaid
            ? paidCoachLimiter
            : freeCoachLimiter;
  if (limiter) {
    try {
      const result = await limiter.limit(`${normTier}:${identifier}`);
      const retryAfter = Math.max(
        1,
        Math.ceil((result.reset - Date.now()) / 1000),
      );
      return {
        allowed: result.success,
        limit: result.limit,
        remaining: result.remaining,
        reset: result.reset,
        retryAfter,
      };
    } catch (err) {
      // Fallback to in-memory on network failure
      if (process.env.NODE_ENV === "production") {
        console.warn(
          `[RateLimit] Warning: Upstash Redis rate limiter error for ${normTier}:${identifier} (${type}). Degrading to in-memory fallback:`,
          err,
        );
      }
    }
  } else if (process.env.NODE_ENV === "production") {
    console.warn(
      `[RateLimit] Warning: Distributed rate limiter is null in production for ${normTier}:${identifier} (${type}). Degrading to in-memory fallback.`,
    );
  }

  // 2. In-memory sliding window fallback
  const memResult = checkInMemoryRateLimit(
    `${type}:${normTier}:${identifier}`,
    limit,
    windowMs,
  );
  return {
    allowed: memResult.allowed,
    limit,
    remaining: memResult.remaining,
    reset: memResult.reset,
    retryAfter: memResult.reset,
  };
}

function parseFirstIpToken(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const first = headerValue.split(",")[0].trim();
  if (first.length >= 3 && first.length <= 45 && !/[<>\s"']/.test(first) && isIP(first) !== 0) {
    return first;
  }
  return null;
}

/**
 * Resolves a reliable client IP address from proxy headers.
 * Hardened against spoofed proxy & Cloudflare headers (SA-15, SA2-06, F-11):
 * 1. Platform-verified 'x-vercel-forwarded-for' takes strict priority over 'cf-connecting-ip'.
 * 2. Verified 'cf-connecting-ip' (when TRUST_CLOUDFLARE_HEADERS === "true", or non-Vercel deployment with cf-ray).
 * 3. Reverse proxy / Nginx real IP header ('x-real-ip').
 * 4. Fallback to 'x-forwarded-for' (strictly IP-validated via net.isIP).
 * 5. Unverified 'cf-connecting-ip' (only when not on Vercel and TRUST_CLOUDFLARE_HEADERS !== "false").
 * 6. Default fallback to '127.0.0.1'.
 */
export function getClientIp(request: Request): string {
  const isOnVercel =
    Boolean(process.env.VERCEL) ||
    Boolean(request.headers.get("x-vercel-id"));
  const isProd = process.env.NODE_ENV === "production";

  // 1. Vercel platform-verified header takes strict priority (only trust in prod when running on Vercel)
  const vercel = parseFirstIpToken(request.headers.get("x-vercel-forwarded-for"));
  if (vercel && (!isProd || isOnVercel)) return vercel;

  const cf = parseFirstIpToken(request.headers.get("cf-connecting-ip"));
  const hasCfRay = Boolean(request.headers.get("cf-ray")?.trim());
  const trustCfExplicit = process.env.TRUST_CLOUDFLARE_HEADERS === "true";
  const blockCfExplicit = process.env.TRUST_CLOUDFLARE_HEADERS === "false";
  const isCfVerified =
    !blockCfExplicit &&
    (trustCfExplicit || (!isProd && !isOnVercel && hasCfRay));

  // 2. Verified Cloudflare header (explicitly trusted, or non-prod non-Vercel CF proxy with cf-ray)
  if (cf && isCfVerified) {
    return cf;
  }

  // 3. Reverse proxy / Nginx real IP header
  const realIp = parseFirstIpToken(request.headers.get("x-real-ip"));
  if (realIp) return realIp;

  // 4. Fallback to X-Forwarded-For (validated IPv4/IPv6 token)
  const forwarded = parseFirstIpToken(request.headers.get("x-forwarded-for"));
  if (forwarded) return forwarded;

  // 5. Unverified cf-connecting-ip (only outside production, not on Vercel, and not explicitly blocked)
  if (cf && !isProd && !isOnVercel && !blockCfExplicit) {
    return cf;
  }

  return "127.0.0.1";
}

/* -------------------------------------------------------------------------- */
/*  Actor Identification & Namespaced Ledgers (SA-09 / SA-15)                 */
/* -------------------------------------------------------------------------- */

export type ActorIdentifier =
  | string
  | {
      userId?: string | null;
      ip?: string | null;
      tier?: ServerTier | UserTier | string | null;
      region?: BillingRegion | string | null;
      authToken?: string | null;
    };

/**
 * Ensures authenticated users use a distinct ledger namespace (user:${userId})
 * and unauthenticated guests use a distinct namespace (ip:${ip}), preventing
 * guest IPs and user IDs from colliding or overwriting each other's quota state.
 */
export function resolveActorKey(
  actor:
    | ActorIdentifier
    | RollbackDeckQuotaParams
    | null
    | undefined,
): string {
  if (!actor) return "user:anonymous";

  if (typeof actor === "string") {
    const trimmed = actor.trim();
    if (!trimmed) return "user:anonymous";
    if (trimmed.startsWith("user:") || trimmed.startsWith("ip:")) {
      return trimmed;
    }
    const isIpv4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(trimmed);
    const isIpv6 =
      trimmed.includes(":") &&
      !trimmed.startsWith("user-") &&
      !trimmed.startsWith("u-");
    const isLocalhost = trimmed === "localhost" || trimmed === "127.0.0.1";
    if (isIpv4 || isIpv6 || isLocalhost) {
      return `ip:${trimmed}`;
    }
    return `user:${trimmed}`;
  }

  if (actor.userId && actor.userId.trim()) {
    const u = actor.userId.trim();
    return u.startsWith("user:") || u.startsWith("ip:") ? u : `user:${u}`;
  }

  if (actor.ip && actor.ip.trim()) {
    const i = actor.ip.trim();
    return i.startsWith("ip:") ? i : `ip:${i}`;
  }

  return "user:anonymous";
}

/* -------------------------------------------------------------------------- */
/*  Per-Actor Async Mutex / Promise Queue for TOCTOU Prevention (SA-09)       */
/* -------------------------------------------------------------------------- */

const actorLockMap = new Map<string, Promise<unknown>>();
const activeLockActors = new Set<string>();

export function getActorLockMapSize(): number {
  return actorLockMap.size;
}

/**
 * Serializes async quota mutations per actorKey using an in-process promise queue
 * and (when Redis is configured) a short-TTL distributed lock to close TOCTOU races across instances.
 */
export async function withActorQuotaLock<T>(
  actorKey: string,
  fn: () => Promise<T>,
): Promise<T> {
  const previousLock = actorLockMap.get(actorKey) ?? Promise.resolve();

  let releaseLock: () => void;
  const currentLock = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });

  actorLockMap.set(actorKey, currentLock);

  const task = previousLock
    .catch(() => {})
    .then(async () => {
      const lockKey = `clutch:quota:lock:${actorKey}`;
      const lockToken = randomUUID();
      let acquiredDistributedLock = false;

      if (redis) {
        const deadline = Date.now() + 3_000;
        while (Date.now() < deadline) {
          try {
            const res = await redis.set(lockKey, lockToken, { nx: true, px: 10_000 });
            if (res === "OK") {
              acquiredDistributedLock = true;
              break;
            }
          } catch {
            // Transient Redis lock failure: fall back to process lock + Supabase
            break;
          }
          await new Promise((r) => setTimeout(r, 40 + Math.floor(Math.random() * 40)));
        }
      }

      activeLockActors.add(actorKey);
      try {
        return await fn();
      } finally {
        activeLockActors.delete(actorKey);
        if (acquiredDistributedLock && redis) {
          try {
            const currentOwner = await redis.get<string>(lockKey);
            if (currentOwner === lockToken) {
              await redis.del(lockKey);
            }
          } catch {
            // Lock expires automatically after 10s TTL
          }
        }
      }
    });

  try {
    return await task;
  } finally {
    releaseLock!();
    if (actorLockMap.get(actorKey) === currentLock) {
      actorLockMap.delete(actorKey);
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Content-Hash & Shared Deck Cache Engine                                   */
/* -------------------------------------------------------------------------- */

export function computeContentHash(input: {
  normalizedText: string;
  pageCount?: number | null;
  imageHashes?: string[];
}): string {
  const normText = input.normalizedText.replace(/\r\n/g, "\n").trim();
  const sortedImages = input.imageHashes ? [...input.imageHashes].sort() : [];
  const payload = JSON.stringify({
    text: normText,
    pages: input.pageCount ?? null,
    images: sortedImages,
  });
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export function computeFileSha256(buffer: ArrayBuffer | Uint8Array | Buffer): string {
  let nodeBuf: Buffer;
  if (Buffer.isBuffer(buffer)) {
    nodeBuf = buffer;
  } else if (buffer instanceof ArrayBuffer) {
    nodeBuf = Buffer.from(buffer);
  } else if (ArrayBuffer.isView(buffer)) {
    nodeBuf = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  } else {
    nodeBuf = Buffer.from(buffer as unknown as ArrayBuffer);
  }
  return createHash("sha256").update(nodeBuf).digest("hex");
}

export type SharedDeckProjection = "full" | "quiz" | "notes";

const SHARED_DECK_CACHE_BASE_COLUMNS =
  "id, content_hash, file_sha256, language, mode, focus_hash, pipeline_version, served_generator_model, served_verifier_model, study_metadata, hit_count, created_at";

const SHARED_DECK_CACHE_SELECT_BY_PROJECTION: Record<SharedDeckProjection, string> = {
  full: `${SHARED_DECK_CACHE_BASE_COLUMNS}, question_pool, clutch_note`,
  quiz: `${SHARED_DECK_CACHE_BASE_COLUMNS}, question_pool`,
  notes: `${SHARED_DECK_CACHE_BASE_COLUMNS}, clutch_note`,
};

export interface SharedDeckCacheEntry {
  id?: string;
  contentHash: string;
  fileSha256?: string | null;
  language: string;
  mode: string;
  focusHash: string;
  pipelineVersion: string;
  servedGeneratorModel?: string | null;
  servedVerifierModel?: string | null;
  questionPool: any[];
  studyMetadata?: Record<string, any>;
  clutchNote?: any;
  hitCount: number;
  createdAt?: string;
  updatedAt?: string;
  /** Internal completeness flags so partial DB projections never poison full/opposite memory lookups. */
  _hasQuestionPool?: boolean;
  _hasClutchNote?: boolean;
}

export interface SharedDeckLookupKey {
  contentHash: string;
  language?: string;
  mode?: string;
  focusHash?: string;
  pipelineVersion: string;
  fileSha256?: string | null;
  actorKey?: string | null;
  projection?: SharedDeckProjection;
}

function cloneCacheValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return JSON.parse(JSON.stringify(value)) as T;
  }
}

const sharedDeckMemoryStore = new Map<string, SharedDeckCacheEntry>();
const fileSha256ToCompositeMap = new Map<string, Set<string>>();
const userScopedFileSha256Map = new Map<string, Set<string>>();

export function getSharedDeckMemoryCacheSize(): number {
  return sharedDeckMemoryStore.size;
}

export function getFileSha256ToCompositeMapSize(): number {
  return fileSha256ToCompositeMap.size;
}

function removeKeyFromShaIndex(
  indexMap: Map<string, Set<string>>,
  shaKey: string,
  compositeKey: string,
): void {
  const existing = indexMap.get(shaKey);
  if (!existing) return;
  existing.delete(compositeKey);
  if (existing.size === 0) {
    indexMap.delete(shaKey);
  }
}

function addKeyToShaIndex(
  indexMap: Map<string, Set<string>>,
  shaKey: string,
  compositeKey: string,
): void {
  const existing = indexMap.get(shaKey) ?? new Set<string>();
  existing.add(compositeKey);
  setBoundedMapEntry(indexMap, shaKey, existing, MAX_SHARED_DECK_CACHE_ENTRIES);
}

function setSharedDeckMemoryEntry(
  compositeKey: string,
  entry: SharedDeckCacheEntry,
): void {
  setBoundedMapEntry(
    sharedDeckMemoryStore,
    compositeKey,
    entry,
    MAX_SHARED_DECK_CACHE_ENTRIES,
    (evictedKey, evictedValue) => {
      if (evictedValue?.fileSha256) {
        removeKeyFromShaIndex(fileSha256ToCompositeMap, evictedValue.fileSha256, evictedKey);
        const owner = evictedValue.studyMetadata?.uploadedByUserId;
        if (typeof owner === "string" && owner.trim()) {
          removeKeyFromShaIndex(
            userScopedFileSha256Map,
            `${resolveActorKey(owner)}:${evictedValue.fileSha256}`,
            evictedKey,
          );
        }
      }
    },
  );
  if (entry.fileSha256) {
    const isUnverifiedSha = entry.studyMetadata?.fileSha256Verified === false;
    if (isUnverifiedSha) {
      const owner = entry.studyMetadata?.uploadedByUserId;
      if (typeof owner === "string" && owner.trim()) {
        addKeyToShaIndex(
          userScopedFileSha256Map,
          `${resolveActorKey(owner)}:${entry.fileSha256}`,
          compositeKey,
        );
      }
    } else {
      addKeyToShaIndex(fileSha256ToCompositeMap, entry.fileSha256, compositeKey);
    }
  }
}

function makeCacheCompositeKey(
  contentHash: string,
  language = "en",
  mode = "generate",
  focusHash = "",
  pipelineVersion = "v1",
): string {
  return `${contentHash}:${language}:${mode}:${focusHash}:${pipelineVersion}`;
}

function matchesLookupMetadata(
  match: SharedDeckCacheEntry | undefined,
  lang: string,
  mode: string,
  focus: string,
  pipelineVersion: string,
): match is SharedDeckCacheEntry {
  return Boolean(
    match &&
      match.language === lang &&
      match.mode === mode &&
      match.focusHash === focus &&
      match.pipelineVersion === pipelineVersion,
  );
}

export async function getSharedDeckCache(
  key: SharedDeckLookupKey,
): Promise<SharedDeckCacheEntry | null> {
  const lang = key.language || "en";
  const mode = key.mode || "generate";
  const focus = key.focusHash || "";
  const projection: SharedDeckProjection = key.projection ?? "full";
  const needQuestionPool = projection === "full" || projection === "quiz";
  const needClutchNote = projection === "full" || projection === "notes";
  const selectColumns = SHARED_DECK_CACHE_SELECT_BY_PROJECTION[projection];
  const compositeKey = makeCacheCompositeKey(
    key.contentHash,
    lang,
    mode,
    focus,
    key.pipelineVersion,
  );

  const hasRequiredFields = (entry: SharedDeckCacheEntry | undefined): entry is SharedDeckCacheEntry => {
    if (!entry) return false;
    if (needQuestionPool && entry._hasQuestionPool === false) return false;
    if (needClutchNote && entry._hasClutchNote === false) return false;
    return true;
  };

  // 1. Direct composite lookup in memory (contentHash matched)
  let cached =
    key.contentHash && hasRequiredFields(sharedDeckMemoryStore.get(compositeKey))
      ? sharedDeckMemoryStore.get(compositeKey)
      : undefined;
  let matchedCompositeKey = compositeKey;

  // 2a. Fast-path verified lookup by global fileSha256 in memory
  if (!cached && key.fileSha256) {
    const linkedCompositeKeys = fileSha256ToCompositeMap.get(key.fileSha256);
    if (linkedCompositeKeys) {
      for (const candidateKey of linkedCompositeKeys) {
        const match = sharedDeckMemoryStore.get(candidateKey);
        if (
          matchesLookupMetadata(match, lang, mode, focus, key.pipelineVersion) &&
          match.studyMetadata?.fileSha256Verified !== false &&
          hasRequiredFields(match)
        ) {
          cached = match;
          matchedCompositeKey = candidateKey;
          break;
        }
      }
    }
  }

  // 2b. User-scoped unverified JSON fileSha256 fast-path (isolated strictly to owning actor)
  if (!cached && key.fileSha256 && key.actorKey) {
    const actorScopedKey = `${resolveActorKey(key.actorKey)}:${key.fileSha256}`;
    const userLinkedKeys = userScopedFileSha256Map.get(actorScopedKey);
    if (userLinkedKeys) {
      for (const candidateKey of userLinkedKeys) {
        const match = sharedDeckMemoryStore.get(candidateKey);
        if (
          matchesLookupMetadata(match, lang, mode, focus, key.pipelineVersion) &&
          typeof match.studyMetadata?.uploadedByUserId === "string" &&
          resolveActorKey(match.studyMetadata.uploadedByUserId) === resolveActorKey(key.actorKey) &&
          hasRequiredFields(match)
        ) {
          cached = match;
          matchedCompositeKey = candidateKey;
          break;
        }
      }
    }
  }

  // 3. If found in memory, bump hit count, refresh LRU and return deep clone
  if (cached) {
    cached.hitCount += 1;
    cached.updatedAt = new Date().toISOString();
    setSharedDeckMemoryEntry(matchedCompositeKey, cached);
    if (isSupabaseServerConfigured() && cached.id) {
      try {
        const supabase = getSupabaseServerClient();
        if (supabase) {
          void supabase
            .from("shared_deck_cache")
            .update({ hit_count: cached.hitCount, updated_at: cached.updatedAt })
            .eq("id", cached.id);
        }
      } catch {
        // ignore background sync errors
      }
    }
    return cloneCacheValue(cached);
  }

  // 4. Supabase cloud lookup if configured
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        let { data } = key.contentHash
          ? await supabase
              .from("shared_deck_cache")
              .select(selectColumns)
              .eq("content_hash", key.contentHash)
              .eq("language", lang)
              .eq("mode", mode)
              .eq("focus_hash", focus)
              .eq("pipeline_version", key.pipelineVersion)
              .maybeSingle()
          : { data: null };

        if (!data && key.fileSha256) {
          const res = await supabase
            .from("shared_deck_cache")
            .select(selectColumns)
            .eq("file_sha256", key.fileSha256)
            .eq("language", lang)
            .eq("mode", mode)
            .eq("focus_hash", focus)
            .eq("pipeline_version", key.pipelineVersion)
            .order("updated_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          const row = res.data as Record<string, any> | null;
          if (row && row.study_metadata?.fileSha256Verified !== false) {
            data = row as any;
          }
        }

        if (data) {
          const row = data as Record<string, any>;
          const existingMem = sharedDeckMemoryStore.get(compositeKey);
          const entry: SharedDeckCacheEntry = {
            id: row.id,
            contentHash: row.content_hash,
            fileSha256: row.file_sha256,
            language: row.language,
            mode: row.mode,
            focusHash: row.focus_hash,
            pipelineVersion: row.pipeline_version,
            servedGeneratorModel: row.served_generator_model,
            servedVerifierModel: row.served_verifier_model,
            questionPool: needQuestionPool
              ? Array.isArray(row.question_pool)
                ? row.question_pool
                : []
              : existingMem?._hasQuestionPool
                ? existingMem.questionPool
                : [],
            studyMetadata: row.study_metadata ?? {},
            clutchNote: needClutchNote
              ? (row.clutch_note ?? null)
              : existingMem?._hasClutchNote
                ? existingMem.clutchNote
                : null,
            hitCount: (row.hit_count ?? 0) + 1,
            createdAt: row.created_at,
            updatedAt: new Date().toISOString(),
            _hasQuestionPool: needQuestionPool || Boolean(existingMem?._hasQuestionPool),
            _hasClutchNote: needClutchNote || Boolean(existingMem?._hasClutchNote),
          };
          setSharedDeckMemoryEntry(compositeKey, cloneCacheValue(entry));
          void supabase
            .from("shared_deck_cache")
            .update({ hit_count: entry.hitCount, updated_at: entry.updatedAt })
            .eq("id", row.id);
          return cloneCacheValue(entry);
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export async function setSharedDeckCache(
  entry: Omit<SharedDeckCacheEntry, "hitCount"> & { hitCount?: number },
): Promise<SharedDeckCacheEntry> {
  const lang = entry.language || "en";
  const mode = entry.mode || "generate";
  const focus = entry.focusHash || "";
  const hitCount = entry.hitCount ?? 0;
  const compositeKey = makeCacheCompositeKey(
    entry.contentHash,
    lang,
    mode,
    focus,
    entry.pipelineVersion,
  );

  const clonedStudyMeta = entry.studyMetadata ? cloneCacheValue(entry.studyMetadata) : {};
  const isUnverifiedSha = clonedStudyMeta?.fileSha256Verified === false;

  const fullEntry: SharedDeckCacheEntry = {
    id: entry.id ?? `cache-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    contentHash: entry.contentHash,
    fileSha256: entry.fileSha256 ?? null,
    language: lang,
    mode,
    focusHash: focus,
    pipelineVersion: entry.pipelineVersion,
    servedGeneratorModel: entry.servedGeneratorModel ?? null,
    servedVerifierModel: entry.servedVerifierModel ?? null,
    questionPool: Array.isArray(entry.questionPool) ? cloneCacheValue(entry.questionPool) : [],
    studyMetadata: clonedStudyMeta,
    clutchNote: entry.clutchNote ? cloneCacheValue(entry.clutchNote) : null,
    hitCount,
    createdAt: entry.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  setSharedDeckMemoryEntry(compositeKey, cloneCacheValue(fullEntry));

  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        const payload = {
          content_hash: fullEntry.contentHash,
          file_sha256: isUnverifiedSha ? null : fullEntry.fileSha256,
          language: fullEntry.language,
          mode: fullEntry.mode,
          focus_hash: fullEntry.focusHash,
          pipeline_version: fullEntry.pipelineVersion,
          served_generator_model: fullEntry.servedGeneratorModel,
          served_verifier_model: fullEntry.servedVerifierModel,
          question_pool: fullEntry.questionPool,
          study_metadata: fullEntry.studyMetadata,
          clutch_note: fullEntry.clutchNote,
          hit_count: fullEntry.hitCount,
          updated_at: fullEntry.updatedAt,
        };
        const { data } = await supabase
          .from("shared_deck_cache")
          .upsert(payload, {
            onConflict: "content_hash,language,mode,focus_hash,pipeline_version",
          })
          .select("id")
          .maybeSingle();

        if (data?.id) {
          fullEntry.id = data.id;
        }
      }
    } catch {
      // ignore
    }
  }

  return cloneCacheValue(fullEntry);
}

export interface CachedParsedDocumentData {
  fileName: string;
  format: "pdf" | "pptx" | "docx" | "txt" | "mixed";
  sources: Array<{ id: string; label: string; text: string }>;
  pageCount: number | null;
  characterCount: number;
  warnings: string[];
  fileSha256: string;
  contentHash: string;
  imageHashes?: string[];
  dedupedSlideCount?: number;
  formulaInventory?: any[];
}

function toCachedParsedDoc(
  cleanSha: string,
  contentHash: string,
  meta: Record<string, any>,
): CachedParsedDocumentData {
  const charCount =
    typeof meta.characterCount === "number" && meta.characterCount > 0
      ? meta.characterCount
      : meta.sources.reduce((sum: number, s: any) => sum + (s.text?.length || 0), 0);
  return {
    fileName: meta.fileName || "lecture-slides.pdf",
    format: meta.format || (meta.fileName?.toLowerCase().endsWith(".pptx") ? "pptx" : "pdf"),
    sources: cloneCacheValue(meta.sources),
    pageCount: typeof meta.slideCount === "number" ? meta.slideCount : meta.sources.length,
    characterCount: charCount,
    warnings: Array.isArray(meta.warnings) ? cloneCacheValue(meta.warnings) : [],
    fileSha256: cleanSha,
    contentHash,
    imageHashes: Array.isArray(meta.imageHashes) ? cloneCacheValue(meta.imageHashes) : undefined,
    dedupedSlideCount: typeof meta.dedupedSlideCount === "number" ? meta.dedupedSlideCount : undefined,
    formulaInventory: Array.isArray(meta.formulaInventory)
      ? cloneCacheValue(meta.formulaInventory)
      : undefined,
  };
}

/**
 * Retrieves a pre-extracted parsed slide deck from the shared deck cache by file SHA-256.
 * Rejects unverified client-supplied SHA-256 entries from cross-user poisoning; unverified
 * entries are only readable by the same authenticated owner when `actorKey` is supplied.
 */
export async function getCachedParsedDocument(
  fileSha256: string,
  actorKey?: string | null,
): Promise<CachedParsedDocumentData | null> {
  if (!fileSha256 || typeof fileSha256 !== "string" || !fileSha256.trim()) {
    return null;
  }
  const cleanSha = fileSha256.trim();

  // 1. Fast-path verified memory lookup via global composite key set
  const linkedKeys = fileSha256ToCompositeMap.get(cleanSha);
  if (linkedKeys) {
    for (const linkedKey of linkedKeys) {
      const entry = sharedDeckMemoryStore.get(linkedKey);
      const meta = entry?.studyMetadata;
      if (
        entry &&
        meta &&
        meta.fileSha256Verified !== false &&
        Array.isArray(meta.sources) &&
        meta.sources.length > 0
      ) {
        return toCachedParsedDoc(cleanSha, entry.contentHash, meta);
      }
    }
  }

  // 2. Scan verified entries in sharedDeckMemoryStore for matching fileSha256
  for (const entry of sharedDeckMemoryStore.values()) {
    if (entry.fileSha256 === cleanSha) {
      const meta = entry.studyMetadata;
      if (
        meta &&
        meta.fileSha256Verified !== false &&
        Array.isArray(meta.sources) &&
        meta.sources.length > 0
      ) {
        return toCachedParsedDoc(cleanSha, entry.contentHash, meta);
      }
    }
  }

  // 3. Same-owner lookup for unverified JSON-bridged parsed sources
  if (actorKey) {
    const resolvedActor = resolveActorKey(actorKey);
    const userKeys = userScopedFileSha256Map.get(`${resolvedActor}:${cleanSha}`);
    if (userKeys) {
      for (const uKey of userKeys) {
        const entry = sharedDeckMemoryStore.get(uKey);
        const meta = entry?.studyMetadata;
        if (
          entry &&
          meta &&
          typeof meta.uploadedByUserId === "string" &&
          resolveActorKey(meta.uploadedByUserId) === resolvedActor &&
          Array.isArray(meta.sources) &&
          meta.sources.length > 0
        ) {
          return toCachedParsedDoc(cleanSha, entry.contentHash, meta);
        }
      }
    }
  }

  // 4. Cloud Supabase lookup if configured (skip unverified entries)
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        const { data } = await supabase
          .from("shared_deck_cache")
          .select("content_hash, file_sha256, study_metadata")
          .eq("file_sha256", cleanSha)
          .limit(5);

        if (Array.isArray(data)) {
          for (const row of data) {
            const meta = row.study_metadata;
            if (
              meta &&
              meta.fileSha256Verified !== false &&
              Array.isArray(meta.sources) &&
              meta.sources.length > 0
            ) {
              return toCachedParsedDoc(cleanSha, row.content_hash, meta);
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

export function sampleQuestionsFromCachedPool<T = any>(
  pool: T[],
  count = 25,
  seed?: number | string,
): T[] {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  if (pool.length <= count) return [...pool];

  const copy = [...pool];

  if (seed !== undefined) {
    let seedNum = 0;
    if (typeof seed === "number") {
      seedNum = seed;
    } else {
      for (let i = 0; i < seed.length; i++) {
        seedNum = (seedNum * 31 + seed.charCodeAt(i)) | 0;
      }
    }

    let s = seedNum >>> 0;
    const rng = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  } else {
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
  }

  return copy.slice(0, count);
}

export function clearSharedDeckCacheForTests(): void {
  sharedDeckMemoryStore.clear();
  fileSha256ToCompositeMap.clear();
  userScopedFileSha256Map.clear();
}

/* -------------------------------------------------------------------------- */
/*  Durable Quota & Cumulative COGS Manager                                   */
/* -------------------------------------------------------------------------- */

export interface UnlockedDeckRecord {
  unlockedAt: string;
  regenerationsUsed: number;
  maxRegenerations: number;
}

export type QuotaActionKind = "deck" | "notes" | "coach" | "ocr";
export type QuotaBottleneckScope = "window" | "weekly" | "cycle";

export const GUEST_TRIAL_MAX_DECKS = 1;

export interface GuestTrialStatus {
  maxDecks: number;
  decksUsed: number;
  remainingDecks: number;
}

export interface ClientQuotaSummary {
  remainingPct: number;
  usedPct: number;
  resetsAt: string | null;
  windowHours: number;
  bottleneckScope: QuotaBottleneckScope;
  mode: CogsBudgetStatus["mode"];
  weeklyRemainingPct?: number;
  weeklyUsedPct?: number;
  weeklyResetsAt?: string | null;
  weeklyWindowHours?: number;
}

export function toClientQuota(
  snapshot: ClientQuotaSummary | RollingQuotaSnapshot,
): ClientQuotaSummary {
  const weeklyRemainingPct =
    typeof snapshot.weeklyRemainingPct === "number"
      ? Math.max(0, Math.min(100, Math.round(snapshot.weeklyRemainingPct)))
      : 100;
  const weeklyUsedPct =
    typeof snapshot.weeklyUsedPct === "number"
      ? Math.max(0, Math.min(100, Math.round(snapshot.weeklyUsedPct)))
      : 100 - weeklyRemainingPct;

  return {
    remainingPct: Math.max(0, Math.min(100, Math.round(snapshot.remainingPct))),
    usedPct: Math.max(0, Math.min(100, Math.round(snapshot.usedPct))),
    resetsAt: snapshot.resetsAt ?? null,
    windowHours: snapshot.windowHours,
    bottleneckScope: snapshot.bottleneckScope,
    mode: snapshot.mode,
    weeklyRemainingPct,
    weeklyUsedPct,
    weeklyResetsAt: snapshot.weeklyResetsAt ?? null,
    weeklyWindowHours: snapshot.weeklyWindowHours ?? 168,
  };
}

export interface RollingQuotaSnapshot extends ClientQuotaSummary {
  windowBudgetUsd: number;
  windowRemainingUsd: number;
  guardBudgetUsd: number;
  guardRemainingUsd: number;
  cycleCeilingUsd: number;
  cycleRemainingUsd: number | null;
  effectiveRemainingUsd: number;
  allowVisionOcr: boolean;
  allowBorderlineVision: boolean;
  useCheaperGeneratorSlug: boolean;
  serveCachedPoolsOnly: boolean;
  degradationStatus: CogsBudgetStatus;
}

export interface UserQuotaLedger {
  userId: string;
  tier: UserTier;
  cogsSpentUsd: number;
  cogsReservedUsd: number;
  cogsCeilingUsd: number;
  windowStartedAt: string;
  windowSpentUsd: number;
  windowReservedUsd: number;
  weeklyStartedAt: string;
  weeklySpentUsd: number;
  weeklyReservedUsd: number;
  deckCreditsUsed: number;
  deckCreditsLimit: number;
  dailyBurstUsed: number;
  dailyBurstDate: string; // YYYY-MM-DD
  unlockedDecks: Record<string, UnlockedDeckRecord>;
  updatedAt?: string;
  decksGeneratedCount?: number;
  estimatedCogsUsd?: number;
}

export interface CheckDeckQuotaOptions {
  actionKind?: QuotaActionKind;
  estimatedCostUsd?: number;
  language?: string;
  mode?: string;
  focusHash?: string;
  pipelineVersion?: string;
  fileSha256?: string | null;
  actorKey?: string | null;
  bypassCache?: boolean;
  region?: BillingRegion | string | null;
  maxDeckCredits?: number;
  overrideLimit?: number;
  burstLimit?: number;
  allowHaikuOverflow?: boolean;
  nowMs?: number;
}

export interface DeckQuotaReservationResult {
  allowed: boolean;
  reserved: boolean;
  reason?:
    | "DAILY_BURST_EXCEEDED"
    | "DECK_CREDITS_EXCEEDED"
    | "COGS_CEILING_EXCEEDED"
    | "QUOTA_EXCEEDED"
    | "REGENERATION_LIMIT_EXCEEDED"
    | "GUEST_TRIAL_EXHAUSTED"
    | "AUTH_REQUIRED";
  cacheHit: boolean;
  creditConsumed: boolean;
  isRegeneration: boolean;
  isHaikuOverflow?: boolean;
  reservedCostUsd?: number;
  creditsUsed: number;
  creditsLimit: number;
  dailyBurstUsed: number;
  dailyBurstLimit: number;
  cogsStatus: CogsBudgetStatus;
  quota: RollingQuotaSnapshot;
  cachedDeck?: SharedDeckCacheEntry | null;
  ledger: UserQuotaLedger;
}

const userQuotaMemoryStore = new Map<string, UserQuotaLedger>();
const userQuotaMemoryTimestamps = new Map<string, number>();
const USER_QUOTA_MEM_TTL_MS = 5_000;

export function getUserQuotaMemoryStoreSize(): number {
  return userQuotaMemoryStore.size;
}

export function computeRollingQuotaSnapshot(
  ledger: UserQuotaLedger,
  tier: ServerTier | UserTier = ledger.tier,
  region: BillingRegion = "VN",
  nowMs: number = Date.now(),
): RollingQuotaSnapshot {
  const userTier = toUserTier(tier);
  const limits = TIER_LIMITS[userTier] ?? TIER_LIMITS.contender;
  const cfg = limits.rollingQuota;
  const tierWindowBudget = getRegionalWindowBudget(userTier, region);
  const tierGuardBudget = getRegionalGuardBudget(userTier, region);
  const tierCycleCeiling = getRegionalCogsCeiling(userTier, region);

  const ledgerCeilingRaw = Number(ledger.cogsCeilingUsd);
  const ledgerCycleCeiling =
    Number.isFinite(ledgerCeilingRaw) && ledgerCeilingRaw >= 0
      ? ledgerCeilingRaw
      : tierCycleCeiling;

  // Apply cycle ceiling on finite paid passes, or if a lower explicit override (e.g. PayOS sandbox $0.05) is present
  const hasLowerExplicitCeiling =
    ledgerCycleCeiling < tierCycleCeiling ||
    (!cfg.cycleCeilingApplies && ledgerCycleCeiling < tierWindowBudget);
  const cycleApplies = cfg.cycleCeilingApplies || hasLowerExplicitCeiling;

  const windowBudgetUsd = cycleApplies
    ? Math.min(tierWindowBudget, ledgerCycleCeiling)
    : tierWindowBudget;
  const guardBudgetUsd = cycleApplies
    ? Math.min(tierGuardBudget, ledgerCycleCeiling)
    : tierGuardBudget;

  const primaryDurationMs = cfg.primaryWindowHours * 3_600_000;
  const guardDurationMs = cfg.guardWindowHours * 3_600_000;

  const parsedWindowStart = Date.parse(ledger.windowStartedAt || "");
  const windowStartMs = Number.isFinite(parsedWindowStart) ? parsedWindowStart : nowMs;
  const windowExpired = nowMs - windowStartMs >= primaryDurationMs;
  const activeWindowSpent = windowExpired ? 0 : Math.max(0, ledger.windowSpentUsd ?? 0);
  const activeWindowReserved = windowExpired ? 0 : Math.max(0, ledger.windowReservedUsd ?? 0);

  const parsedWeeklyStart = Date.parse(ledger.weeklyStartedAt || "");
  const weeklyStartMs = Number.isFinite(parsedWeeklyStart) ? parsedWeeklyStart : nowMs;
  const weeklyExpired = nowMs - weeklyStartMs >= guardDurationMs;
  const activeWeeklySpent = weeklyExpired ? 0 : Math.max(0, ledger.weeklySpentUsd ?? 0);
  const activeWeeklyReserved = weeklyExpired ? 0 : Math.max(0, ledger.weeklyReservedUsd ?? 0);

  const windowRemainingUsd = Math.max(
    0,
    Number((windowBudgetUsd - activeWindowSpent - activeWindowReserved).toFixed(6)),
  );
  const windowRatio = windowBudgetUsd > 0 ? windowRemainingUsd / windowBudgetUsd : 0;

  const guardRemainingUsd = Math.max(
    0,
    Number((guardBudgetUsd - activeWeeklySpent - activeWeeklyReserved).toFixed(6)),
  );
  const guardRatio = guardBudgetUsd > 0 ? guardRemainingUsd / guardBudgetUsd : 0;

  const cycleSpent = Math.max(0, ledger.cogsSpentUsd ?? 0);
  const cycleReserved = Math.max(0, ledger.cogsReservedUsd ?? 0);
  const cycleRemainingUsd = cycleApplies
    ? Math.max(0, Number((ledgerCycleCeiling - cycleSpent - cycleReserved).toFixed(6)))
    : null;
  const cycleRatio = cycleApplies
    ? ledgerCycleCeiling > 0
      ? cycleRemainingUsd! / ledgerCycleCeiling
      : 0
    : 1;

  // Pick the tightest remaining ratio as the active bottleneck for the Antigravity-style % meter
  type Candidate = {
    scope: QuotaBottleneckScope;
    ratio: number;
    remainingUsd: number;
    spentUsd: number;
    reservedUsd: number;
    budgetUsd: number;
    resetsAt: string | null;
    windowHours: number;
  };

  const effectiveWindowResetMs = windowExpired
    ? nowMs + primaryDurationMs
    : windowStartMs + primaryDurationMs;
  const effectiveWeeklyResetMs = weeklyExpired
    ? nowMs + guardDurationMs
    : weeklyStartMs + guardDurationMs;

  const candidates: Candidate[] = [
    {
      scope: "window",
      ratio: windowRatio,
      remainingUsd: windowRemainingUsd,
      spentUsd: activeWindowSpent,
      reservedUsd: activeWindowReserved,
      budgetUsd: windowBudgetUsd,
      resetsAt: new Date(effectiveWindowResetMs).toISOString(),
      windowHours: cfg.primaryWindowHours,
    },
    {
      scope: "weekly",
      ratio: guardRatio,
      remainingUsd: guardRemainingUsd,
      spentUsd: activeWeeklySpent,
      reservedUsd: activeWeeklyReserved,
      budgetUsd: guardBudgetUsd,
      resetsAt: new Date(effectiveWeeklyResetMs).toISOString(),
      windowHours: cfg.guardWindowHours,
    },
  ];

  if (cycleApplies && cycleRemainingUsd !== null) {
    candidates.push({
      scope: "cycle",
      ratio: cycleRatio,
      remainingUsd: cycleRemainingUsd,
      spentUsd: cycleSpent,
      reservedUsd: cycleReserved,
      budgetUsd: ledgerCycleCeiling,
      resetsAt: null,
      windowHours: cfg.primaryWindowHours,
    });
  }

  let bottleneck = candidates[0];
  for (const cand of candidates.slice(1)) {
    if (cand.remainingUsd < bottleneck.remainingUsd - 1e-6) {
      bottleneck = cand;
    } else if (
      Math.abs(cand.remainingUsd - bottleneck.remainingUsd) <= 1e-6 &&
      cand.scope === "cycle" &&
      cand.remainingUsd <= 0
    ) {
      bottleneck = cand;
    }
  }

  const effectiveRemainingUsd = Number(
    Math.min(
      windowRemainingUsd,
      guardRemainingUsd,
      ...(cycleRemainingUsd !== null ? [cycleRemainingUsd] : []),
    ).toFixed(6),
  );

  // Primary bar tracks the 24h window (or 72h for free contender), capped by weekly/cycle only when their remaining USD is tighter than the 24h window
  const primaryRatio = windowBudgetUsd > 0 ? effectiveRemainingUsd / windowBudgetUsd : 0;
  const rawRemainingPct = Math.round(primaryRatio * 100);
  const hasPrimarySpend = effectiveRemainingUsd < windowBudgetUsd - 1e-6;
  const remainingPct =
    effectiveRemainingUsd <= 0.0005
      ? 0
      : Math.max(1, Math.min(hasPrimarySpend ? 99 : 100, rawRemainingPct));
  const usedPct = 100 - remainingPct;

  // Weekly/guard bar tracks the 7d (168h) paid / 30d (720h) free limit, shown in the Profile dialog
  const weeklyEffectiveRemainingUsd =
    cycleRemainingUsd !== null
      ? Number(Math.min(guardRemainingUsd, cycleRemainingUsd).toFixed(6))
      : guardRemainingUsd;
  const weeklyRatio = guardBudgetUsd > 0 ? weeklyEffectiveRemainingUsd / guardBudgetUsd : 0;
  const weeklyRawRemainingPct = Math.round(weeklyRatio * 100);
  const hasWeeklySpend = weeklyEffectiveRemainingUsd < guardBudgetUsd - 1e-6;
  const weeklyRemainingPct =
    weeklyEffectiveRemainingUsd <= 0.0005
      ? 0
      : Math.max(1, Math.min(hasWeeklySpend ? 99 : 100, weeklyRawRemainingPct));
  const weeklyUsedPct = 100 - weeklyRemainingPct;
  const weeklyResetsAt = new Date(effectiveWeeklyResetMs).toISOString();
  const weeklyWindowHours = cfg.guardWindowHours;

  let degradationStatus = evaluateCogsDegradation(
    bottleneck.spentUsd,
    bottleneck.budgetUsd,
    0,
    bottleneck.reservedUsd,
    region,
  );

  if (remainingPct === 0) {
    degradationStatus = {
      ...degradationStatus,
      mode: "halted",
      allowVisionOcr: false,
      allowBorderlineVision: false,
      allowCrossFamilyVerifier: false,
      useCheaperGeneratorSlug: true,
      conciseExplanations: true,
      serveCachedPoolsOnly: true,
    };
  }

  return {
    remainingPct,
    usedPct,
    resetsAt: bottleneck.resetsAt,
    windowHours: bottleneck.windowHours,
    bottleneckScope: bottleneck.scope,
    mode: degradationStatus.mode,
    weeklyRemainingPct,
    weeklyUsedPct,
    weeklyResetsAt,
    weeklyWindowHours,
    windowBudgetUsd,
    windowRemainingUsd,
    guardBudgetUsd,
    guardRemainingUsd,
    cycleCeilingUsd: ledgerCycleCeiling,
    cycleRemainingUsd,
    effectiveRemainingUsd,
    allowVisionOcr: degradationStatus.allowVisionOcr,
    allowBorderlineVision: degradationStatus.allowBorderlineVision,
    useCheaperGeneratorSlug: degradationStatus.useCheaperGeneratorSlug,
    serveCachedPoolsOnly: degradationStatus.serveCachedPoolsOnly,
    degradationStatus,
  };
}

const SANDBOX_CEILING_EPSILON = 0.001;
const SANDBOX_COGS_CAP_USD = 0.05;
const KNOWN_TIER_COGS_CEILINGS = [0.08, 0.25, 0.85, 1.5];
const TIER_RANK: Record<UserTier, number> = {
  contender: 0,
  cram_pass: 1,
  pro_monthly: 2,
  pro: 3,
  tutor: 4,
};

function isStalePriorTierCeiling(
  rawCeiling: number,
  expectedCeiling: number,
): boolean {
  if (!Number.isFinite(rawCeiling) || rawCeiling <= 0) {
    return true;
  }
  const isExplicitSandboxCap =
    Math.abs(rawCeiling - SANDBOX_COGS_CAP_USD) <= SANDBOX_CEILING_EPSILON;
  if (isExplicitSandboxCap) {
    return false;
  }
  if (rawCeiling >= expectedCeiling - SANDBOX_CEILING_EPSILON) {
    return false;
  }
  return KNOWN_TIER_COGS_CEILINGS.some(
    (c) => Math.abs(rawCeiling - c) <= SANDBOX_CEILING_EPSILON,
  );
}

function refreshLedgerRollover(
  ledger: UserQuotaLedger,
  currentTier: UserTier,
  region: BillingRegion = "VN",
  nowMs: number = Date.now(),
): { ledger: UserQuotaLedger; changed: boolean } {
  const nowIso = new Date(nowMs).toISOString();
  const today = nowIso.slice(0, 10);
  const cfg = (TIER_LIMITS[currentTier] ?? TIER_LIMITS.contender).rollingQuota;
  let changed = false;

  if (ledger.dailyBurstDate !== today) {
    ledger.dailyBurstDate = today;
    ledger.dailyBurstUsed = 0;
    changed = true;
  }

  if (!ledger.windowStartedAt || Number.isNaN(Date.parse(ledger.windowStartedAt))) {
    ledger.windowStartedAt = nowIso;
    ledger.windowSpentUsd = 0;
    ledger.windowReservedUsd = 0;
    changed = true;
  }
  if (!ledger.weeklyStartedAt || Number.isNaN(Date.parse(ledger.weeklyStartedAt))) {
    ledger.weeklyStartedAt = nowIso;
    ledger.weeklySpentUsd = 0;
    ledger.weeklyReservedUsd = 0;
    changed = true;
  }

  let primaryRolled = false;
  const primaryDurationMs = cfg.primaryWindowHours * 3_600_000;
  if (nowMs - Date.parse(ledger.windowStartedAt) >= primaryDurationMs) {
    ledger.windowStartedAt = nowIso;
    ledger.windowSpentUsd = 0;
    ledger.windowReservedUsd = 0;
    primaryRolled = true;
    changed = true;
  }

  let guardRolled = false;
  const guardDurationMs = cfg.guardWindowHours * 3_600_000;
  if (nowMs - Date.parse(ledger.weeklyStartedAt) >= guardDurationMs) {
    ledger.weeklyStartedAt = nowIso;
    ledger.weeklySpentUsd = 0;
    ledger.weeklyReservedUsd = 0;
    guardRolled = true;
    changed = true;
  }

  if (primaryRolled && guardRolled && (ledger.cogsReservedUsd ?? 0) > 0) {
    ledger.cogsReservedUsd = 0;
    changed = true;
  }

  if (ledger.tier !== currentTier) {
    const isUpgrade =
      (TIER_RANK[currentTier] ?? 0) > (TIER_RANK[ledger.tier] ?? 0);
    ledger.tier = currentTier;
    ledger.cogsCeilingUsd = getRegionalCogsCeiling(currentTier, region);
    if (isUpgrade) {
      ledger.windowStartedAt = nowIso;
      ledger.windowSpentUsd = 0;
      ledger.windowReservedUsd = 0;
      ledger.weeklyStartedAt = nowIso;
      ledger.weeklySpentUsd = 0;
      ledger.weeklyReservedUsd = 0;
      ledger.cogsReservedUsd = 0;
    }
    changed = true;
  } else if (
    isStalePriorTierCeiling(
      Number(ledger.cogsCeilingUsd),
      getRegionalCogsCeiling(currentTier, region),
    )
  ) {
    ledger.cogsCeilingUsd = getRegionalCogsCeiling(currentTier, region);
    changed = true;
  }

  ledger.decksGeneratedCount = ledger.deckCreditsUsed;
  ledger.estimatedCogsUsd = ledger.cogsSpentUsd;
  if (changed) {
    ledger.updatedAt = nowIso;
  }
  return { ledger, changed };
}

export async function getUserQuotaLedger(
  actor: ActorIdentifier,
  tier: ServerTier | UserTier = "contender",
  region: BillingRegion = "VN",
  nowMs: number = Date.now(),
): Promise<UserQuotaLedger> {
  const actorKey = resolveActorKey(actor);
  const effectiveTier =
    typeof actor === "object" && actor !== null && actor.tier
      ? actor.tier
      : tier;
  const userTier = toUserTier(effectiveTier);
  const effectiveCeiling = getRegionalCogsCeiling(userTier, region);

  // 1. Check in-memory store (bypass during distributed lock or TTL expiry in prod)
  const bypassLocalForDistributedLock = Boolean(redis) && activeLockActors.has(actorKey);
  const existing = bypassLocalForDistributedLock
    ? undefined
    : userQuotaMemoryStore.get(actorKey);
  const recordedAt = existing ? userQuotaMemoryTimestamps.get(actorKey) ?? 0 : 0;
  const isStaleInProd =
    process.env.NODE_ENV === "production" &&
    (Boolean(redis) || isSupabaseServerConfigured()) &&
    nowMs - recordedAt > USER_QUOTA_MEM_TTL_MS;

  if (existing && !isStaleInProd) {
    const { ledger: refreshed, changed } = refreshLedgerRollover(
      existing,
      userTier,
      region,
      nowMs,
    );
    if (changed) {
      await saveUserQuotaLedger(refreshed, nowMs);
    } else {
      setBoundedMapEntry(
        userQuotaMemoryStore,
        actorKey,
        refreshed,
        MAX_USER_QUOTA_LEDGER_ENTRIES,
      );
      userQuotaMemoryTimestamps.set(actorKey, nowMs);
    }
    return refreshed;
  }

  // 2. Check Upstash Redis
  if (redis) {
    try {
      const raw = await redis.get<string | UserQuotaLedger>(`clutch:quota:ledger:${actorKey}`);
      if (raw) {
        const parsed: UserQuotaLedger = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (isStalePriorTierCeiling(Number(parsed.cogsCeilingUsd), effectiveCeiling)) {
          parsed.cogsCeilingUsd = effectiveCeiling;
        }
        const { ledger: refreshed, changed } = refreshLedgerRollover(
          parsed,
          userTier,
          region,
          nowMs,
        );
        if (changed) {
          await saveUserQuotaLedger(refreshed, nowMs);
        } else {
          setBoundedMapEntry(
            userQuotaMemoryStore,
            actorKey,
            refreshed,
            MAX_USER_QUOTA_LEDGER_ENTRIES,
          );
          userQuotaMemoryTimestamps.set(actorKey, nowMs);
        }
        return refreshed;
      }
    } catch {
      // ignore
    }
  }

  // 3. Check Supabase
  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        let { data } = await supabase
          .from("user_quota_ledgers")
          .select("*")
          .eq("user_id", actorKey)
          .maybeSingle();

        if (!data && actorKey.startsWith("user:")) {
          const rawId = actorKey.slice(5);
          const legacyRes = await supabase
            .from("user_quota_ledgers")
            .select("*")
            .eq("user_id", rawId)
            .maybeSingle();
          data = legacyRes.data;
        }

        if (data) {
          const fallbackIso = data.updated_at || new Date(nowMs).toISOString();
          const rawDbCeiling = Number(data.cogs_ceiling_usd ?? effectiveCeiling);
          const repairedCeiling = isStalePriorTierCeiling(rawDbCeiling, effectiveCeiling)
            ? effectiveCeiling
            : rawDbCeiling;
          const parsed: UserQuotaLedger = {
            userId: actorKey,
            tier: (data.tier as UserTier) ?? userTier,
            cogsSpentUsd: Number(data.cogs_spent_usd ?? data.estimated_cogs_usd ?? 0),
            estimatedCogsUsd: Number(data.estimated_cogs_usd ?? data.cogs_spent_usd ?? 0),
            cogsReservedUsd: Number(data.cogs_reserved_usd ?? 0),
            cogsCeilingUsd: repairedCeiling,
            windowStartedAt: data.window_started_at ?? fallbackIso,
            windowSpentUsd: Number(data.window_spent_usd ?? data.cogs_spent_usd ?? 0),
            windowReservedUsd: Number(data.window_reserved_usd ?? 0),
            weeklyStartedAt: data.weekly_started_at ?? fallbackIso,
            weeklySpentUsd: Number(data.weekly_spent_usd ?? data.cogs_spent_usd ?? 0),
            weeklyReservedUsd: Number(data.weekly_reserved_usd ?? 0),
            deckCreditsUsed: Number(data.deck_credits_used ?? data.decks_generated_count ?? 0),
            decksGeneratedCount: Number(data.decks_generated_count ?? data.deck_credits_used ?? 0),
            deckCreditsLimit: Number(data.deck_credits_limit ?? 0),
            dailyBurstUsed: Number(data.daily_burst_used ?? 0),
            dailyBurstDate: data.daily_burst_date ?? new Date(nowMs).toISOString().slice(0, 10),
            unlockedDecks: (data.unlocked_decks as Record<string, UnlockedDeckRecord>) ?? {},
            updatedAt: data.updated_at,
          };
          const { ledger: refreshed, changed } = refreshLedgerRollover(
            parsed,
            userTier,
            region,
            nowMs,
          );
          if (changed) {
            await saveUserQuotaLedger(refreshed, nowMs);
          } else {
            setBoundedMapEntry(
              userQuotaMemoryStore,
              actorKey,
              refreshed,
              MAX_USER_QUOTA_LEDGER_ENTRIES,
            );
            userQuotaMemoryTimestamps.set(actorKey, nowMs);
          }
          return refreshed;
        }
      }
    } catch {
      // ignore
    }
  }

  // 4. Default fresh ledger
  const nowIso = new Date(nowMs).toISOString();
  const today = nowIso.slice(0, 10);
  const fresh: UserQuotaLedger = {
    userId: actorKey,
    tier: userTier,
    cogsSpentUsd: 0,
    estimatedCogsUsd: 0,
    cogsReservedUsd: 0,
    cogsCeilingUsd: effectiveCeiling,
    windowStartedAt: nowIso,
    windowSpentUsd: 0,
    windowReservedUsd: 0,
    weeklyStartedAt: nowIso,
    weeklySpentUsd: 0,
    weeklyReservedUsd: 0,
    deckCreditsUsed: 0,
    decksGeneratedCount: 0,
    deckCreditsLimit: 0,
    dailyBurstUsed: 0,
    dailyBurstDate: today,
    unlockedDecks: {},
    updatedAt: nowIso,
  };
  setBoundedMapEntry(
    userQuotaMemoryStore,
    actorKey,
    fresh,
    MAX_USER_QUOTA_LEDGER_ENTRIES,
  );
  userQuotaMemoryTimestamps.set(actorKey, nowMs);
  return fresh;
}

export async function getRollingQuotaSnapshot(
  actor: ActorIdentifier,
  tier: ServerTier | UserTier = "contender",
  region: BillingRegion = "VN",
  nowMs: number = Date.now(),
): Promise<RollingQuotaSnapshot> {
  const userTier = toUserTier(
    typeof actor === "object" && actor !== null && actor.tier ? actor.tier : tier,
  );
  const ledger = await getUserQuotaLedger(actor, userTier, region, nowMs);
  return computeRollingQuotaSnapshot(ledger, userTier, region, nowMs);
}

/**
 * Returns the 1-deck guest trial status for an unauthenticated IP.
 */
export async function getGuestTrialStatus(
  ip: string,
  region: BillingRegion = "VN",
): Promise<GuestTrialStatus> {
  const ledger = await getUserQuotaLedger({ ip }, "contender", region);
  const decksUsed = Math.min(
    GUEST_TRIAL_MAX_DECKS,
    Math.max(0, Number(ledger.deckCreditsUsed ?? 0)),
  );
  return {
    maxDecks: GUEST_TRIAL_MAX_DECKS,
    decksUsed,
    remainingDecks: Math.max(0, GUEST_TRIAL_MAX_DECKS - decksUsed),
  };
}

/**
 * Atomically consumes the single 1-deck guest trial slot for an unauthenticated IP
 * (used on shared-cache hits where no LLM cost reservation occurs).
 */
export async function consumeGuestTrialSlot(
  ip: string,
  region: BillingRegion = "VN",
): Promise<{ allowed: boolean; guestTrial: GuestTrialStatus }> {
  const actorKey = resolveActorKey({ ip });
  return withActorQuotaLock(actorKey, async () => {
    const ledger = await getUserQuotaLedger(actorKey, "contender", region);
    const used = Math.max(0, Number(ledger.deckCreditsUsed ?? 0));
    if (used >= GUEST_TRIAL_MAX_DECKS) {
      return {
        allowed: false,
        guestTrial: {
          maxDecks: GUEST_TRIAL_MAX_DECKS,
          decksUsed: GUEST_TRIAL_MAX_DECKS,
          remainingDecks: 0,
        },
      };
    }

    ledger.deckCreditsUsed = used + 1;
    ledger.decksGeneratedCount = ledger.deckCreditsUsed;
    ledger.dailyBurstUsed = (ledger.dailyBurstUsed ?? 0) + 1;
    await saveUserQuotaLedger(ledger);

    return {
      allowed: true,
      guestTrial: {
        maxDecks: GUEST_TRIAL_MAX_DECKS,
        decksUsed: GUEST_TRIAL_MAX_DECKS,
        remainingDecks: 0,
      },
    };
  });
}

/**
 * Marks the IP's 1-deck guest trial as consumed after an authenticated user on
 * that IP uses AI generation, preventing sign-out double-dipping.
 */
export async function markGuestTrialUsedForIp(
  ip: string,
  region: BillingRegion = "VN",
): Promise<void> {
  if (!ip || !ip.trim()) return;
  const actorKey = resolveActorKey({ ip });
  await withActorQuotaLock(actorKey, async () => {
    const ledger = await getUserQuotaLedger(actorKey, "contender", region);
    if ((ledger.deckCreditsUsed ?? 0) < GUEST_TRIAL_MAX_DECKS) {
      ledger.deckCreditsUsed = GUEST_TRIAL_MAX_DECKS;
      ledger.decksGeneratedCount = ledger.deckCreditsUsed;
      await saveUserQuotaLedger(ledger);
    }
  });
}

export async function saveUserQuotaLedger(
  ledger: UserQuotaLedger,
  nowMs: number = Date.now(),
): Promise<void> {
  const actorKey = resolveActorKey(ledger.userId);
  ledger.userId = actorKey;
  ledger.decksGeneratedCount = ledger.deckCreditsUsed;
  ledger.estimatedCogsUsd = ledger.cogsSpentUsd;
  ledger.updatedAt = new Date(nowMs).toISOString();

  setBoundedMapEntry(
    userQuotaMemoryStore,
    actorKey,
    {
      ...ledger,
      unlockedDecks: { ...ledger.unlockedDecks },
    },
    MAX_USER_QUOTA_LEDGER_ENTRIES,
  );
  userQuotaMemoryTimestamps.set(actorKey, nowMs);

  if (redis) {
    try {
      await redis.set(`clutch:quota:ledger:${actorKey}`, JSON.stringify(ledger), {
        ex: 120 * 24 * 60 * 60, // 120 days TTL
      });
    } catch {
      // ignore
    }
  }

  if (isSupabaseServerConfigured()) {
    try {
      const supabase = getSupabaseServerClient();
      if (supabase) {
        const legacyPayload = {
          user_id: actorKey,
          tier: ledger.tier,
          cogs_spent_usd: ledger.cogsSpentUsd,
          cogs_reserved_usd: ledger.cogsReservedUsd,
          cogs_ceiling_usd: ledger.cogsCeilingUsd,
          deck_credits_used: ledger.deckCreditsUsed,
          deck_credits_limit: ledger.deckCreditsLimit,
          daily_burst_used: ledger.dailyBurstUsed,
          daily_burst_date: ledger.dailyBurstDate,
          unlocked_decks: ledger.unlockedDecks,
          updated_at: ledger.updatedAt,
        };
        const fullPayload = {
          ...legacyPayload,
          window_started_at: ledger.windowStartedAt,
          window_spent_usd: ledger.windowSpentUsd,
          window_reserved_usd: ledger.windowReservedUsd,
          weekly_started_at: ledger.weeklyStartedAt,
          weekly_spent_usd: ledger.weeklySpentUsd,
          weekly_reserved_usd: ledger.weeklyReservedUsd,
        };
        const { error: upsertErr } = await supabase
          .from("user_quota_ledgers")
          .upsert(fullPayload);
        if (upsertErr) {
          const { error: fallbackErr } = await supabase
            .from("user_quota_ledgers")
            .upsert(legacyPayload);
          if (fallbackErr) {
            console.warn(
              "[QuotaLedger] Supabase upsert failed:",
              fallbackErr.message ?? upsertErr.message,
            );
          }
        }
      }
    } catch (err) {
      console.warn("[QuotaLedger] Supabase upsert error:", err);
    }
  }
}

/**
 * Invalidates cached quota ledgers in local memory and Redis.
 * Called immediately upon plan upgrade or renewal fulfillment so cached quota state is never stale.
 */
export async function invalidateUserQuotaLedgerCache(
  userIdOrActorKey: string,
): Promise<void> {
  if (!userIdOrActorKey || typeof userIdOrActorKey !== "string") {
    return;
  }
  const cleanKey = userIdOrActorKey.trim();
  if (!cleanKey) {
    return;
  }

  const candidateKeys =
    cleanKey.startsWith("user:") || cleanKey.startsWith("ip:")
      ? [cleanKey]
      : [`user:${cleanKey}`, cleanKey];

  for (const key of candidateKeys) {
    userQuotaMemoryStore.delete(key);
    userQuotaMemoryTimestamps.delete(key);
  }

  const client = getRedisClient();
  if (client) {
    try {
      await Promise.all(
        candidateKeys.map((k) => client.del(`clutch:quota:ledger:${k}`)),
      );
    } catch {
      // Swallowing transient Redis errors cleanly without throwing
    }
  }
}

/**
 * Checks and reserves unified Antigravity-style rolling quota for Decks, Clutch Notes, Vision OCR, or AI Coach.
 * Wrapped with withActorQuotaLock to serialize concurrent requests per actor and eliminate TOCTOU races (SA-09).
 */
export async function checkAndReserveDeckQuota(
  actor: ActorIdentifier,
  tier: ServerTier | UserTier = "contender",
  contentHash: string,
  options?: CheckDeckQuotaOptions,
): Promise<DeckQuotaReservationResult> {
  assertProductionRateLimitConfig();
  const actorKey = resolveActorKey(actor);
  const effectiveTier: ServerTier | UserTier =
    typeof actor === "object" && actor !== null && actor.tier
      ? (actor.tier as ServerTier | UserTier)
      : tier;
  const effectiveRegion: BillingRegion =
    (options?.region as BillingRegion) ??
    (typeof actor === "object" && actor !== null && actor.region ? (actor.region as BillingRegion) : "VN");
  const actionKind: QuotaActionKind = options?.actionKind ?? "deck";
  const nowMs = options?.nowMs ?? Date.now();

  return withActorQuotaLock(actorKey, async () => {
    const isGuestActor = effectiveTier === "guest";
    const userTier = toUserTier(effectiveTier);
    const isPaid =
      userTier === "cram_pass" ||
      userTier === "pro_monthly" ||
      userTier === "pro" ||
      userTier === "tutor";
    const limits = TIER_LIMITS[userTier];
    const ledger = await getUserQuotaLedger(actorKey, userTier, effectiveRegion, nowMs);
    const baseQuota = computeRollingQuotaSnapshot(ledger, userTier, effectiveRegion, nowMs);

    if (isGuestActor && (actionKind === "coach" || actionKind === "notes")) {
      return {
        allowed: false,
        reserved: false,
        reason: "AUTH_REQUIRED",
        cacheHit: false,
        creditConsumed: false,
        isRegeneration: false,
        isHaikuOverflow: false,
        creditsUsed: ledger.deckCreditsUsed,
        creditsLimit: GUEST_TRIAL_MAX_DECKS,
        dailyBurstUsed: ledger.dailyBurstUsed,
        dailyBurstLimit: 0,
        cogsStatus: baseQuota.degradationStatus,
        quota: baseQuota,
        ledger,
      };
    }

    if (isGuestActor && (ledger.deckCreditsUsed ?? 0) >= GUEST_TRIAL_MAX_DECKS) {
      return {
        allowed: false,
        reserved: false,
        reason: "GUEST_TRIAL_EXHAUSTED",
        cacheHit: false,
        creditConsumed: false,
        isRegeneration: false,
        isHaikuOverflow: false,
        creditsUsed: ledger.deckCreditsUsed,
        creditsLimit: GUEST_TRIAL_MAX_DECKS,
        dailyBurstUsed: ledger.dailyBurstUsed,
        dailyBurstLimit: 0,
        cogsStatus: baseQuota.degradationStatus,
        quota: baseQuota,
        ledger,
      };
    }

    // 1. Check if contentHash exists in shared_deck_cache (unless bypassCache requested)
    let cachedDeck: SharedDeckCacheEntry | null = null;
    if (!options?.bypassCache && (actionKind === "deck" || actionKind === "notes")) {
      if (options?.pipelineVersion) {
        cachedDeck = await getSharedDeckCache({
          contentHash,
          language: options.language,
          mode: options.mode,
          focusHash: options.focusHash,
          pipelineVersion: options.pipelineVersion,
          fileSha256: options.fileSha256,
          actorKey: options.actorKey ?? actorKey,
        });
      } else if (actionKind === "deck") {
        for (const [cKey, entry] of sharedDeckMemoryStore.entries()) {
          if (entry.contentHash === contentHash) {
            cachedDeck = cloneCacheValue(entry);
            setSharedDeckMemoryEntry(cKey, entry);
            break;
          }
        }
      }
    }

    // Shared Cache Hit: consumes 0% quota and incurs $0.00 COGS even when quota is at 0%
    // Guests still consume their 1-deck lifetime trial slot so cache hits cannot bypass the 1-deck cap.
    if (cachedDeck) {
      let guestCreditConsumed = false;
      if (isGuestActor && actionKind === "deck") {
        ledger.deckCreditsUsed += 1;
        ledger.decksGeneratedCount = ledger.deckCreditsUsed;
        ledger.dailyBurstUsed += 1;
        await saveUserQuotaLedger(ledger);
        guestCreditConsumed = true;
      }

      return {
        allowed: true,
        reserved: false,
        cacheHit: true,
        creditConsumed: guestCreditConsumed,
        isRegeneration: false,
        isHaikuOverflow: false,
        reservedCostUsd: 0,
        creditsUsed: ledger.deckCreditsUsed,
        creditsLimit: isGuestActor ? GUEST_TRIAL_MAX_DECKS : 0,
        dailyBurstUsed: ledger.dailyBurstUsed,
        dailyBurstLimit: 0,
        cogsStatus: baseQuota.degradationStatus,
        quota: baseQuota,
        cachedDeck,
        ledger,
      };
    }

    // 2. For decks: check if contentHash was already unlocked and enforce freeRegenerationsPerDeck
    if (actionKind === "deck") {
      const existingUnlock = ledger.unlockedDecks[contentHash];
      if (existingUnlock) {
        const tierLimits = limits;
        const currentUnlockMax = existingUnlock.maxRegenerations ?? tierLimits.freeRegenerationsPerDeck;
        const effectiveAllowedRegenerations = Math.max(
          currentUnlockMax,
          tierLimits.freeRegenerationsPerDeck,
        );
        if (tierLimits.freeRegenerationsPerDeck > currentUnlockMax) {
          existingUnlock.maxRegenerations = tierLimits.freeRegenerationsPerDeck;
          await saveUserQuotaLedger(ledger);
        }

        if (existingUnlock.regenerationsUsed >= effectiveAllowedRegenerations) {
          return {
            allowed: false,
            reserved: false,
            reason: "REGENERATION_LIMIT_EXCEEDED",
            cacheHit: false,
            creditConsumed: false,
            isRegeneration: true,
            isHaikuOverflow: false,
            creditsUsed: ledger.deckCreditsUsed,
            creditsLimit: 0,
            dailyBurstUsed: ledger.dailyBurstUsed,
            dailyBurstLimit: 0,
            cogsStatus: baseQuota.degradationStatus,
            quota: baseQuota,
            ledger,
          };
        }

        const rawRegenCost = options?.estimatedCostUsd ?? (userTier === "contender" ? 0.01 : 0.02);
        const minRegenHeadroom = 0.005;
        if (baseQuota.mode === "halted" || baseQuota.effectiveRemainingUsd < minRegenHeadroom) {
          return {
            allowed: false,
            reserved: false,
            reason: "COGS_CEILING_EXCEEDED",
            cacheHit: false,
            creditConsumed: false,
            isRegeneration: true,
            isHaikuOverflow: false,
            creditsUsed: ledger.deckCreditsUsed,
            creditsLimit: 0,
            dailyBurstUsed: ledger.dailyBurstUsed,
            dailyBurstLimit: 0,
            cogsStatus: { ...baseQuota.degradationStatus, mode: "halted", serveCachedPoolsOnly: true },
            quota: baseQuota,
            ledger,
          };
        }

        const reservedCostUsd = Number(Math.min(rawRegenCost, baseQuota.effectiveRemainingUsd).toFixed(6));
        existingUnlock.regenerationsUsed += 1;
        ledger.windowReservedUsd = Number(((ledger.windowReservedUsd ?? 0) + reservedCostUsd).toFixed(6));
        ledger.weeklyReservedUsd = Number(((ledger.weeklyReservedUsd ?? 0) + reservedCostUsd).toFixed(6));
        ledger.cogsReservedUsd = Number(((ledger.cogsReservedUsd ?? 0) + reservedCostUsd).toFixed(6));
        await saveUserQuotaLedger(ledger);
        const nextQuota = computeRollingQuotaSnapshot(ledger, userTier, effectiveRegion, nowMs);

        return {
          allowed: true,
          reserved: true,
          cacheHit: false,
          creditConsumed: false,
          isRegeneration: true,
          isHaikuOverflow: nextQuota.useCheaperGeneratorSlug,
          reservedCostUsd,
          creditsUsed: ledger.deckCreditsUsed,
          creditsLimit: 0,
          dailyBurstUsed: ledger.dailyBurstUsed,
          dailyBurstLimit: 0,
          cogsStatus: nextQuota.degradationStatus,
          quota: nextQuota,
          ledger,
        };
      }
    }

    // 3. Enforce unified rolling % quota with automatic Eco downgrade on Paid tiers
    let isHaikuOverflow = false;
    let estCost: number;
    let minHeadroom: number;

    if (actionKind === "coach") {
      estCost = options?.estimatedCostUsd ?? 0.004;
      minHeadroom = 0.002;
    } else if (actionKind === "notes") {
      estCost = options?.estimatedCostUsd ?? (userTier === "contender" ? 0.012 : 0.02);
      minHeadroom = 0.004;
    } else if (actionKind === "ocr") {
      estCost = options?.estimatedCostUsd ?? 0.005;
      minHeadroom = 0.001;
    } else {
      // deck
      const preferredCost =
        options?.estimatedCostUsd ?? (userTier === "contender" ? 0.028 : 0.098);
      if (isPaid && (baseQuota.useCheaperGeneratorSlug || baseQuota.effectiveRemainingUsd < preferredCost)) {
        // Auto-step down to Eco Haiku mode when <=30% remains or budget < full Sonnet cost
        isHaikuOverflow = true;
        estCost = Math.min(preferredCost, 0.028);
      } else {
        estCost = preferredCost;
      }
      minHeadroom = userTier === "contender" ? 0.01 : 0.014;
    }

    if (baseQuota.mode === "halted" || baseQuota.effectiveRemainingUsd < minHeadroom) {
      return {
        allowed: false,
        reserved: false,
        reason: "COGS_CEILING_EXCEEDED",
        cacheHit: false,
        creditConsumed: false,
        isRegeneration: false,
        isHaikuOverflow,
        creditsUsed: ledger.deckCreditsUsed,
        creditsLimit: 0,
        dailyBurstUsed: ledger.dailyBurstUsed,
        dailyBurstLimit: 0,
        cogsStatus: { ...baseQuota.degradationStatus, mode: "halted", serveCachedPoolsOnly: true },
        quota: baseQuota,
        ledger,
      };
    }

    const reservedCostUsd = Number(Math.min(estCost, baseQuota.effectiveRemainingUsd).toFixed(6));

    // Reserve across primary rolling window, secondary weekly/monthly guard, and cycle ceiling
    ledger.windowReservedUsd = Number(((ledger.windowReservedUsd ?? 0) + reservedCostUsd).toFixed(6));
    ledger.weeklyReservedUsd = Number(((ledger.weeklyReservedUsd ?? 0) + reservedCostUsd).toFixed(6));
    ledger.cogsReservedUsd = Number(((ledger.cogsReservedUsd ?? 0) + reservedCostUsd).toFixed(6));

    if (actionKind === "deck") {
      ledger.deckCreditsUsed += 1;
      ledger.decksGeneratedCount = ledger.deckCreditsUsed;
      ledger.dailyBurstUsed += 1;
      ledger.unlockedDecks[contentHash] = {
        unlockedAt: new Date(nowMs).toISOString(),
        regenerationsUsed: 0,
        maxRegenerations: limits.freeRegenerationsPerDeck,
      };
    }

    await saveUserQuotaLedger(ledger);
    const nextQuota = computeRollingQuotaSnapshot(ledger, userTier, effectiveRegion, nowMs);
    const effectiveStatus: CogsBudgetStatus =
      isHaikuOverflow || nextQuota.useCheaperGeneratorSlug
        ? { ...nextQuota.degradationStatus, useCheaperGeneratorSlug: true }
        : nextQuota.degradationStatus;

    return {
      allowed: true,
      reserved: true,
      cacheHit: false,
      creditConsumed: true,
      isRegeneration: false,
      isHaikuOverflow: isHaikuOverflow || effectiveStatus.useCheaperGeneratorSlug,
      reservedCostUsd,
      creditsUsed: ledger.deckCreditsUsed,
      creditsLimit: 0,
      dailyBurstUsed: ledger.dailyBurstUsed,
      dailyBurstLimit: 0,
      cogsStatus: effectiveStatus,
      quota: nextQuota,
      ledger,
    };
  });
}

export const checkAndReserveActionQuota = checkAndReserveDeckQuota;

/**
 * Records actual COGS expenditure after AI generation completes, releasing reserved amount
 * across the rolling primary window, weekly/monthly guard window, and cycle ceiling.
 * Serialized per actorKey to eliminate race conditions on cumulative cost totals.
 */
export async function recordDeckGenerationCogs(
  actor: ActorIdentifier,
  tier: ServerTier | UserTier = "contender",
  actualCostUsd: number,
  reservedCostUsd?: number,
  region?: BillingRegion,
  nowMs: number = Date.now(),
): Promise<{ ledger: UserQuotaLedger; cogsStatus: CogsBudgetStatus; quota: RollingQuotaSnapshot }> {
  const actorKey = resolveActorKey(actor);
  const effectiveTier =
    typeof actor === "object" && actor !== null && actor.tier
      ? (actor.tier as ServerTier | UserTier)
      : tier;
  const effectiveRegion: BillingRegion =
    region ??
    (typeof actor === "object" && actor !== null && actor.region ? (actor.region as BillingRegion) : "VN");

  return withActorQuotaLock(actorKey, async () => {
    const userTier = toUserTier(effectiveTier);
    const ledger = await getUserQuotaLedger(actorKey, userTier, effectiveRegion, nowMs);

    const release = reservedCostUsd !== undefined ? reservedCostUsd : actualCostUsd;
    const spend = Math.max(0, Number(actualCostUsd.toFixed(6)));

    ledger.windowReservedUsd = Math.max(0, Number(((ledger.windowReservedUsd ?? 0) - release).toFixed(6)));
    ledger.windowSpentUsd = Number(((ledger.windowSpentUsd ?? 0) + spend).toFixed(6));

    ledger.weeklyReservedUsd = Math.max(0, Number(((ledger.weeklyReservedUsd ?? 0) - release).toFixed(6)));
    ledger.weeklySpentUsd = Number(((ledger.weeklySpentUsd ?? 0) + spend).toFixed(6));

    ledger.cogsReservedUsd = Math.max(0, Number(((ledger.cogsReservedUsd ?? 0) - release).toFixed(6)));
    ledger.cogsSpentUsd = Number(((ledger.cogsSpentUsd ?? 0) + spend).toFixed(6));
    ledger.estimatedCogsUsd = ledger.cogsSpentUsd;
    ledger.updatedAt = new Date(nowMs).toISOString();

    const quota = computeRollingQuotaSnapshot(ledger, userTier, effectiveRegion, nowMs);

    await saveUserQuotaLedger(ledger);
    return { ledger, cogsStatus: quota.degradationStatus, quota };
  });
}

export const recordActionCogs = recordDeckGenerationCogs;

export interface RollbackDeckQuotaParams {
  userId?: string | null;
  ip?: string | null;
  tier?: ServerTier | UserTier | string | null;
  region?: BillingRegion | string | null;
  authToken?: string | null;
  contentHash?: string | null;
  reservedCostUsd?: number | null;
  isRegeneration?: boolean | null;
  actionKind?: QuotaActionKind | null;
}

/**
 * Rolls back a reserved quota hold on upstream AI failure (SA-09, SA2-05).
 * Releases reserved USD across primary window, guard window, and cycle ceiling.
 */
export async function rollbackDeckQuotaReservation(
  actorOrParams: ActorIdentifier | RollbackDeckQuotaParams,
  tier?: ServerTier | UserTier | string | null,
  contentHash?: string | null,
  reservedCostUsd?: number | null,
  region?: BillingRegion | boolean | null,
  isRegeneration?: boolean | BillingRegion | null,
): Promise<{ success: boolean; ledger: UserQuotaLedger; decksGeneratedCount: number }> {
  const actorKey = resolveActorKey(actorOrParams);

  let effectiveTier: ServerTier | UserTier | string | null = tier ?? "contender";
  let targetContentHash: string | null = contentHash ?? null;
  let targetReservedCost: number | null = reservedCostUsd ?? null;
  let isRegen: boolean | null = null;
  let effectiveRegion: BillingRegion = "VN";
  let actionKind: QuotaActionKind = "deck";

  if (typeof region === "boolean") {
    isRegen = region;
  } else if (region && typeof region === "string") {
    effectiveRegion = region as BillingRegion;
  }

  if (typeof isRegeneration === "boolean") {
    isRegen = isRegeneration;
  } else if (typeof isRegeneration === "string" && isRegeneration) {
    effectiveRegion = isRegeneration as BillingRegion;
  }

  if (typeof actorOrParams === "object" && actorOrParams !== null) {
    if ("tier" in actorOrParams && actorOrParams.tier) {
      effectiveTier = actorOrParams.tier;
    }
    if ("contentHash" in actorOrParams && actorOrParams.contentHash) {
      targetContentHash = actorOrParams.contentHash;
    }
    if ("reservedCostUsd" in actorOrParams && actorOrParams.reservedCostUsd !== undefined && actorOrParams.reservedCostUsd !== null) {
      targetReservedCost = actorOrParams.reservedCostUsd;
    }
    if ("isRegeneration" in actorOrParams && actorOrParams.isRegeneration !== undefined && actorOrParams.isRegeneration !== null) {
      isRegen = Boolean(actorOrParams.isRegeneration);
    }
    if ("region" in actorOrParams && actorOrParams.region && typeof actorOrParams.region === "string") {
      effectiveRegion = actorOrParams.region as BillingRegion;
    }
    if ("actionKind" in actorOrParams && actorOrParams.actionKind) {
      actionKind = actorOrParams.actionKind;
    }
  }

  const isRegenActive = Boolean(isRegen);

  return withActorQuotaLock(actorKey, async () => {
    const userTier = toUserTier(effectiveTier);
    const ledger = await getUserQuotaLedger(actorKey, userTier, effectiveRegion);

    if (actionKind === "deck" && !isRegenActive) {
      ledger.deckCreditsUsed = Math.max(0, (ledger.deckCreditsUsed ?? 0) - 1);
      ledger.decksGeneratedCount = ledger.deckCreditsUsed;
      ledger.dailyBurstUsed = Math.max(0, (ledger.dailyBurstUsed ?? 0) - 1);
    }

    const estToRelease =
      typeof targetReservedCost === "number"
        ? targetReservedCost
        : actionKind === "coach"
          ? 0.004
          : userTier === "contender"
            ? (isRegenActive ? 0.01 : 0.02)
            : (isRegenActive ? 0.02 : 0.035);

    ledger.windowReservedUsd = Math.max(
      0,
      Number(((ledger.windowReservedUsd ?? 0) - estToRelease).toFixed(6)),
    );
    ledger.weeklyReservedUsd = Math.max(
      0,
      Number(((ledger.weeklyReservedUsd ?? 0) - estToRelease).toFixed(6)),
    );
    ledger.cogsReservedUsd = Math.max(
      0,
      Number(((ledger.cogsReservedUsd ?? 0) - estToRelease).toFixed(6)),
    );

    if (actionKind === "deck" && targetContentHash && ledger.unlockedDecks[targetContentHash]) {
      if (isRegenActive) {
        ledger.unlockedDecks[targetContentHash].regenerationsUsed = Math.max(
          0,
          (ledger.unlockedDecks[targetContentHash].regenerationsUsed ?? 1) - 1,
        );
      } else if (ledger.unlockedDecks[targetContentHash].regenerationsUsed === 0) {
        delete ledger.unlockedDecks[targetContentHash];
      }
    }

    ledger.updatedAt = new Date().toISOString();
    await saveUserQuotaLedger(ledger);

    return {
      success: true,
      ledger,
      decksGeneratedCount: ledger.deckCreditsUsed,
    };
  });
}

/**
 * Checks notes rate limits with in-process lock to prevent concurrent bypass.
 */
export async function checkNotesRateLimit(
  actor: ActorIdentifier,
  tier?: ServerTier | UserTier | string | null,
): Promise<RateLimitResult> {
  assertProductionRateLimitConfig();
  const actorKey = resolveActorKey(actor);
  const resolvedTier: ServerTier =
    typeof actor === "object" && actor !== null && actor.tier
      ? (actor.tier as ServerTier)
      : ((tier as ServerTier) ?? "contender");

  return withActorQuotaLock(actorKey, async () => {
    return checkRateLimit(actorKey, "notes", resolvedTier);
  });
}

export function resetQuotaLedgersForTests(): void {
  userQuotaMemoryStore.clear();
  userQuotaMemoryTimestamps.clear();
  localMemoryStore.clear();
  sharedDeckMemoryStore.clear();
  fileSha256ToCompositeMap.clear();
  userScopedFileSha256Map.clear();
  actorLockMap.clear();
  activeLockActors.clear();
}
