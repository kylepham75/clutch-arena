import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { verifyAuthToken } from "@/lib/auth/server-guard";
import {
  KIT_SLUG_REGEX,
  KitServiceError,
  requestVaultPublish,
} from "@/lib/kits/kit-service";
import { isAllowedOrigin } from "@/lib/utils";

export const runtime = "nodejs";

const MAX_PUBLISH_BODY_BYTES = 16 * 1024;

function errorJson(
  error: string,
  status: number,
  reasons?: string[],
): NextResponse {
  return NextResponse.json(
    reasons && reasons.length > 0 ? { error, reasons } : { error },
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
      declaredLength > MAX_PUBLISH_BODY_BYTES
    ) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }
  }

  try {
    const auth = await verifyAuthToken(request);
    if (!auth.authenticated && !auth.devMode) {
      return errorJson("UNAUTHENTICATED", 401);
    }

    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_PUBLISH_BODY_BYTES) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      return errorJson("INVALID_JSON", 400);
    }

    const ownerUserId = auth.authenticated ? auth.user.id : null;
    const result = await requestVaultPublish(slug, parsedBody, ownerUserId);

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof KitServiceError) {
      return errorJson(err.code, err.status, err.reasons);
    }
    if (err instanceof ZodError) {
      return errorJson("VALIDATION_ERROR", 400);
    }
    console.error("[KitsAPI] POST /api/kits/[slug]/publish-vault failed", err);
    return errorJson("INTERNAL_ERROR", 500);
  }
}
