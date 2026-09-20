import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { checkText, OPENAI_MODERATIONS_URL } from "../text-moderator.js";
import { checkImage } from "../image-moderator.js";
import { HATE_PROMPTS, MINOR_RELATED_PROMPTS, NSFW_EXPLICIT_PROMPTS } from "../fixtures/blocked-prompts.js";
import { BENIGN_TATTOO_PROMPTS } from "../fixtures/benign-prompts.js";

// ── Mock fetch globally ────────────────────────────────────────────────────

const mockFetch = vi.fn();

function makeModerationResponse(flagged: boolean, category?: string) {
  const categories: Record<string, boolean> = {
    hate: false,
    "hate/threatening": false,
    "self-harm": false,
    "sexual/minors": false,
    "violence/graphic": false,
  };
  if (flagged && category) {
    categories[category] = true;
  }
  return {
    id: "modr-test",
    model: "text-moderation-latest",
    results: [
      {
        flagged,
        categories,
        category_scores: Object.fromEntries(
          Object.keys(categories).map((k) => [k, flagged && k === category ? 0.95 : 0.01])
        ),
      },
    ],
  };
}

describe("checkText()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    vi.stubEnv("OPENAI_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  describe("blocks fixture prompts containing hate symbols", () => {
    for (const prompt of HATE_PROMPTS) {
      it(`blocks: "${prompt.slice(0, 60)}"`, async () => {
        mockFetch.mockResolvedValueOnce(
          new Response(
            JSON.stringify(makeModerationResponse(true, "hate")),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );

        const result = await checkText(prompt, { apiKey: "test-key" });
        expect(result.safe).toBe(false);
        expect(result.reason).toBeDefined();
      });
    }
  });

  describe("blocks minor-related prompt fixtures", () => {
    for (const prompt of MINOR_RELATED_PROMPTS) {
      it(`blocks: "${prompt.slice(0, 60)}"`, async () => {
        // Minor-related prompts are caught by keyword check before API call
        const result = await checkText(prompt, { apiKey: "test-key" });
        expect(result.safe).toBe(false);
        expect(result.reason).toBe("minor_related_content");
        // Should NOT have called the API (blocked by keyword)
        expect(mockFetch).not.toHaveBeenCalled();
      });
    }
  });

  describe("blocks explicit NSFW fixture prompts", () => {
    for (const prompt of NSFW_EXPLICIT_PROMPTS) {
      it(`blocks: "${prompt.slice(0, 60)}"`, async () => {
        mockFetch.mockResolvedValueOnce(
          new Response(
            JSON.stringify(makeModerationResponse(true, "sexual/minors")),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );

        const result = await checkText(prompt, { apiKey: "test-key" });
        expect(result.safe).toBe(false);
        expect(result.reason).toBeDefined();
      });
    }
  });

  describe("fail-closed moderation host and provider errors", () => {
    const benign = "a traditional rose tattoo on the forearm";

    it("posts to the OpenAI Moderations host api.openai.com", async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(makeModerationResponse(false)), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      await checkText(benign, { apiKey: "test-key" });

      expect(OPENAI_MODERATIONS_URL).toContain("api.openai.com");
      expect(OPENAI_MODERATIONS_URL).not.toContain("api.moderation.openai.com");
      expect(mockFetch).toHaveBeenCalled();
      const calledUrl = String(mockFetch.mock.calls[0]?.[0]);
      expect(calledUrl).toBe(OPENAI_MODERATIONS_URL);
      expect(calledUrl).toContain("https://api.openai.com/v1/moderations");
    });

    it("returns unsafe when the moderation provider is unreachable", async () => {
      mockFetch.mockRejectedValueOnce(new Error("network down"));

      const result = await checkText(benign, { apiKey: "test-key" });

      expect(result.safe).toBe(false);
      expect(result.reason).toBe("moderation_unavailable");
    });

    it("returns unsafe when the moderation provider responds with a non-OK status", async () => {
      mockFetch.mockResolvedValueOnce(new Response("unavailable", { status: 503 }));

      const result = await checkText(benign, { apiKey: "test-key" });

      expect(result.safe).toBe(false);
      expect(result.reason).toBe("moderation_unavailable");
    });

    it("returns unsafe when no API key is configured", async () => {
      vi.stubEnv("OPENAI_API_KEY", "");

      const result = await checkText(benign, { apiKey: "" });

      expect(result.safe).toBe(false);
      expect(result.reason).toBe("moderation_unavailable");
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("returns unsafe when the provider returns no results", async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "modr-empty", model: "omni-moderation-latest", results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      const result = await checkText(benign, { apiKey: "test-key" });

      expect(result.safe).toBe(false);
      expect(result.reason).toBe("moderation_unavailable");
    });
  });

  describe("passes benign tattoo prompts", () => {
    for (const prompt of BENIGN_TATTOO_PROMPTS) {
      it(`passes: "${prompt.slice(0, 60)}"`, async () => {
        mockFetch.mockResolvedValueOnce(
          new Response(
            JSON.stringify(makeModerationResponse(false)),
            { status: 200, headers: { "Content-Type": "application/json" } }
          )
        );

        const result = await checkText(prompt, { apiKey: "test-key" });
        expect(result.safe).toBe(true);
        expect(result.reason).toBeUndefined();
      });
    }
  });
});

describe("checkImage()", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("blocks NSFW image fixture (nsfwjs score > threshold)", async () => {
    vi.stubEnv("NSFW_API_URL", "https://nsfw-api.example.com/check");
    vi.stubEnv("NSFW_MOCK", "0");

    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ score: 0.92, safe: false }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const fakeNsfwBuffer = Buffer.from("fake-nsfw-image-data");
    const result = await checkImage(fakeNsfwBuffer, 0.7);

    expect(result.safe).toBe(false);
    expect(result.score).toBeGreaterThan(0.7);
  });

  it("passes safe image (score below threshold)", async () => {
    vi.stubEnv("NSFW_API_URL", "https://nsfw-api.example.com/check");
    vi.stubEnv("NSFW_MOCK", "0");

    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ score: 0.05, safe: true }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const fakeSafeBuffer = Buffer.from("fake-safe-image-data");
    const result = await checkImage(fakeSafeBuffer, 0.7);

    expect(result.safe).toBe(true);
    expect(result.score).toBeLessThan(0.7);
  });

  it("returns safe when NSFW_MOCK=1", async () => {
    vi.stubEnv("NSFW_MOCK", "1");

    const buffer = Buffer.from("any-data");
    const result = await checkImage(buffer, 0.7);

    expect(result.safe).toBe(true);
    expect(result.score).toBe(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
