import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import {
  MAX_KIT_PAYLOAD_BYTES,
  KitServiceError,
  createCourseKit,
  getFeaturedSampleSummaries,
} from "@/lib/kits/kit-service";
import { isAllowedOrigin } from "@/lib/utils";

export const runtime = "nodejs";

function errorJson(error: string, status: number): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  if (url.searchParams.get("featured") === "true") {
    return NextResponse.json(
      { kits: getFeaturedSampleSummaries() },
      {
        status: 200,
        headers: {
          "Cache-Control":
            "public, s-maxage=300, stale-while-revalidate=600",
        },
      },
    );
  }

  return errorJson("FEATURED_QUERY_REQUIRED", 400);
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!isAllowedOrigin(request.headers.get("origin"), request)) {
    return errorJson("ORIGIN_NOT_ALLOWED", 403);
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_KIT_PAYLOAD_BYTES) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }
  }

  try {
    const auth = await verifyAuthToken(request);
    if (!auth.authenticated && !auth.devMode) {
      return errorJson("UNAUTHENTICATED", 401);
    }

    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_KIT_PAYLOAD_BYTES) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      return errorJson("INVALID_JSON", 400);
    }

    const ownerUserId = auth.authenticated ? auth.user.id : null;
    const { slug, kit } = await createCourseKit(parsedBody, ownerUserId);

    return NextResponse.json(
      {
        slug,
        url: `/kit/${slug}`,
        kit,
      },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch (err) {
    if (err instanceof KitServiceError) {
      return errorJson(err.code, err.status);
    }
    if (err instanceof ZodError) {
      return errorJson("VALIDATION_ERROR", 400);
    }
    console.error("[KitsAPI] POST /api/kits failed", err);
    return errorJson("INTERNAL_ERROR", 500);
  }
}
