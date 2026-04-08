import { describe, it, expect, beforeAll, vi } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../types";

// ── Module mocks ─────────────────────────────────────────────────────────────

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: vi.fn().mockReturnValue({
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: { message: "not found" } }),
        }),
      }),
      insert: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: null, error: { message: "mock" } }),
        }),
      }),
    }),
  }),
}));

vi.mock("@inkstudio/billing", () => ({
  canGenerate: vi.fn().mockReturnValue(true),
  handleStripeEvent: vi.fn().mockResolvedValue(undefined),
  createCheckoutSession: vi.fn().mockResolvedValue({ checkoutUrl: "https://stripe.com/test" }),
  QuotaExceededError: class QuotaExceededError extends Error {
    tier: string;
    limit: number;
    constructor(tier: string, limit: number) {
      super("Quota exceeded");
      this.tier = tier;
      this.limit = limit;
    }
  },
  TIER_LIMITS: {
    free: { generationsLimit: 3 },
    pro: { generationsLimit: 100 },
    studio: { generationsLimit: 500 },
  },
}));

vi.mock("stripe", () => ({
  default: vi.fn().mockImplementation(() => ({
    webhooks: { constructEvent: vi.fn() },
    checkout: { sessions: { create: vi.fn() } },
  })),
}));

// ── JWT helpers ──────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_test_123";

async function makeSecret() {
  return new TextEncoder().encode(TEST_SECRET);
}

