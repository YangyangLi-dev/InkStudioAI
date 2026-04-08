import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { generate } from "../replicate-adapter.js";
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
});
