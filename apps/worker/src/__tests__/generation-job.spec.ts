import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleGenerationJob, type GenerationJobPayload, type WorkerEnv } from "../generation-consumer.js";

// ── REPLICATE_MOCK=1 is set via vitest.config.ts env ──────────────────────

// ── Hoisted mocks (must be declared before vi.mock factory uses them) ─────

const mockDbUpdate = vi.hoisted(() => vi.fn());
const mockDbEq = vi.hoisted(() => vi.fn());
const mockDbFrom = vi.hoisted(() => vi.fn());
const mockAddWatermark = vi.hoisted(() => vi.fn());
const mockOverlayOnPhoto = vi.hoisted(() => vi.fn());
const mockExtractStencil = vi.hoisted(() => vi.fn());
const mockCheckText = vi.hoisted(() => vi.fn());
const mockGenerate = vi.hoisted(() => vi.fn());

// ── Mock packages ─────────────────────────────────────────────────────────

vi.mock("@inkstudio/ai", () => ({
  generate: mockGenerate,
  buildPrompt: (input: { userText?: string }) => input.userText ?? "",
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
  overlayOnPhoto: mockOverlayOnPhoto,
  extractStencil: mockExtractStencil,
}));

const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// ── Mock R2 bucket ─────────────────────────────────────────────────────────

const USER_PHOTO_BYTES = Buffer.from("user-body-photo-bytes");
const DESIGN_BYTES = Buffer.from("tattoo-design-bytes");

const mockR2Put = vi.fn().mockResolvedValue(undefined);
const mockR2Get = vi.fn();

const mockEnv: WorkerEnv = {
  STORAGE: { put: mockR2Put, get: mockR2Get } as unknown as R2Bucket,
  REPLICATE_API_TOKEN: "test-token",
  OPENAI_API_KEY: "test-openai-key",
};

// ── Helpers ────────────────────────────────────────────────────────────────

function makePayload(overrides: Partial<GenerationJobPayload> = {}): GenerationJobPayload {
  return {
    generationId: "gen_test_001",
    userId: "user_test_001",
    photoId: "photo_test_001",
    photoStorageKey: "photos/user_test_001/photo_test_001.jpg",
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

    mockOverlayOnPhoto.mockImplementation((photo: Buffer, design: Buffer) =>
      Promise.resolve(Buffer.concat([photo, design, Buffer.from("COMPOSITE")]))
    );
    mockExtractStencil.mockResolvedValue(Buffer.from("stencil"));

    mockR2Get.mockResolvedValue({
      arrayBuffer: async () => Uint8Array.from(USER_PHOTO_BYTES).buffer,
    });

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

    // R2 should have received the preview (and possibly a stencil for paid tiers)
    expect(mockR2Put).toHaveBeenCalled();
    const previewPut = mockR2Put.mock.calls.find(
      (call) => call[0] === `previews/${payload.userId}/${payload.generationId}.jpg`
    );
    expect(previewPut).toBeDefined();
    const metadata = previewPut?.[2] as { httpMetadata: { contentType: string } };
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

  it("overlays the generated design onto the uploaded photo bytes", async () => {
    const payload = makePayload({ tier: "pro" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");
    expect(mockR2Get).toHaveBeenCalledWith(payload.photoStorageKey);
    expect(mockOverlayOnPhoto).toHaveBeenCalledOnce();
    const [photoArg] = mockOverlayOnPhoto.mock.calls[0] as [Buffer, Buffer];
    expect(Buffer.from(photoArg).toString()).toContain("user-body-photo-bytes");
  });

  it("does not pass an r2:// placeholder as the model image", async () => {
    const savedMock = process.env["REPLICATE_MOCK"];
    process.env["REPLICATE_MOCK"] = "0";

    mockGenerate.mockResolvedValueOnce({
      imageUrl: "https://cdn.example.com/design.png",
      seed: 7,
      model: "flux-dev",
    });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: async () => Uint8Array.from(DESIGN_BYTES).buffer,
    });
    vi.stubGlobal("fetch", fetchMock);

    const payload = makePayload({ tier: "pro" });
    const status = await handleGenerationJob(payload, mockEnv);

    expect(status).toBe("complete");
    expect(mockGenerate).toHaveBeenCalledOnce();
    const generateInput = mockGenerate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(JSON.stringify(generateInput)).not.toMatch(/r2:\/\//);
    expect(generateInput["photoUrl"]).toBeUndefined();
    expect(mockOverlayOnPhoto).toHaveBeenCalledOnce();

    process.env["REPLICATE_MOCK"] = savedMock;
  });
});