async function signToken(
  payload: Record<string, unknown> = {},
  expiresIn: string | number = "1h"
) {
  const secret = await makeSecret();
  return new SignJWT({ sub: TEST_USER_ID, ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

// ── Build test app ────────────────────────────────────────────────────────────

async function buildApp() {
  const { authMiddleware } = await import("../middleware/auth");
  const { corsMiddleware } = await import("../middleware/cors");
  const { errorHandler } = await import("../middleware/error");
  const healthRoute = await import("../routes/health");
  const photosRoute = await import("../routes/photos");
  const generationsRoute = await import("../routes/generations");
  const billingRoute = await import("../routes/billing");
  const meRoute = await import("../routes/me");

  const app = new Hono<AppEnv>();

  // Error handler — must use onError for Hono to intercept thrown errors
  app.onError(errorHandler);
  app.use("*", corsMiddleware);

  // Public routes
  app.route("/health", healthRoute.default);

  // Protected routes
  app.use("/api/*", authMiddleware);
  app.route("/api/photos", photosRoute.default);
  app.route("/api/generations", generationsRoute.default);
  app.route("/api/billing", billingRoute.default);
  app.route("/api/me", meRoute.default);

  return app;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Auth Middleware", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  it("returns 401 when Authorization header is missing", async () => {
    const res = await app.request("/api/me");
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "MISSING_TOKEN" });
  });

  it("returns 401 for an expired JWT", async () => {
    const token = await signToken({}, -1); // already expired
    const res = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "INVALID_TOKEN" });
  });

  it("returns 401 for a tampered JWT", async () => {
    const token = await signToken();
    const parts = token.split(".");
    // Flip the signature bytes
    const tamperedSig = parts[2]!.split("").reverse().join("");
    const tampered = `${parts[0]}.${parts[1]}.${tamperedSig}`;
    const res = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${tampered}` },
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "INVALID_TOKEN" });
  });

  it("sets userId on context for a valid Supabase-style JWT", async () => {
    const token = await signToken();
    const res = await app.request("/api/me", {
      headers: { Authorization: `Bearer ${token}` },
    });
    // The route is a 501 stub, but auth must have passed (not 401)
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});

describe("Error Middleware — Zod validation", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    const { errorHandler } = await import("../middleware/error");

    const zodErrorSchema = z.object({ name: z.string() });

    app = new Hono<AppEnv>();
    // Use onError — this is how Hono catches errors thrown from route handlers
    app.onError(errorHandler);
    app.get("/zod-error", () => {
      zodErrorSchema.parse({ name: 123 }); // throws ZodError
      return new Response("ok");
    });
  });

  it("normalises ZodError to 422 with details", async () => {
    const res = await app.request("/zod-error");
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string; code: string; details: unknown[] };
    expect(body).toMatchObject({
      error: "Validation error",
      code: "VALIDATION_ERROR",
    });
    expect(Array.isArray(body.details)).toBe(true);
  });
});

describe("CORS Middleware", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["CORS_ORIGINS"] = "http://localhost:3000,https://inkstudio.ai";
    const { corsMiddleware } = await import("../middleware/cors");
    app = new Hono<AppEnv>();
    app.use("*", corsMiddleware);
    app.get("/ping", (c) => c.json({ ok: true }));
  });

  it("returns Access-Control-Allow-Origin for an allowed origin", async () => {
    const res = await app.request("/ping", {
      headers: { Origin: "http://localhost:3000" },
    });
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://localhost:3000"
    );
  });

  it("handles preflight OPTIONS correctly", async () => {
    const res = await app.request("/ping", {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://localhost:3000"
    );
  });
});

describe("Health route", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    const healthRoute = await import("../routes/health");
    app = new Hono<AppEnv>();
    app.route("/health", healthRoute.default);
  });

  it("GET /health → 200 { status: 'ok', version }", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; version: string };
    expect(body).toMatchObject({ status: "ok" });
    expect(typeof body.version).toBe("string");
  });
});

describe("Error Middleware — generic 500", () => {
  it("returns 500 for non-Zod errors", async () => {
    const { errorHandler } = await import("../middleware/error");
    const app = new Hono<AppEnv>();
    app.onError(errorHandler);
    app.get("/boom", () => {
      throw new Error("something unexpected");
    });
    const res = await app.request("/boom");
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Internal server error", code: "INTERNAL_ERROR" });
  });
});

describe("Auth Middleware — no secret configured", () => {
  it("returns 500 when neither JWT_SECRET nor SUPABASE_URL is set", async () => {
    // Temporarily clear env vars
    const savedSecret = process.env["JWT_SECRET"];
    const savedUrl = process.env["SUPABASE_URL"];
    delete process.env["JWT_SECRET"];
    delete process.env["SUPABASE_URL"];

    try {
      // Re-import auth to get a fresh module with cleared env
      const { authMiddleware } = await import("../middleware/auth");
      const app = new Hono<AppEnv>();
      app.use("*", authMiddleware);
      app.get("/protected", (c) => c.json({ ok: true }));

      const token = await signToken();
      const res = await app.request("/protected", {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(body).toMatchObject({ error: "Auth not configured", code: "AUTH_MISCONFIGURED" });
    } finally {
      if (savedSecret !== undefined) process.env["JWT_SECRET"] = savedSecret;
      if (savedUrl !== undefined) process.env["SUPABASE_URL"] = savedUrl;
    }
  });
});

describe("Stub routes", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  const token = signToken(); // promise; resolves in each test

  async function authedGet(path: string) {
    return app.request(path, {
      headers: { Authorization: `Bearer ${await token}` },
    });
  }

  it("GET /api/photos → 501", async () => {
    const res = await authedGet("/api/photos");
    expect(res.status).toBe(501);
  });

  it("GET /api/generations → 404 (stub replaced by real routes in Phase 1F)", async () => {
    const res = await authedGet("/api/generations");
    // Phase 1F replaced the 501 stub with real routes — GET / is no longer defined
    expect(res.status).toBe(404);
  });

  it("GET /api/billing → 404 (stub replaced by real routes in Phase 1G)", async () => {
    const res = await authedGet("/api/billing");
    // Phase 1G replaced the 501 stub with real routes — GET / is no longer defined
    expect(res.status).toBe(404);
  });

  it("GET /api/me → 404 (stub replaced by real routes in Phase 1J)", async () => {
    const res = await authedGet("/api/me");
    // Phase 1J replaced the 501 stub with real routes — DB mock returns no user → 404
    expect(res.status).toBe(404);
  });
});
