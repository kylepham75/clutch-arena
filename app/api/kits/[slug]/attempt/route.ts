import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import {
  KIT_SLUG_REGEX,
  KitServiceError,
  recordKitAttemptAndReferral,
} from "@/lib/kits/kit-service";
import { getClientIp } from "@/lib/rate-limit";
import { isAllowedOrigin } from "@/lib/utils";

export const runtime = "nodejs";

const MAX_ATTEMPT_BODY_BYTES = 16 * 1024;

function errorJson(error: string, status: number): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<NextResponse> {
  if (!isAllowedOrigin(request.headers.get("origin"), request)) {
    return errorJson("ORIGIN_NOT_ALLOWED", 403);
  }

  const { slug } = await context.params;
  if (!KIT_SLUG_REGEX.test(slug)) {
    return errorJson("INVALID_SLUG", 400);
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_ATTEMPT_BODY_BYTES
    ) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }
  }

  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_ATTEMPT_BODY_BYTES) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      return errorJson("INVALID_JSON", 400);
    }

    const auth = await verifyAuthToken(request);
    const authUserId = auth.authenticated ? auth.user.id : null;
    const fallbackIp = getClientIp(request);

    const result = await recordKitAttemptAndReferral(
      slug,
      parsedBody,
      authUserId,
      fallbackIp ? `ip:${fallbackIp}` : undefined,
    );

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof KitServiceError) {
      return errorJson(err.code, err.status);
    }
    if (err instanceof ZodError) {
      return errorJson("VALIDATION_ERROR", 400);
    }
    console.error("[KitsAPI] POST /api/kits/[slug]/attempt failed", err);
    return errorJson("INTERNAL_ERROR", 500);
  }
}
