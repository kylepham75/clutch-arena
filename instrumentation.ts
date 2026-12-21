import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
    try {
      const { validateEnvModelOverrides } = await import("@/lib/ai/provider");
      const validation = validateEnvModelOverrides();
      if (!validation.valid) {
        console.error(
          "[AI Config] Invalid OPENROUTER_* model overrides:",
          validation.errors,
        );
        Sentry.captureMessage("Invalid OPENROUTER_* model overrides", {
          level: "error",
          extra: { errors: validation.errors },
        });
      }
    } catch (err) {
      console.error("[AI Config] Failed to validate env model overrides:", err);
    }
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
