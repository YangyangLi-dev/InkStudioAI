import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generate } from "../replicate-adapter.js";
import { getActiveTattooModel } from "../models.js";
import { ProviderError, ContentPolicyError } from "../errors.js";

// ── Helpers ────────────────────────────────────────────────────────────────

const MOCK_IMAGE_URL = "https://replicate.delivery/pbxt/fake-output.jpg";
const MOCK_PREDICTION_ID = "pred_abc123";

function makePrediction(
  status: string,
  output: string | string[] | null = null,
  error: string | null = null
) {
  return { id: MOCK_PREDICTION_ID, status, output, error };
}

const DEFAULT_INPUT = {
  photoUrl: "https://example.com/photo.jpg",
  prompt: "a rose tattoo, traditional style",
  style: "traditional",
  seed: 42,
};

// ── Mock fetch globally ───────────────────────────────────────────────────

const mockFetch = vi.fn();

// ── Tests ─────────────────────────────────────────────────────────────────

describe("replicate-adapter — generate()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    vi.stubEnv("REPLICATE_MOCK", "1");
    vi.stubEnv("REPLICATE_API_TOKEN", "test-token");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("calls correct Replicate endpoint with pinned model version", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await generate(DEFAULT_INPUT, { apiToken: "test-token" });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.replicate.com/v1/predictions");
    expect(options.method).toBe("POST");

    const body = JSON.parse(options.body as string) as {
      version: string;
      input: { seed: number };
    };
    // Mock version from models.ts (REPLICATE_MOCK=1)
    expect(body.version).toBe(
      "mock-version-00000000000000000000000000000000"
    );
    expect(body.input.seed).toBe(42);
  });

  it("normalises response to { imageUrl, seed, model }", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await generate(DEFAULT_INPUT, { apiToken: "test-token" });

    expect(result).toMatchObject({
      imageUrl: MOCK_IMAGE_URL,
      seed: 42,
      model: expect.stringContaining("black-forest-labs/flux-dev"),
    });
  });

  it("retries on 429 (max 3 attempts, exponential backoff)", async () => {
    vi.useFakeTimers();

    // Two 429 responses then success
    mockFetch
      .mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 }))
      .mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });

    // Advance timers to skip backoff waits
    await vi.runAllTimersAsync();

    const result = await generatePromise;
    expect(result.imageUrl).toBe(MOCK_IMAGE_URL);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });

  it("retries on 5xx (max 3 attempts, exponential backoff)", async () => {
    vi.useFakeTimers();

    mockFetch
      .mockResolvedValueOnce(new Response("Internal Server Error", { status: 503 }))
      .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    await vi.runAllTimersAsync();

    const result = await generatePromise;
    expect(result.imageUrl).toBe(MOCK_IMAGE_URL);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });

  it("throws ProviderError after max retries exhausted", async () => {
    vi.useFakeTimers();

    // All 3 attempts fail with 503
    mockFetch
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }))
      .mockResolvedValueOnce(new Response("Service Unavailable", { status: 503 }));

    // Wrap the promise so we can catch and advance timers simultaneously
    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    const caught = generatePromise.catch((err) => err);

    await vi.runAllTimersAsync();

    const result = await caught;
    expect(result).toBeInstanceOf(ProviderError);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });

  it("throws ContentPolicyError on Replicate 422", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: "NSFW content detected" }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toThrow(ContentPolicyError);

    // 422 should NOT be retried
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("throws ContentPolicyError with default message when 422 body is not a string detail", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: { code: 422 } }),
        { status: 422, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toThrow("Content policy violation detected by Replicate");
  });

  it("throws ProviderError on unexpected non-retryable HTTP error (e.g. 403)", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response("Forbidden", { status: 403 })
    );

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("throws ProviderError when fetch throws a network error", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network unreachable"));

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("throws ProviderError when fetch throws a non-Error network failure", async () => {
    mockFetch.mockRejectedValueOnce("connection refused");

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("throws ProviderError when output is null/missing", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", null)),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    await expect(
      generate(DEFAULT_INPUT, { apiToken: "test-token" })
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it("handles string (non-array) output from Replicate", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", MOCK_IMAGE_URL)),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await generate(DEFAULT_INPUT, { apiToken: "test-token" });
    expect(result.imageUrl).toBe(MOCK_IMAGE_URL);
  });

  it("polls prediction status when initial response is not succeeded", async () => {
    vi.useFakeTimers();

    // Initial POST returns "starting" status
    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("starting")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // First poll: still processing
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("processing")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      // Second poll: succeeded
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    await vi.runAllTimersAsync();

    const result = await generatePromise;
    expect(result.imageUrl).toBe(MOCK_IMAGE_URL);
    // 1 POST + 2 polls
    expect(mockFetch).toHaveBeenCalledTimes(3);

    vi.useRealTimers();
  });

  it("throws ProviderError when polling returns non-ok status", async () => {
    vi.useFakeTimers();

    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("starting")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response("Internal Server Error", { status: 500 })
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    const caught = generatePromise.catch((err) => err);
    await vi.runAllTimersAsync();

    const result = await caught;
    expect(result).toBeInstanceOf(ProviderError);

    vi.useRealTimers();
  });

  it("throws ProviderError when prediction fails during polling", async () => {
    vi.useFakeTimers();

    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("starting")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("failed", null, "Out of memory")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    const caught = generatePromise.catch((err) => err);
    await vi.runAllTimersAsync();

    const result = await caught;
    expect(result).toBeInstanceOf(ProviderError);
    expect((result as ProviderError).message).toContain("Out of memory");

    vi.useRealTimers();
  });

  it("throws ProviderError when prediction is canceled during polling", async () => {
    vi.useFakeTimers();

    mockFetch
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("starting")),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify(makePrediction("canceled", null, null)),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const generatePromise = generate(DEFAULT_INPUT, { apiToken: "test-token" });
    const caught = generatePromise.catch((err) => err);
    await vi.runAllTimersAsync();

    const result = await caught;
    expect(result).toBeInstanceOf(ProviderError);
    expect((result as ProviderError).message).toContain("canceled");

    vi.useRealTimers();
  });

  it("uses REPLICATE_API_TOKEN env var when no apiToken option provided", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await generate(DEFAULT_INPUT);
    expect(result.imageUrl).toBe(MOCK_IMAGE_URL);

    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = options.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Token test-token");
  });

  it("generates a random seed when none is provided", async () => {
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify(makePrediction("succeeded", [MOCK_IMAGE_URL])),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const inputWithoutSeed = {
      photoUrl: "https://example.com/photo.jpg",
      prompt: "a rose tattoo",
      style: "traditional",
    };

    const result = await generate(inputWithoutSeed, { apiToken: "test-token" });
    expect(typeof result.seed).toBe("number");
    expect(result.seed).toBeGreaterThanOrEqual(0);
    expect(result.seed).toBeLessThan(2_147_483_647);
  });
});

// ── models.ts ─────────────────────────────────────────────────────────────

describe("getActiveTattooModel()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns mock model version when REPLICATE_MOCK=1", () => {
    vi.stubEnv("REPLICATE_MOCK", "1");
    const model = getActiveTattooModel();
    expect(model.version).toBe("mock-version-00000000000000000000000000000000");
    expect(model.id).toBe("black-forest-labs/flux-dev");
  });

  it("returns pinned production model version when REPLICATE_MOCK is unset", () => {
    vi.stubEnv("REPLICATE_MOCK", "");
    const model = getActiveTattooModel();
    // Production version is a 64-char hex string
    expect(model.version).toMatch(/^[0-9a-f]{64}$/);
    expect(model.id).toBe("black-forest-labs/flux-dev");
  });
});
