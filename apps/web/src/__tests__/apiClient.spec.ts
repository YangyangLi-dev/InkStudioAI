import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import { createApiClient, createBrowserApiClient, ApiError } from "../lib/apiClient";

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const BASE_URL = "https://api.example.com";

const userBody = {
  id: "00000000-0000-0000-0000-000000000001",
  email: "alice@example.com",
  createdAt: "2024-01-01T00:00:00Z",
  deletedAt: null,
  tier: "pro" as const,
  generationsUsed: 5,
  generationsLimit: 100,
};

const photoConfirmBody = {
  photoId: "00000000-0000-0000-0000-000000000010",
};

const generationQueuedBody = {
  generationId: "00000000-0000-0000-0000-000000000020",
  status: "queued",
};

const generationStatusBody = {
  id: "00000000-0000-0000-0000-000000000020",
  status: "complete",
  resultUrl: "https://cdn.example.com/result.png",
  createdAt: "2024-01-01T00:00:00Z",
};

const validGenerationRequest = {
  photoId: "00000000-0000-0000-0000-000000000010",
  prompt: "A bold traditional eagle tattoo on the forearm",
  style: "traditional",
  elements: ["eagle", "feathers"],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeConfig(token: string | null = "tok_test") {
  return {
    baseUrl: BASE_URL,
    getAccessToken: vi.fn().mockResolvedValue(token),
  };
}

function mockFetchOk(body: unknown, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status,
      json: vi.fn().mockResolvedValue(body),
    }),
  );
}

function mockFetchError(status: number, errorBody?: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: false,
      status,
      json: vi.fn().mockResolvedValue(errorBody ?? {}),
    }),
  );
}

// ─── Core apiFetch behaviour ───────────────────────────────────────────────────

describe("apiFetch (via createApiClient)", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed result on successful fetch with valid schema", async () => {
    mockFetchOk(userBody);
    const client = createApiClient(makeConfig());
    const result = await client.me.get();
    expect(result.email).toBe("alice@example.com");
  });

  it("throws ApiError with status code when response is not ok", async () => {
    mockFetchError(404, { code: "NOT_FOUND", error: "Resource not found" });
    const client = createApiClient(makeConfig());
    await expect(client.me.get()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiError &&
        err.status === 404 &&
        err.code === "NOT_FOUND"
      );
    });
  });

  it("throws ApiError with INVALID_RESPONSE when body fails Zod validation", async () => {
    mockFetchOk({ id: "123", unexpected: true });
    const client = createApiClient(makeConfig());
    await expect(client.me.get()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiError &&
        err.status === 500 &&
        err.code === "INVALID_RESPONSE"
      );
    });
  });

  it("still makes the request when auth token is null", async () => {
    mockFetchOk(userBody);
    const client = createApiClient(makeConfig(null));
    await expect(client.me.get()).resolves.toBeDefined();

    const fetchMock = global.fetch as Mock;
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBeUndefined();
  });

  it("passes Authorization and Content-Type headers through to the request", async () => {
    mockFetchOk(userBody);
    const client = createApiClient(makeConfig("tok_test"));
    await client.me.get();

    const fetchMock = global.fetch as Mock;
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer tok_test");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("propagates network errors when fetch throws", async () => {
    const networkError = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(networkError));
    const client = createApiClient(makeConfig());
    await expect(client.me.get()).rejects.toThrow("Failed to fetch");
  });

  it("uses UNKNOWN_ERROR code when error body has no code field", async () => {
    mockFetchError(500);
    const client = createApiClient(makeConfig());
    await expect(client.me.get()).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof ApiError &&
        err.status === 500 &&
        err.code === "UNKNOWN_ERROR"
      );
    });
  });

  it("uses HTTP status message when error body has no error field", async () => {
    mockFetchError(503, { code: "OVERLOADED" });
    const client = createApiClient(makeConfig());
    let caughtError: unknown;
    try {
      await client.me.get();
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(ApiError);
    expect((caughtError as ApiError).message).toBe("HTTP 503");
  });
});

// ─── Generation request pre-validation ────────────────────────────────────────

