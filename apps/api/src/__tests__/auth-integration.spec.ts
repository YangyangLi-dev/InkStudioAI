import { describe, it, expect, beforeAll } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types";

// ── JWT test helpers (same setup as middleware.spec.ts) ──────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";

async function makeSecret() {
  return new TextEncoder().encode(TEST_SECRET);
}

async function signToken(
  payload: Record<string, unknown> = {},
  expiresIn: string | number = "1h"
) {
  const secret = await makeSecret();
  return new SignJWT({ sub: "user_test_123", ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

async function buildApp() {
  const { authMiddleware } = await import("../middleware/auth");
  const { corsMiddleware } = await import("../middleware/cors");
  const { errorHandler } = await import("../middleware/error");
  const healthRoute = await import("../routes/health");
  const meRoute = await import("../routes/me");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);

  // Public route
  app.route("/health", healthRoute.default);

  // Protected routes
  app.use("/api/*", authMiddleware);
  app.route("/api/me", meRoute.default);

  return app;
}

// ── Auth integration tests ────────────────────────────────────────────────────

describe("Auth Integration", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  it("valid JWT → GET /health returns 200 (public route, no auth needed)", async () => {
    const token = await signToken();
    const res = await app.request("/health", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
  });

  it("valid JWT simulating logged-in user → GET /api/me does not return 401", async () => {
    // A valid JWT represents an authenticated/logged-in session
    const token = await signToken({ email: "alice@example.com" });
    const res = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    // Auth passes — stub route returns 501, but NOT 401
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });

  it("no JWT (simulating logout / no session) → GET /api/protected returns 401", async () => {
    // No Authorization header = no session = logged out user
    const res = await app.request("/api/me");
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "MISSING_TOKEN" });
  });

  it("expired JWT (simulating invalidated session) → GET /api/me returns 401", async () => {
    // An expired token simulates a logout / invalidated session in stateless JWT auth
    const expiredToken = await signToken({}, -1);
    const res = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "INVALID_TOKEN" });
  });
});
