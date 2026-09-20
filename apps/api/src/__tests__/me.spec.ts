/**
 * me.spec.ts
 *
 * Tests for:
 * - GET /v1/me              — returns user profile
 * - DELETE /v1/me           — CCPA/PIPEDA account deletion
 * - GET /v1/me/export       — CCPA/PIPEDA data export
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types.js";

// ── JWT helpers ────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_test_me_123";

async function signToken(
  payload: Record<string, unknown> = {},
  expiresIn: string | number = "1h"
) {
  const secret = new TextEncoder().encode(TEST_SECRET);
  return new SignJWT({ sub: TEST_USER_ID, ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

// ── Hoisted mocks ──────────────────────────────────────────────────────────

const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// Mock Stripe
const mockStripeSubscriptionsCancel = vi.hoisted(() => vi.fn().mockResolvedValue({ status: "canceled" }));

vi.mock("stripe", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      subscriptions: {
        cancel: mockStripeSubscriptionsCancel,
      },
    })),
  };
});

// Mock S3 client for R2 operations
const mockS3Send = vi.hoisted(() => vi.fn());

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn().mockImplementation(() => ({
    send: mockS3Send,
  })),
  ListObjectsV2Command: vi.fn().mockImplementation((params: unknown) => ({ _type: "ListObjectsV2", ...params as object })),
  DeleteObjectsCommand: vi.fn().mockImplementation((params: unknown) => ({ _type: "DeleteObjects", ...params as object })),
}));

// ── DB mock helpers ────────────────────────────────────────────────────────

const mockFrom = vi.hoisted(() => vi.fn());
const mockSelect = vi.hoisted(() => vi.fn());
const mockUpdate = vi.hoisted(() => vi.fn());
const mockDelete = vi.hoisted(() => vi.fn());
const mockEq = vi.hoisted(() => vi.fn());
const mockIs = vi.hoisted(() => vi.fn());
const mockSingle = vi.hoisted(() => vi.fn());

// Default env for requests
function makeEnv(overrides: Record<string, unknown> = {}): Partial<AppEnv["Bindings"]> {
  return {
    JWT_SECRET: TEST_SECRET,
    ...overrides,
  } as Partial<AppEnv["Bindings"]>;
}

// ── Build test app ─────────────────────────────────────────────────────────

async function buildApp(): Promise<Hono<AppEnv>> {
  const { authMiddleware } = await import("../middleware/auth.js");
  const { corsMiddleware } = await import("../middleware/cors.js");
  const { errorHandler } = await import("../middleware/error.js");
  const meRoute = await import("../routes/me.js");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);
  app.use("/v1/*", authMiddleware);
  app.route("/v1/me", meRoute.default);

  return app;
}

// ── Mock data ──────────────────────────────────────────────────────────────

const MOCK_USER = {
  id: TEST_USER_ID,
  email: "test@example.com",
  created_at: "2024-01-01T00:00:00Z",
  deleted_at: null,
};

const MOCK_ENTITLEMENT = {
  id: "ent_001",
  user_id: TEST_USER_ID,
  tier: "free",
  generations_used: 2,
  generations_limit: 3,
  reset_at: "2024-02-01T00:00:00Z",
};

const MOCK_SUBSCRIPTION = {
  id: "sub_001",
  user_id: TEST_USER_ID,
  stripe_customer_id: "cus_test",
  stripe_subscription_id: "sub_stripe_001",
  tier: "pro",
  status: "active",
  current_period_end: "2024-12-31T00:00:00Z",
};

const MOCK_PHOTOS = [
  { id: "photo_001", user_id: TEST_USER_ID, storage_key: `photos/${TEST_USER_ID}/p1.jpg`, uploaded_at: "2024-01-02T00:00:00Z", consent_given_at: "2024-01-02T00:00:00Z" },
];

const MOCK_GENERATIONS = [
  { id: "gen_001", user_id: TEST_USER_ID, prompt: "rose tattoo", style: "traditional", status: "complete", deleted_at: null, created_at: "2024-01-03T00:00:00Z" },
];

const MOCK_CONSENT_LOGS = [
  { id: "consent_001", user_id: TEST_USER_ID, consent_type: "photo_upload", consented_at: "2024-01-02T00:00:00Z", ip_hash: null },
];

const MOCK_USAGE_EVENTS = [
  { id: "usage_001", user_id: TEST_USER_ID, event_type: "generation_created", metadata: {}, created_at: "2024-01-03T00:00:00Z" },
];

// ── DB mock setup ──────────────────────────────────────────────────────────

function setupDbMocks() {
  // Chain helpers — most calls return `this` to allow chaining
  mockEq.mockReturnThis();
  mockIs.mockReturnThis();

  mockSingle.mockImplementation(async () => ({ data: MOCK_USER, error: null }));

  mockSelect.mockImplementation(() => ({
    eq: mockEq,
    is: mockIs,
    single: mockSingle,
  }));

  mockUpdate.mockReturnValue({
    eq: mockEq,
    is: mockIs,
  });

  mockDelete.mockReturnValue({
    eq: mockEq,
  });

  mockFrom.mockImplementation((table: string) => {
    if (table === "users") {
      return {
        select: mockSelect,
        update: mockUpdate,
      };
    }
    if (table === "entitlements") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockReturnValue({
            single: vi.fn().mockResolvedValue({ data: MOCK_ENTITLEMENT, error: null }),
          }),
        }),
      };
    }
    if (table === "subscriptions") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [MOCK_SUBSCRIPTION], error: null }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };
    }
    if (table === "photos") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: MOCK_PHOTOS, error: null }),
        }),
        delete: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };
    }
    if (table === "generations") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: MOCK_GENERATIONS, error: null }),
        }),
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: null }),
        }),
      };
    }
    if (table === "consent_log") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: MOCK_CONSENT_LOGS, error: null }),
        }),
      };
    }
    if (table === "usage_events") {
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: MOCK_USAGE_EVENTS, error: null }),
        }),
      };
    }
    return {
      select: mockSelect,
      update: mockUpdate,
      delete: mockDelete,
    };
  });

  mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });
}

function setupS3Mocks() {
  mockS3Send.mockImplementation(async (cmd: { _type?: string }) => {
    if (cmd._type === "ListObjectsV2") {
      return { Contents: [], IsTruncated: false };
    }
    return {};
  });
}

// ── GET /v1/me ─────────────────────────────────────────────────────────────

describe("GET /v1/me", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDbMocks();
    setupS3Mocks();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/me", {}, makeEnv());
    expect(res.status).toBe(401);
  });

  it("returns user profile with tier and generation limits", async () => {
    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      id: string;
      email: string;
      createdAt: string;
      tier: string;
      generationsUsed: number;
      generationsLimit: number;
    };
    expect(body.id).toBe(TEST_USER_ID);
    expect(body.email).toBe("test@example.com");
    expect(body.createdAt).toBe("2024-01-01T00:00:00Z");
    expect(body.tier).toBe("free");
    expect(body.generationsUsed).toBe(2);
    expect(body.generationsLimit).toBe(3);
  });

  it("returns 404 after user is soft-deleted", async () => {
    // Simulate deleted user
    mockFrom.mockImplementation((table: string) => {
      if (table === "users") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: { ...MOCK_USER, deleted_at: "2024-06-01T00:00:00Z" },
                error: null,
              }),
            }),
          }),
          update: mockUpdate,
        };
      }
      return { select: mockSelect, update: mockUpdate };
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(404);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("USER_NOT_FOUND");
  });
});

// ── DELETE /v1/me ──────────────────────────────────────────────────────────

describe("DELETE /v1/me", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    process.env["STRIPE_SECRET_KEY"] = "sk_test_placeholder";
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDbMocks();
    setupS3Mocks();
    mockStripeSubscriptionsCancel.mockResolvedValue({ status: "canceled" });
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/me", { method: "DELETE" }, makeEnv());
    expect(res.status).toBe(401);
  });

  it("cascades soft-delete to generations (sets deleted_at)", async () => {
    const mockGenerationsUpdate = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "users") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === "generations") {
        return {
          update: mockGenerationsUpdate,
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [MOCK_SUBSCRIPTION], error: null }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === "photos") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: MOCK_PHOTOS, error: null }),
          }),
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      return { select: mockSelect, update: mockUpdate, delete: mockDelete };
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(204);
    // Verify generations were soft-deleted
    expect(mockGenerationsUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ deleted_at: expect.any(String) })
    );
  });

  it("hard-deletes photos rows", async () => {
    const mockPhotosDelete = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "users") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({ data: MOCK_USER, error: null }),
            }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === "photos") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: MOCK_PHOTOS, error: null }),
          }),
          delete: mockPhotosDelete,
        };
      }
      if (table === "generations") {
        return {
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ data: [], error: null }),
          }),
          update: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
        };
      }
      return { select: mockSelect, update: mockUpdate, delete: mockDelete };
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(204);
    expect(mockPhotosDelete).toHaveBeenCalled();
  });

  it("cancels Stripe subscription if exists", async () => {
    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(204);
    expect(mockStripeSubscriptionsCancel).toHaveBeenCalledWith("sub_stripe_001");
  });

  it("deletes R2 objects for user (photos + stencils + previews)", async () => {
    const token = await signToken();
    const res = await app.request(
      "/v1/me",
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(204);
    // Verify S3 list was called for each prefix
    const listCalls = mockS3Send.mock.calls.filter(
      (call) => (call[0] as { _type?: string })._type === "ListObjectsV2"
    );
    expect(listCalls.length).toBeGreaterThanOrEqual(3);
  });

  it("returns 204 and subsequent GET /v1/me returns 404", async () => {
    // Track user state — starts active, becomes deleted
    let userDeleted = false;

    mockFrom.mockImplementation((table: string) => {
      if (table === "users") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              single: vi.fn().mockResolvedValue({
                data: userDeleted
                  ? { ...MOCK_USER, deleted_at: new Date().toISOString() }
                  : MOCK_USER,
                error: null,
              }),
            }),
          }),
          update: vi.fn().mockImplementation(() => {
            userDeleted = true;
            return { eq: vi.fn().mockResolvedValue({ error: null }) };
          }),
        };
      }
      if (table === "generations") {
        return { update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }) };
      }
      if (table === "photos") {
        return {
          select: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }),
          delete: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      if (table === "subscriptions") {
        return {
          select: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }),
          update: vi.fn().mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: null }) }),
        };
      }
      return { select: mockSelect, update: mockUpdate };
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();

    // DELETE should return 204
    const deleteRes = await app.request(
      "/v1/me",
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );
    expect(deleteRes.status).toBe(204);

    // Subsequent GET should return 404
    const getRes = await app.request(
      "/v1/me",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );
    expect(getRes.status).toBe(404);
  });
});

// ── GET /v1/me/export ──────────────────────────────────────────────────────

describe("GET /v1/me/export", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDbMocks();
    setupS3Mocks();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/me/export", {}, makeEnv());
    expect(res.status).toBe(401);
  });

  it("returns JSON object with all user data tables", async () => {
    const token = await signToken();
    const res = await app.request(
      "/v1/me/export",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      exportedAt: string;
      user: Record<string, unknown>;
      photos: unknown[];
      generations: unknown[];
      subscriptions: unknown[];
      entitlements: Record<string, unknown>;
      usageEvents: unknown[];
      consentLog: unknown[];
    };

    expect(body.exportedAt).toBeDefined();
    expect(new Date(body.exportedAt).toISOString()).toBe(body.exportedAt);
    expect(body.user).toBeDefined();
    expect(body.user.id).toBe(TEST_USER_ID);
    expect(Array.isArray(body.photos)).toBe(true);
    expect(Array.isArray(body.generations)).toBe(true);
    expect(Array.isArray(body.subscriptions)).toBe(true);
    expect(Array.isArray(body.usageEvents)).toBe(true);
    expect(Array.isArray(body.consentLog)).toBe(true);
  });

  it("includes consent_log rows", async () => {
    const token = await signToken();
    const res = await app.request(
      "/v1/me/export",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { consentLog: unknown[] };
    expect(body.consentLog).toHaveLength(1);
    expect((body.consentLog[0] as { consent_type: string }).consent_type).toBe("photo_upload");
  });

  it("response time is reasonable (mock DB returns quickly)", async () => {
    const token = await signToken();
    const start = Date.now();
    const res = await app.request(
      "/v1/me/export",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );
    const elapsed = Date.now() - start;

    expect(res.status).toBe(200);
    // With mocks, should complete well under 500ms
    expect(elapsed).toBeLessThan(500);
  });
});
