import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

function getAllowedOrigins(env: AppEnv["Bindings"] | undefined): string[] {
  const raw =
    (env as Record<string, unknown> | undefined)?.[
      "CORS_ORIGINS"
    ] as string | undefined ??
    (typeof process !== "undefined"
      ? process.env["CORS_ORIGINS"]
      : undefined) ??
    "";
  return raw
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export const corsMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header("Origin");
  const allowedOrigins = getAllowedOrigins(c.env);

  const matchedOrigin =
    origin && allowedOrigins.includes(origin) ? origin : null;

  if (matchedOrigin) {
    c.header("Access-Control-Allow-Origin", matchedOrigin);
    c.header("Access-Control-Allow-Credentials", "true");
    c.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With"
    );
    c.header(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    );
    c.header("Vary", "Origin");
  }

  // Handle preflight before routing
  if (c.req.method === "OPTIONS") {
    return c.body(null, 204);
  }

  await next();
};
