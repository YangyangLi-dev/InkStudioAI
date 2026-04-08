import type { MiddlewareHandler } from "hono";
import { jwtVerify, createRemoteJWKSet, type JWTPayload } from "jose";
import type { AppEnv } from "../types";

function getEnvVar(
  env: AppEnv["Bindings"] | undefined,
  key: string
): string | undefined {
  return (
    ((env as Record<string, unknown> | undefined)?.[key] as
      | string
      | undefined) ??
    (typeof process !== "undefined" ? process.env[key] : undefined)
  );
}

export const authMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const authHeader = c.req.header("Authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return c.json({ error: "Unauthorized", code: "MISSING_TOKEN" }, 401);
  }

  const token = authHeader.slice(7);

  try {
    let payload: JWTPayload;

    const jwtSecret = getEnvVar(c.env, "JWT_SECRET");
    const supabaseUrl = getEnvVar(c.env, "SUPABASE_URL");

    if (jwtSecret) {
      const secret = new TextEncoder().encode(jwtSecret);
      const result = await jwtVerify(token, secret, { algorithms: ["HS256"] });
      payload = result.payload;
    } else if (supabaseUrl) {
      const jwks = createRemoteJWKSet(
        new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`)
      );
      const result = await jwtVerify(token, jwks, { algorithms: ["RS256"] });
      payload = result.payload;
    } else {
      return c.json({ error: "Auth not configured", code: "AUTH_MISCONFIGURED" }, 500);
    }

    const userId = payload.sub;
    if (typeof userId !== "string" || userId.trim() === "") {
      return c.json({ error: "Unauthorized", code: "INVALID_TOKEN" }, 401);
    }

    c.set("userId", userId);
    await next();
  } catch {
    return c.json({ error: "Unauthorized", code: "INVALID_TOKEN" }, 401);
  }
};