describe("generations.create — request validation", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("throws ApiError 400 INVALID_REQUEST for empty request object", async () => {
    const client = createApiClient(makeConfig());
    let caughtError: unknown;
    try {
      await client.generations.create({} as never);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(ApiError);
    expect((caughtError as ApiError).status).toBe(400);
    expect((caughtError as ApiError).code).toBe("INVALID_REQUEST");
  });

  it("sends valid generation request and returns parsed result", async () => {
    mockFetchOk(generationQueuedBody);
    const client = createApiClient(makeConfig());
    const result = await client.generations.create(validGenerationRequest);
    expect(result.status).toBe("queued");
    expect(result.generationId).toBe("00000000-0000-0000-0000-000000000020");
  });
});

// ─── All endpoint methods ──────────────────────────────────────────────────────

describe("client endpoint methods", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("photos.confirm sends POST { key, consent } matching the API", async () => {
    mockFetchOk(photoConfirmBody);
    const client = createApiClient(makeConfig());
    const result = await client.photos.confirm({
      key: "uploads/photo.jpg",
      consent: true,
    });
    expect(result.photoId).toBe("00000000-0000-0000-0000-000000000010");

    const fetchMock = global.fetch as Mock;
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE_URL}/v1/photos/confirm`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      key: "uploads/photo.jpg",
      consent: true,
    });
  });

  it("generations.get sends GET to correct URL and returns result", async () => {
    mockFetchOk(generationStatusBody);
    const client = createApiClient(makeConfig());
    const result = await client.generations.get(
      "00000000-0000-0000-0000-000000000020",
    );
    expect(result.id).toBe("00000000-0000-0000-0000-000000000020");

    const fetchMock = global.fetch as Mock;
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(
      `${BASE_URL}/v1/generations/00000000-0000-0000-0000-000000000020`,
    );
  });

  it("library.list hits /v1/library", async () => {
    mockFetchOk({
      designs: [],
      total: 0,
      page: 1,
      limit: 20,
    });
    const client = createApiClient(makeConfig());
    const result = await client.library.list({ page: 1 });
    expect(result.total).toBe(0);

    const fetchMock = global.fetch as Mock;
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(`${BASE_URL}/v1/library?page=1`);
  });

  it("billing.checkout hits /v1/billing/checkout", async () => {
    mockFetchOk({ checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test" });
    const client = createApiClient(makeConfig());
    const result = await client.billing.checkout("pro");
    expect(result.checkoutUrl).toContain("checkout.stripe.com");

    const fetchMock = global.fetch as Mock;
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(`${BASE_URL}/v1/billing/checkout`);
  });

  it("createBrowserApiClient prefixes /api", async () => {
    mockFetchOk(userBody);
    const client = createBrowserApiClient(async () => "tok", "/api");
    await client.me.get();
    const fetchMock = global.fetch as Mock;
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/v1/me");
  });

  it("photos.uploadUrl posts content type and size", async () => {
    mockFetchOk({ uploadUrl: "https://r2.example.com/put", key: "photos/u/a.jpg" });
    const client = createApiClient(makeConfig());
    const result = await client.photos.uploadUrl({
      contentType: "image/jpeg",
      fileSizeBytes: 12,
    });
    expect(result.key).toBe("photos/u/a.jpg");
  });

  it("me.export and me.delete hit /v1/me", async () => {
    mockFetchOk({ exportedAt: "2024-01-01T00:00:00Z" });
    const client = createApiClient(makeConfig());
    await client.me.export();
    const fetchMock = global.fetch as Mock;
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${BASE_URL}/v1/me/export`);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 204,
        json: vi.fn(),
      }),
    );
    await client.me.delete();
    expect((global.fetch as Mock).mock.calls[0]?.[0]).toBe(`${BASE_URL}/v1/me`);
  });

  it("encodes special characters in generation ID", async () => {
    mockFetchOk(generationStatusBody);
    const client = createApiClient(makeConfig());
    await client.generations.get("id with spaces");

    const fetchMock = global.fetch as Mock;
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe(`${BASE_URL}/v1/generations/id%20with%20spaces`);
  });
});
