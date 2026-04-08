import { describe, it, expect, beforeAll, vi } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types.js";

// ── JWT helpers ───────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_test_photos_123";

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

// ── Mock S3 client ────────────────────────────────────────────────────────────

const FAKE_PRESIGNED_URL =
  "https://r2.example.com/photos/user_test_photos_123/abc.jpg?X-Amz-Signature=fake";

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn().mockResolvedValue(FAKE_PRESIGNED_URL),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn().mockImplementation(() => ({})),
  PutObjectCommand: vi.fn().mockImplementation((params: unknown) => ({ ...params as object })),
}));

// ── Mock DB (Supabase) ────────────────────────────────────────────────────────

const mockPhotoId = "photo_mock_uuid_001";

const mockSupabaseInsert = vi.fn().mockReturnValue({
  select: vi.fn().mockReturnValue({
    single: vi.fn().mockResolvedValue({
      data: { id: mockPhotoId },
      error: null,
    }),
  }),
});

const mockConsentInsert = vi.fn().mockReturnValue({
  error: null,
});

// Supabase from() chains: table-specific behaviour
const mockFrom = vi.fn().mockImplementation((table: string) => {
  if (table === "photos") {
    return { insert: mockPhotoInsert };
  }
  if (table === "consent_log") {
    return { insert: mockConsentInsert };
  }
  return {};
});

// photos insert that returns select().single()
const mockPhotoInsert = vi.fn().mockReturnValue({
  select: vi.fn().mockReturnValue({
    single: vi.fn().mockResolvedValue({
      data: { id: mockPhotoId },
      error: null,
    }),
  }),
});

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: vi.fn().mockReturnValue({
    from: mockFrom,
  }),
}));

// ── Build test app ────────────────────────────────────────────────────────────

async function buildApp() {
  const { authMiddleware } = await import("../middleware/auth.js");
  const { corsMiddleware } = await import("../middleware/cors.js");
  const { errorHandler } = await import("../middleware/error.js");
  const photosRoute = await import("../routes/photos.js");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);
  app.use("/v1/*", authMiddleware);
  app.route("/v1/photos", photosRoute.default);

  return app;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /v1/photos/upload-url", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    process.env["R2_ACCOUNT_ID"] = "test-account-id";
    process.env["R2_ACCESS_KEY_ID"] = "test-key-id";
    process.env["R2_SECRET_ACCESS_KEY"] = "test-secret-key";
    process.env["R2_BUCKET_NAME"] = "test-bucket";
    app = await buildApp();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/photos/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentType: "image/jpeg", fileSizeBytes: 1024 }),
    });
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toMatchObject({ error: "Unauthorized", code: "MISSING_TOKEN" });
  });

  it("returns { uploadUrl, key } for valid authenticated request", async () => {
    const token = await signToken();
    const res = await app.request("/v1/photos/upload-url", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ contentType: "image/jpeg", fileSizeBytes: 1024 }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { uploadUrl: string; key: string };
    expect(typeof body.uploadUrl).toBe("string");
    expect(body.uploadUrl.length).toBeGreaterThan(0);
    expect(typeof body.key).toBe("string");
    expect(body.key).toMatch(/^photos\/user_test_photos_123\/.+\.(jpg|jpeg|png|heic)$/);
  });

  it("returns 400 when fileSizeBytes exceeds 10MB", async () => {
    const token = await signToken();
    const res = await app.request("/v1/photos/upload-url", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contentType: "image/jpeg",
        fileSizeBytes: 10 * 1024 * 1024 + 1,
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("FILE_TOO_LARGE");
  });

  it("returns 400 for unsupported mime type", async () => {
    const token = await signToken();
    const res = await app.request("/v1/photos/upload-url", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ contentType: "image/gif", fileSizeBytes: 1024 }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("UNSUPPORTED_TYPE");
  });
});

describe("POST /v1/photos/confirm", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    app = await buildApp();
  });

  it("rejects unauthenticated request → 401", async () => {
    const res = await app.request("/v1/photos/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "photos/user_test_photos_123/abc.jpg", consent: true }),
    });
    expect(res.status).toBe(401);
  });

  it("rejects if consent=false → 400 CONSENT_REQUIRED (PIPEDA requirement)", async () => {
    const token = await signToken();
    const res = await app.request("/v1/photos/confirm", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ key: "photos/user_test_photos_123/abc.jpg", consent: false }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; code: string };
    expect(body).toMatchObject({ error: "Consent required", code: "CONSENT_REQUIRED" });
  });

  it("rejects unknown storage key (wrong user prefix) → 400", async () => {
    const token = await signToken();
    const res = await app.request("/v1/photos/confirm", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ key: "photos/other_user_999/abc.jpg", consent: true }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("INVALID_KEY");
  });

  it("creates DB row with consent_given_at if consent=true → returns { photoId }", async () => {
    const token = await signToken();
    const validKey = `photos/${TEST_USER_ID}/some-uuid.jpg`;
    const res = await app.request("/v1/photos/confirm", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ key: validKey, consent: true }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { photoId: string };
    expect(typeof body.photoId).toBe("string");
    expect(body.photoId.length).toBeGreaterThan(0);
  });

  it("returns 500 when DB insert fails", async () => {
    // Override mockPhotoInsert to simulate a DB error
    mockPhotoInsert.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: null,
          error: new Error("DB connection failed"),
        }),
      }),
    });

    const token = await signToken();
    const validKey = `photos/${TEST_USER_ID}/some-uuid.jpg`;
    const res = await app.request("/v1/photos/confirm", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ key: validKey, consent: true }),
    });
    expect(res.status).toBe(500);
    const body = (await res.json()) as { code: string };
    expect(body.code).toBe("DB_ERROR");
  });
});
