import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types.js";

// ── JWT helpers ────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_test_generations_123";
const MOCK_GENERATION_ID = "gen_mock_uuid_001";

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

// ── Hoisted mocks ─────────────────────────────────────────────────────────

const mockGenerationInsert = vi.hoisted(() => vi.fn());
const mockGenerationSelect = vi.hoisted(() => vi.fn());
const mockEntitlementSelect = vi.hoisted(() => vi.fn());
const mockEntitlementUpdate = vi.hoisted(() => vi.fn());
const mockPhotoSelect = vi.hoisted(() => vi.fn());
const mockFrom = vi.hoisted(() => vi.fn());
const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// ── Billing mock ───────────────────────────────────────────────────────────

vi.mock("@inkstudio/billing", async (importOriginal) => {
  return await importOriginal<typeof import("@inkstudio/billing")>();
});

// ── Queue mock ─────────────────────────────────────────────────────────────

const mockQueueSend = vi.fn().mockResolvedValue(undefined);

// ── Default env for requests ───────────────────────────────────────────────

function makeEnv(overrides: Record<string, unknown> = {}): Partial<AppEnv["Bindings"]> {
  return {
    JWT_SECRET: TEST_SECRET,
    GENERATION_QUEUE: { send: mockQueueSend } as unknown as Queue,
    ...overrides,
  } as Partial<AppEnv["Bindings"]>;
}

// ── Build test app ─────────────────────────────────────────────────────────

async function buildApp(): Promise<Hono<AppEnv>> {
  const { authMiddleware } = await import("../middleware/auth.js");
  const { corsMiddleware } = await import("../middleware/cors.js");
  const { errorHandler } = await import("../middleware/error.js");
  const generationsRoute = await import("../routes/generations.js");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);
  app.use("/v1/*", authMiddleware);
  app.route("/v1/generations", generationsRoute.default);

  return app;
}

