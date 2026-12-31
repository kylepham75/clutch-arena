import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  getSupabaseAdminClient,
  isSupabaseServerConfigured,
} from "@/lib/supabase/server";

export const runtime = "nodejs";

const HEALTH_PROBE_CACHE_TTL_MS = 60_000;

let lastProbeAtMs = 0;
let lastProbeStatus: "ok" | "skipped" | "error" = "skipped";

function hasValidHealthToken(request: Request): boolean {
  const configuredToken = process.env.HEALTH_CHECK_TOKEN?.trim();
  if (!configuredToken) {
    return false;
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return false;
  }
  const provided = Buffer.from(match[1].trim(), "utf8");
  const expected = Buffer.from(configuredToken, "utf8");
  if (provided.length !== expected.length) {
    return false;
  }
  return timingSafeEqual(provided, expected);
}

export async function GET(request: Request) {
  const ts = new Date().toISOString();
  const configuredToken = process.env.HEALTH_CHECK_TOKEN?.trim();
  const authorized = configuredToken ? hasValidHealthToken(request) : false;

  if (!isSupabaseServerConfigured()) {
    return NextResponse.json(
      { ok: true, ts, db: "skipped" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  const now = Date.now();
  // When HEALTH_CHECK_TOKEN is configured, only authorized callers trigger live DB probes.
  // Otherwise, cache the last probe result for 60s so public traffic cannot spam Supabase.
  if (configuredToken && !authorized) {
    return NextResponse.json(
      { ok: true, ts, db: "skipped" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!authorized && now - lastProbeAtMs < HEALTH_PROBE_CACHE_TTL_MS && lastProbeAtMs > 0) {
    const ok = lastProbeStatus !== "error";
    return NextResponse.json(
      { ok, ts, db: lastProbeStatus },
      { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    lastProbeAtMs = now;
    lastProbeStatus = "skipped";
    return NextResponse.json(
      { ok: true, ts, db: "skipped" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { error } = await supabase
      .from("shared_deck_cache")
      .select("id")
      .limit(1);

    lastProbeAtMs = now;
    if (error) {
      lastProbeStatus = "error";
      return NextResponse.json(
        { ok: false, ts, db: "error" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    lastProbeStatus = "ok";
    return NextResponse.json(
      { ok: true, ts, db: "ok" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    lastProbeAtMs = now;
    lastProbeStatus = "error";
    return NextResponse.json(
      { ok: false, ts, db: "error" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
