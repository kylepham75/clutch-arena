import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  KIT_SLUG_REGEX,
  KitServiceError,
  getKitBySlug,
} from "@/lib/kits/kit-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { isAllowedOrigin } from "@/lib/utils";
import {
  kitReportSchema,
  recordKitTakedownReport,
} from "@/lib/vault/moderation-gate";

export const runtime = "nodejs";

const MAX_REPORT_BODY_BYTES = 16 * 1024;

function errorJson(
  error: string,
  status: number,
  extraHeaders?: Record<string, string>,
): NextResponse {
  return NextResponse.json(
    { error },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
        ...extraHeaders,
      },
    },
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
      declaredLength > MAX_REPORT_BODY_BYTES
    ) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }
  }

  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_REPORT_BODY_BYTES) {
      return errorJson("PAYLOAD_TOO_LARGE", 413);
    }

    const clientIp = getClientIp(request);
    const rateLimit = await checkRateLimit(clientIp, "telemetry", "guest");
    if (!rateLimit.allowed) {
      return errorJson("RATE_LIMIT_EXCEEDED", 429, {
        "Retry-After": String(rateLimit.retryAfter),
      });
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      return errorJson("INVALID_JSON", 400);
    }

    const report = kitReportSchema.parse(parsedBody);
    const kit = await getKitBySlug(slug);
    if (!kit) {
      return errorJson("KIT_NOT_FOUND", 404);
    }

    const recorded = await recordKitTakedownReport({
      slug,
      kitId: kit.id,
      report,
      reporterIp: clientIp,
    });

    return NextResponse.json(
      {
        ok: true,
        reportId: recorded.reportId,
        status: recorded.status,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    if (err instanceof KitServiceError) {
      return errorJson(err.code, err.status);
    }
    if (err instanceof ZodError) {
      return errorJson("VALIDATION_ERROR", 400);
    }
    console.error("[KitsAPI] POST /api/kits/[slug]/report failed", err);
    return errorJson("INTERNAL_ERROR", 500);
  }
}