function setupDefaultDbMocks() {
  mockGenerationInsert.mockReturnValue({
    select: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({
        data: { id: MOCK_GENERATION_ID },
        error: null,
      }),
    }),
  });

  mockGenerationSelect.mockReturnValue({
    eq: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: MOCK_GENERATION_ID,
          status: "complete",
          result_storage_key: `previews/${TEST_USER_ID}/${MOCK_GENERATION_ID}.jpg`,
          created_at: new Date().toISOString(),
          seed: 42,
          model_version: "mock-version",
        },
        error: null,
      }),
    }),
  });

  mockEntitlementSelect.mockReturnValue({
    eq: vi.fn().mockReturnValue({
      single: vi.fn().mockResolvedValue({
        data: { tier: "free", generations_used: 0, generations_limit: 3 },
        error: null,
      }),
    }),
  });

  mockEntitlementUpdate.mockReturnValue({
    eq: vi.fn().mockResolvedValue({ error: null }),
  });

  mockPhotoSelect.mockReturnValue({
    eq: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { storage_key: `photos/${TEST_USER_ID}/photo_001.jpg` },
          error: null,
        }),
      }),
    }),
  });

  mockFrom.mockImplementation((table: string) => {
    if (table === "entitlements") {
      return { select: mockEntitlementSelect, update: mockEntitlementUpdate };
    }
    if (table === "photos") {
      return { select: mockPhotoSelect };
    }
    return {
      insert: mockGenerationInsert,
      select: mockGenerationSelect,
    };
  });

  mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("POST /v1/generations", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    process.env["REPLICATE_MOCK"] = "1";
    delete process.env["QUOTA_EXHAUSTED"];
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultDbMocks();
    mockQueueSend.mockResolvedValue(undefined);
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "a rose tattoo in traditional style",
          style: "traditional",
        }),
      },
      makeEnv()
    );
    expect(res.status).toBe(401);
  });

  it("enqueues Cloudflare Queue message, returns { generationId, status: 'queued' }", async () => {
    const token = await signToken();

    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "a rose tattoo in traditional style",
          style: "traditional",
          elements: ["rose", "thorns"],
        }),
      },
      makeEnv()
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as { generationId: string; status: string };
    expect(body.generationId).toBe(MOCK_GENERATION_ID);
    expect(body.status).toBe("queued");

    // Queue should have been called
    expect(mockQueueSend).toHaveBeenCalledOnce();
    const queuePayload = mockQueueSend.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(queuePayload).toMatchObject({
      generationId: MOCK_GENERATION_ID,
      userId: TEST_USER_ID,
      photoId: "photo_001",
      prompt: "a rose tattoo in traditional style",
      style: "traditional",
      tier: "free",
      photoStorageKey: `photos/${TEST_USER_ID}/photo_001.jpg`,
    });
  });

  it("increments generations_used on the accept path", async () => {
    const token = await signToken();

    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "a rose tattoo in traditional style",
          style: "traditional",
        }),
      },
      makeEnv()
    );

    expect(res.status).toBe(201);
    expect(mockEntitlementUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ generations_used: 1 })
    );
  });

  it("enqueues the subscriber tier, not a hardcoded free tier", async () => {
    mockEntitlementSelect.mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { tier: "pro", generations_used: 5, generations_limit: 100 },
          error: null,
        }),
      }),
    });

    const token = await signToken();
    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "a rose tattoo in traditional style",
          style: "traditional",
        }),
      },
      makeEnv()
    );

    expect(res.status).toBe(201);
    const queuePayload = mockQueueSend.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(queuePayload["tier"]).toBe("pro");
    expect(mockEntitlementUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ generations_used: 6 })
    );
  });

  it("returns 402 when entitlement quota exhausted", async () => {
    const token = await signToken();

    mockEntitlementSelect.mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { tier: "free", generations_used: 3, generations_limit: 3 },
          error: null,
        }),
      }),
    });

    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "a rose tattoo in traditional style",
          style: "traditional",
        }),
      },
      makeEnv()
    );

    expect(res.status).toBe(402);
    const body = (await res.json()) as { error: string; code: string };
    expect(body.code).toBe("QUOTA_EXCEEDED");
  });

  it("returns 400 for invalid body (prompt too short)", async () => {
    const token = await signToken();

    const res = await app.request(
      "/v1/generations",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          photoId: "photo_001",
          prompt: "short", // < 10 chars
          style: "traditional",
        }),
      },
      makeEnv()
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("VALIDATION_ERROR");
  });
});

describe("GET /v1/generations/:id", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultDbMocks();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request(
      `/v1/generations/${MOCK_GENERATION_ID}`,
      {},
      makeEnv()
    );
    expect(res.status).toBe(401);
  });

  it("returns current status + result URL when complete", async () => {
    const token = await signToken();

    const res = await app.request(
      `/v1/generations/${MOCK_GENERATION_ID}`,
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      id: string;
      status: string;
      resultUrl: string | null;
      createdAt: string;
    };
    expect(body.id).toBe(MOCK_GENERATION_ID);
    expect(body.status).toBe("complete");
    expect(body.resultUrl).toContain(MOCK_GENERATION_ID);
    expect(body.createdAt).toBeDefined();
  });

  it("returns null resultUrl when status is not complete", async () => {
    // Override select to return processing status
    mockGenerationSelect.mockReturnValueOnce({
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: {
          id: MOCK_GENERATION_ID,
          status: "processing",
          result_storage_key: null,
          created_at: new Date().toISOString(),
          seed: null,
          model_version: null,
        },
        error: null,
      }),
    });
    mockFrom.mockReturnValue({ select: mockGenerationSelect });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();

    const res = await app.request(
      `/v1/generations/${MOCK_GENERATION_ID}`,
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { resultUrl: string | null; status: string };
    expect(body.status).toBe("processing");
    expect(body.resultUrl).toBeNull();
  });

  it("returns 404 when generation not found", async () => {
    mockGenerationSelect.mockReturnValueOnce({
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "PGRST116", message: "Not found" },
      }),
    });
    mockFrom.mockReturnValue({ select: mockGenerationSelect });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();

    const res = await app.request(
      `/v1/generations/nonexistent-id`,
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(404);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("NOT_FOUND");
  });
});
