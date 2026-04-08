import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types.js";

// ── JWT helpers ────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_test_library_123";
const OTHER_USER_ID = "user_other_library_456";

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

const mockFrom = vi.hoisted(() => vi.fn());
const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// ── S3 presigner mock ──────────────────────────────────────────────────────

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn().mockImplementation((_client: unknown, cmd: { input?: { Key?: string } }) => {
    const key = cmd?.input?.Key ?? "unknown";
    return Promise.resolve(`https://r2.example.com/${key}?signed=1`);
  }),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn().mockImplementation(() => ({})),
  GetObjectCommand: vi.fn().mockImplementation((input: { Key?: string }) => ({ input })),
}));

// ── Mock generation fixtures ───────────────────────────────────────────────

const MOCK_DESIGNS = [
  {
    id: "gen_001",
    name: "Rose Tattoo",
    tags: ["sleeve", "floral"],
    status: "complete",
    result_storage_key: "previews/user/gen_001.jpg",
    created_at: "2024-01-01T00:00:00Z",
  },
  {
    id: "gen_002",
    name: "Dragon Design",
    tags: ["back", "dragon"],
    status: "complete",
    result_storage_key: "previews/user/gen_002.jpg",
    created_at: "2024-01-02T00:00:00Z",
  },
  {
    id: "gen_003",
    name: null,
    tags: ["sleeve"],
    status: "queued",
    result_storage_key: null,
    created_at: "2024-01-03T00:00:00Z",
  },
];

// ── Default env for requests ───────────────────────────────────────────────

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
  const libraryRoute = await import("../routes/library.js");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);
  app.use("/v1/*", authMiddleware);
  app.route("/v1/library", libraryRoute.default);

  return app;
}

// ── GET /v1/library tests ──────────────────────────────────────────────────

describe("GET /v1/library", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/library", {}, makeEnv());
    expect(res.status).toBe(401);
  });

  it("returns current user's designs with pagination defaults", async () => {
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      contains: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: MOCK_DESIGNS, error: null, count: 3 }),
    };
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue(mockSelectBuilder) });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      designs: unknown[];
      total: number;
      page: number;
      limit: number;
    };
    expect(body.designs).toHaveLength(3);
    expect(body.total).toBe(3);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(20);
  });

  it("GET /v1/library?page=2&limit=5 — returns correct pagination params", async () => {
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      contains: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: [], error: null, count: 10 }),
    };
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue(mockSelectBuilder) });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library?page=2&limit=5",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      designs: unknown[];
      total: number;
      page: number;
      limit: number;
    };
    expect(body.page).toBe(2);
    expect(body.limit).toBe(5);
    expect(body.total).toBe(10);

    // Verify range was called with correct offset: (2-1)*5=5, end: 5+5-1=9
    expect(mockSelectBuilder.range).toHaveBeenCalledWith(5, 9);
  });

  it("GET /v1/library?tag=sleeve — filters by tag", async () => {
    const sleeveDesigns = MOCK_DESIGNS.filter((d) => d.tags.includes("sleeve"));
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      contains: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({ data: sleeveDesigns, error: null, count: sleeveDesigns.length }),
    };
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue(mockSelectBuilder) });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library?tag=sleeve",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { designs: unknown[]; total: number };
    expect(body.designs).toHaveLength(sleeveDesigns.length);

    // Verify contains was called with the tag filter
    expect(mockSelectBuilder.contains).toHaveBeenCalledWith("tags", ["sleeve"]);
  });

  it("returns resultUrl with signed URL for complete designs", async () => {
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      contains: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({
        data: [MOCK_DESIGNS[0]],
        error: null,
        count: 1,
      }),
    };
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue(mockSelectBuilder) });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      designs: Array<{ resultUrl: string | null }>;
    };
    expect(body.designs[0]?.resultUrl).toContain("r2.example.com");
    expect(body.designs[0]?.resultUrl).toContain("signed=1");
  });

  it("returns null resultUrl when result_storage_key is null", async () => {
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      contains: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      range: vi.fn().mockResolvedValue({
        data: [MOCK_DESIGNS[2]], // queued, no key
        error: null,
        count: 1,
      }),
    };
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue(mockSelectBuilder) });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library",
      { headers: { Authorization: `Bearer ${token}` } },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      designs: Array<{ resultUrl: string | null }>;
    };
    expect(body.designs[0]?.resultUrl).toBeNull();
  });
});

// ── PATCH /v1/library/:id tests ────────────────────────────────────────────

describe("PATCH /v1/library/:id", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renames own design → 200", async () => {
    const mockUpdateBuilder = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "gen_001", name: "Updated Rose", tags: ["sleeve", "floral"] },
        error: null,
      }),
    };

    // First call: ownership check (select)
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "gen_001", user_id: TEST_USER_ID },
        error: null,
      }),
    };

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue(mockSelectBuilder),
      update: vi.fn().mockReturnValue(mockUpdateBuilder),
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library/gen_001",
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Updated Rose" }),
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; name: string; tags: string[] };
    expect(body.id).toBe("gen_001");
    expect(body.name).toBe("Updated Rose");
  });

  it("returns 403 when trying to rename another user's design", async () => {
    // Ownership check returns null (design not found for this userId)
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "PGRST116", message: "Not found" },
      }),
    };

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue(mockSelectBuilder),
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken({ sub: OTHER_USER_ID });
    const res = await app.request(
      "/v1/library/gen_001",
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Stolen Name" }),
      },
      makeEnv()
    );

    expect(res.status).toBe(403);
  });

  it("updates tags on own design → 200", async () => {
    const mockUpdateBuilder = {
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "gen_001", name: "Rose Tattoo", tags: ["back", "floral"] },
        error: null,
      }),
    };

    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "gen_001", user_id: TEST_USER_ID },
        error: null,
      }),
    };

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue(mockSelectBuilder),
      update: vi.fn().mockReturnValue(mockUpdateBuilder),
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library/gen_001",
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ tags: ["back", "floral"] }),
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { tags: string[] };
    expect(body.tags).toEqual(["back", "floral"]);
  });
});

// ── DELETE /v1/library/:id tests ───────────────────────────────────────────

describe("DELETE /v1/library/:id", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("soft-deletes own design (sets deleted_at) → 204", async () => {
    const mockUpdateBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: "gen_001" }, error: null }),
    };

    // Ownership check returns the design
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: { id: "gen_001", user_id: TEST_USER_ID },
        error: null,
      }),
    };

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue(mockSelectBuilder),
      update: vi.fn().mockReturnValue(mockUpdateBuilder),
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken();
    const res = await app.request(
      "/v1/library/gen_001",
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
      makeEnv()
    );

    expect(res.status).toBe(204);
  });

  it("returns 403 when trying to delete another user's design", async () => {
    // Ownership check returns null
    const mockSelectBuilder = {
      eq: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "PGRST116", message: "Not found" },
      }),
    };

    mockFrom.mockReturnValue({
      select: vi.fn().mockReturnValue(mockSelectBuilder),
    });
    mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });

    const token = await signToken({ sub: OTHER_USER_ID });
    const res = await app.request(
      "/v1/library/gen_001",
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      },
      makeEnv()
    );

    expect(res.status).toBe(403);
  });
});
