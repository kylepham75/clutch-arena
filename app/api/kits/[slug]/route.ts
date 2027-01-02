import { NextResponse } from "next/server";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import {
  KIT_SLUG_REGEX,
  KitServiceError,
  getKitBySlug,
} from "@/lib/kits/kit-service";
import { isSupabaseServerConfigured } from "@/lib/supabase/server";

export const runtime = "nodejs";

function extractSharerCookieToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [rawKey, ...rawVal] = part.trim().split("=");
    if (rawKey === "clutch_kit_sharer") {
      try {
        return decodeURIComponent(rawVal.join("=")).trim() || null;
      } catch {
        return rawVal.join("=").trim() || null;
      }
    }
  }
  return null;
}

async function resolveAuthorizedSharerId(
  request: Request,
  sharerParam: string | null,
): Promise<string | undefined> {
  const candidate = sharerParam?.trim();
  if (!candidate) {
    return undefined;
  }

  const auth = await verifyAuthToken(request);
  if (auth.authenticated) {
    return auth.user.id === candidate ? candidate : undefined;
  }

  const headerToken = request.headers.get("x-kit-sharer-token")?.trim();
  const cookieToken = extractSharerCookieToken(request.headers.get("cookie"));
  if (
    (headerToken && headerToken === candidate) ||
    (cookieToken && cookieToken === candidate)
  ) {
    return candidate;
  }

  if (!isSupabaseServerConfigured() && !headerToken && !cookieToken) {
    return candidate;
  }

  return undefined;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  const { slug } = await context.params;
  if (!KIT_SLUG_REGEX.test(slug)) {
    return NextResponse.json(
      { error: "INVALID_SLUG" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const url = new URL(request.url);
    const sharerParam = url.searchParams.get("sharer");
    const authorizedSharerId = await resolveAuthorizedSharerId(
      request,
      sharerParam,
    );

    const kit = await getKitBySlug(slug, authorizedSharerId);
    if (!kit) {
      return NextResponse.json(
        { error: "KIT_NOT_FOUND" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const isPubliclyCacheable =
      (kit.visibility === "vault_public" || kit.isFeaturedSample) &&
      !authorizedSharerId;

    return NextResponse.json(
      { kit },
      {
        status: 200,
        headers: {
          "Cache-Control": isPubliclyCacheable
            ? "public, s-maxage=300, stale-while-revalidate=600"
            : "private, no-store",
        },
      },
    );
  } catch (err) {
    if (err instanceof KitServiceError) {
      return NextResponse.json(
        { error: err.code },
        { status: err.status, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[KitsAPI] GET /api/kits/[slug] failed", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
