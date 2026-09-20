/**
 * nerf.spec.ts — TDD tests for the Luma AI NeRF adapter.
 *
 * All network calls are intercepted via fetch mocking so no real API key
 * or network access is required.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  submitNerfJob,
  pollNerfJob,
  NerfJobStatus,
  NerfApiError,
} from "../nerf.js";

// ── fetch mock helpers ────────────────────────────────────────────────────────

function mockFetch(body: unknown, status = 200) {
  global.fetch = vi.fn().mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response);
}

// ── submitNerfJob ─────────────────────────────────────────────────────────────

describe("submitNerfJob", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("returns a job ID on success", async () => {
    mockFetch({ id: "luma-job-abc123", state: "pending" });
    const result = await submitNerfJob(
      { photoUrls: ["https://r2.example.com/p1.jpg", "https://r2.example.com/p2.jpg"], userId: "u-1", jobId: "job-1" },
      "test-api-key"
    );
    expect(result.lumaJobId).toBe("luma-job-abc123");
  });

  it("sends the correct Authorization header", async () => {
    mockFetch({ id: "luma-job-x", state: "pending" });
    const twoPhotos = ["https://r2.example.com/p1.jpg", "https://r2.example.com/p2.jpg"];
    await submitNerfJob(
      { photoUrls: twoPhotos, userId: "u-1", jobId: "j-1" },
      "my-secret-key"
    );
    const calls = (global.fetch as ReturnType<typeof vi.fn>).mock.calls;
    const callArgs = calls[0]!;
    const init = callArgs[1] as RequestInit;
    const headers = new Headers(init?.headers as Record<string, string>);
    expect(headers.get("Authorization")).toBe("luma-api-key my-secret-key");
  });

  it("throws NerfApiError when the API returns non-2xx", async () => {
    mockFetch({ error: "Unauthorized" }, 401);
    const twoPhotos = ["https://r2.example.com/p1.jpg", "https://r2.example.com/p2.jpg"];
    await expect(
      submitNerfJob({ photoUrls: twoPhotos, userId: "u-1", jobId: "j-1" }, "bad-key")
    ).rejects.toThrow(NerfApiError);
  });

  it("rejects when fewer than 2 photos provided", async () => {
    await expect(
      submitNerfJob(
        { photoUrls: ["https://r2.example.com/p.jpg"], userId: "u-1", jobId: "j-1" },
        "key"
      )
    ).rejects.toThrow(/at least 2 photos/i);
  });

  it("rejects when more than 15 photos provided", async () => {
    const urls = Array.from({ length: 16 }, (_, i) => `https://r2.example.com/${i}.jpg`);
    await expect(
      submitNerfJob({ photoUrls: urls, userId: "u-1", jobId: "j-1" }, "key")
    ).rejects.toThrow(/at most 15 photos/i);
  });
});

// ── pollNerfJob ───────────────────────────────────────────────────────────────

describe("pollNerfJob", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("returns processing status when job is still running", async () => {
    mockFetch({ id: "luma-job-123", state: "processing" });
    const status = await pollNerfJob("luma-job-123", "api-key");
    expect(status.state).toBe("processing");
    expect(status.meshUrl).toBeUndefined();
  });

  it("returns completed status with meshUrl when job finishes", async () => {
    mockFetch({
      id: "luma-job-123",
      state: "completed",
      output: { mesh_url: "https://cdn.luma.ai/mesh-abc.glb" },
    });
    const status = await pollNerfJob("luma-job-123", "api-key");
    expect(status.state).toBe("completed");
    expect(status.meshUrl).toBe("https://cdn.luma.ai/mesh-abc.glb");
  });

  it("returns failed status on API error response", async () => {
    mockFetch({ id: "luma-job-123", state: "failed", error: "Reconstruction failed" });
    const status = await pollNerfJob("luma-job-123", "api-key");
    expect(status.state).toBe("failed");
    expect(status.error).toBe("Reconstruction failed");
  });

  it("throws NerfApiError on non-2xx HTTP response", async () => {
    mockFetch({ error: "Not found" }, 404);
    await expect(pollNerfJob("bad-id", "key")).rejects.toThrow(NerfApiError);
  });
});
