import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleGenerationJob, type GenerationJobPayload, type WorkerEnv } from "../generation-consumer.js";

// ── REPLICATE_MOCK=1 is set via vitest.config.ts env ──────────────────────

// ── Hoisted mocks (must be declared before vi.mock factory uses them) ─────

const mockDbUpdate = vi.hoisted(() => vi.fn());
const mockDbEq = vi.hoisted(() => vi.fn());
const mockDbFrom = vi.hoisted(() => vi.fn());
const mockAddWatermark = vi.hoisted(() => vi.fn());
const mockCheckText = vi.hoisted(() => vi.fn());
const mockGenerate = vi.hoisted(() => vi.fn());

// ── Mock packages ─────────────────────────────────────────────────────────

vi.mock("@inkstudio/ai", () => ({
  generate: mockGenerate,
  ContentPolicyError: class ContentPolicyError extends Error {
    readonly code = "CONTENT_POLICY_ERROR";
    constructor(message = "Content policy violation") {
      super(message);
      this.name = "ContentPolicyError";
    }
  },
}));

vi.mock("@inkstudio/safety", () => ({
  checkText: mockCheckText,
  checkImage: vi.fn().mockResolvedValue({ safe: true, score: 0 }),
}));

vi.mock("@inkstudio/imaging", () => ({
  addWatermark: mockAddWatermark,
}));

const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// ── Mock R2 bucket ─────────────────────────────────────────────────────────

const mockR2Put = vi.fn().mockResolvedValue(undefined);

const mockEnv: WorkerEnv = {
  STORAGE: { put: mockR2Put } as unknown as R2Bucket,
  REPLICATE_API_TOKEN: "test-token",
  OPENAI_API_KEY: "test-openai-key",
};

// ── Helpers ────────────────────────────────────────────────────────────────

function makePayload(overrides: Partial<GenerationJobPayload> = {}): GenerationJobPayload {
  return {
    generationId: "gen_test_001",
    userId: "user_test_001",
    photoId: "photo_test_001",
    prompt: "a rose tattoo, traditional style",
    style: "traditional",
    tier: "free",
    ...overrides,
  };
}

function setupDefaultDbMocks() {
  mockDbEq.mockReturnValue({ error: null });
  mockDbUpdate.mockReturnValue({ eq: mockDbEq });
  mockDbFrom.mockReturnValue({ update: mockDbUpdate });
  mockCreateServiceRoleClient.mockReturnValue({ from: mockDbFrom });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("generation-job (REPLICATE_MOCK=1)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultDbMocks();

    // Default safe check
    mockCheckText.mockResolvedValue({ safe: true });

    // Default watermark passthrough
    mockAddWatermark.mockImplementation((buf: Buffer) =>
      Promise.resolve(Buffer.concat([buf, Buffer.from("WATERMARK")]))
    );

    // Default R2 mock
    mockR2Put.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("happy path: job dequeues → safety check → mock generate → store → DB status = complete", async () => {
    const payload = makePayload({ tier: "pro" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");

    // DB should be updated to "processing" then "complete"
    expect(mockDbUpdate).toHaveBeenCalledWith({ status: "processing" });
    expect(mockDbUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "complete",
        result_storage_key: expect.stringContaining("previews/"),
      })
    );

    // R2 should have received the image
    expect(mockR2Put).toHaveBeenCalledOnce();
    const [key, , metadata] = mockR2Put.mock.calls[0] as [
      string,
      Buffer,
      { httpMetadata: { contentType: string } },
    ];
    expect(key).toBe(`previews/${payload.userId}/${payload.generationId}.jpg`);
    expect(metadata.httpMetadata.contentType).toBe("image/jpeg");
  });

  it("Replicate failure: DB row updated to 'failed', error stored", async () => {
    // Force real generate path (not mock mode)
    const savedMock = process.env["REPLICATE_MOCK"];
    process.env["REPLICATE_MOCK"] = "0";

    mockGenerate.mockRejectedValueOnce(new Error("Replicate API failed"));

    const payload = makePayload();
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("failed");
    expect(mockDbUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed" })
    );

    process.env["REPLICATE_MOCK"] = savedMock;
  });

  it("content policy failure: DB row updated to 'blocked', reason stored", async () => {
    mockCheckText.mockResolvedValueOnce({ safe: false, reason: "hate" });

    const payload = makePayload({ prompt: "hate symbol tattoo" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("blocked");
    expect(mockDbUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ status: "blocked" })
    );
  });

  it("watermark IS applied for free-tier generation", async () => {
    const payload = makePayload({ tier: "free" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");
    expect(mockAddWatermark).toHaveBeenCalledOnce();
  });

  it("watermark NOT applied for paid-tier (pro) generation", async () => {
    const payload = makePayload({ tier: "pro" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");
    expect(mockAddWatermark).not.toHaveBeenCalled();
  });

  it("watermark NOT applied for studio-tier generation", async () => {
    const payload = makePayload({ tier: "studio" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");
    expect(mockAddWatermark).not.toHaveBeenCalled();
  });
});
