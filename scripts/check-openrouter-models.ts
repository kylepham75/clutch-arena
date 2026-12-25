/**
 * Live OpenRouter model & ZDR endpoint validator.
 *
 * Verifies every pinned slug referenced in MODEL_ROUTES exists on OpenRouter,
 * supports vision for the `vision` role, supports Zero Data Retention (ZDR)
 * unless exempted, and flags pricing drift against MODEL_PRICE_TABLE.
 *
 * Usage:
 *   npm run check:models
 */

import {
  MODEL_PRICE_TABLE,
  MODEL_ROUTES,
  ZDR_EXEMPT_SLUGS,
  getModelFamily,
} from "../lib/ai/provider";

interface OpenRouterModelEntry {
  id: string;
  name?: string;
  pricing?: {
    prompt?: string;
    completion?: string;
  };
  architecture?: {
    input_modalities?: string[];
  };
}

interface OpenRouterZdrEntry {
  model_id?: string;
}

const MODELS_URL = "https://openrouter.ai/api/v1/models";
const ZDR_URL = "https://openrouter.ai/api/v1/endpoints/zdr";
const PRICE_DRIFT_TOLERANCE_RATIO = 0.05;

function toPerMillion(raw?: string): number | null {
  if (typeof raw !== "string") return null;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Number((parsed * 1_000_000).toFixed(4));
}

function hasSignificantDrift(localRate: number, liveRate: number): boolean {
  if (localRate === 0 && liveRate === 0) return false;
  const base = Math.max(localRate, liveRate);
  return Math.abs(localRate - liveRate) / base > PRICE_DRIFT_TOLERANCE_RATIO;
}

async function fetchJson<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} fetching ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  console.log("[check:models] Fetching live OpenRouter catalog and ZDR endpoints...");

  const [modelsPayload, zdrPayload] = await Promise.all([
    fetchJson<{ data?: OpenRouterModelEntry[] }>(MODELS_URL),
    fetchJson<{ data?: OpenRouterZdrEntry[] }>(ZDR_URL),
  ]);

  const liveModels = new Map<string, OpenRouterModelEntry>();
  for (const model of modelsPayload.data ?? []) {
    if (model?.id) {
      liveModels.set(model.id.toLowerCase(), model);
    }
  }

  const zdrModelIds = new Set<string>();
  for (const endpoint of zdrPayload.data ?? []) {
    if (endpoint?.model_id) {
      zdrModelIds.add(endpoint.model_id.toLowerCase());
    }
  }

  const slugRoles = new Map<string, Set<string>>();
  for (const entry of Object.values(MODEL_ROUTES)) {
    for (const slug of [entry.primary, ...entry.fallbacks]) {
      const normalized = slug.toLowerCase();
      let roles = slugRoles.get(normalized);
      if (!roles) {
        roles = new Set<string>();
        slugRoles.set(normalized, roles);
      }
      roles.add(entry.role);
    }
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  console.log("\nPinned MODEL_ROUTES Status:");
  console.log("─".repeat(92));

  for (const [slug, roles] of Array.from(slugRoles.entries()).sort()) {
    const roleList = Array.from(roles).sort().join(", ");
    const live = liveModels.get(slug);

    if (!live) {
      errors.push(`MISSING: "${slug}" (roles: ${roleList}) is not in OpenRouter's live catalog.`);
      console.log(`FAIL  ${slug.padEnd(36)} | MISSING | roles: ${roleList}`);
      continue;
    }

    const inputModalities = live.architecture?.input_modalities ?? [];
    const hasVision = inputModalities.includes("image");
    const isVisionRole = roles.has("vision");
    const isDeepSeek = getModelFamily(slug) === "deepseek";
    const isZdrExempt = ZDR_EXEMPT_SLUGS.has(slug) || isDeepSeek;
    const hasZdr = zdrModelIds.has(slug);

    const issues: string[] = [];
    if (isVisionRole && !hasVision) {
      const msg = `VISION_UNSUPPORTED: "${slug}" is assigned to role "vision" but does not accept image input.`;
      errors.push(msg);
      issues.push("NO_VISION");
    }
    if (!isZdrExempt && !hasZdr) {
      const msg = `ZDR_MISSING: "${slug}" (roles: ${roleList}) is not ZDR-exempt but has no live ZDR endpoint.`;
      errors.push(msg);
      issues.push("NO_ZDR");
    }

    const liveIn = toPerMillion(live.pricing?.prompt);
    const liveOut = toPerMillion(live.pricing?.completion);
    const localPrice = MODEL_PRICE_TABLE[slug];

    let priceSummary =
      liveIn !== null && liveOut !== null ? `$${liveIn}/$${liveOut} per 1M` : "pricing n/a";

    if (localPrice && liveIn !== null && liveOut !== null) {
      if (
        hasSignificantDrift(localPrice.inputPerMillion, liveIn) ||
        hasSignificantDrift(localPrice.outputPerMillion, liveOut)
      ) {
        const msg = `PRICE_DRIFT: "${slug}" local=$${localPrice.inputPerMillion}/$${localPrice.outputPerMillion} vs live=$${liveIn}/$${liveOut} per 1M.`;
        warnings.push(msg);
        priceSummary += ` (local $${localPrice.inputPerMillion}/$${localPrice.outputPerMillion})`;
      }
    } else if (!localPrice) {
      warnings.push(`PRICE_MISSING: "${slug}" has no entry in MODEL_PRICE_TABLE.`);
    }

    const status = issues.length > 0 ? "FAIL" : "OK  ";
    const zdrTag = isZdrExempt ? "zdr:exempt" : hasZdr ? "zdr:ok" : "zdr:NO";
    const visionTag = hasVision ? "vision:ok" : "vision:no";
    console.log(
      `${status}  ${slug.padEnd(36)} | ${zdrTag.padEnd(10)} | ${visionTag.padEnd(9)} | ${priceSummary}`,
    );
  }

  console.log("─".repeat(92));

  if (warnings.length > 0) {
    console.log(`\nWarnings (${warnings.length}):`);
    for (const warning of warnings) {
      console.warn(`  ! ${warning}`);
    }
  }

  if (errors.length > 0) {
    console.error(`\nErrors (${errors.length}):`);
    for (const error of errors) {
      console.error(`  x ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`\nAll ${slugRoles.size} pinned OpenRouter model slug(s) passed live verification.`);
}

main().catch((err) => {
  console.error("[check:models] Failed:", err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
