import type { ErrorHandler } from "hono";
import type { AppEnv } from "../types";

interface ZodLike {
  issues: unknown[];
}

function isZodError(err: unknown): err is ZodLike {
  if (typeof err !== "object" || err === null) return false;
  const rec = err as Record<string, unknown>;
  if (!("issues" in rec) || !Array.isArray(rec["issues"])) return false;
  // Match by constructor name — works across multiple zod copies / versions
  const ctorName: string =
    (rec["constructor"] as { name?: string } | undefined)?.name ?? "";
  const protoCtorName: string =
    (
      Object.getPrototypeOf(err) as
        | { constructor?: { name?: string } }
        | undefined
    )?.constructor?.name ?? "";
  return ctorName === "ZodError" || protoCtorName === "ZodError";
}

export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  if (isZodError(err)) {
    return c.json(
      {
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: err.issues,
      },
      422
    );
  }

  return c.json(
    {
      error: "Internal server error",
      code: "INTERNAL_ERROR",
    },
    500
  );
};

/**
 * Re-export as middleware for test apps that compose Hono manually.
 * In the main app, use `app.onError(errorHandler)` directly.
 */
export { errorHandler as errorMiddleware };
