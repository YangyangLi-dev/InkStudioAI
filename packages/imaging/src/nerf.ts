/**
 * nerf.ts — Luma AI NeRF adapter for 3-D scar-covering reconstruction.
 *
 * Workflow:
 *   1. submitNerfJob()   — POST multi-photo set to Luma Dream Machine API.
 *   2. pollNerfJob()     — GET polling for async job completion.
 *
 * Documentation: https://lumaai.github.io/luma-web-library/
 */

const LUMA_API_BASE = "https://webapp.engineeringlumalabs.com/api/v2/capture";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface NerfJobInput {
  photoUrls: string[];
  userId: string;
  jobId: string;
}

export interface NerfSubmitResult {
  lumaJobId: string;
}

export interface NerfJobStatus {
  state: "pending" | "processing" | "completed" | "failed";
  meshUrl?: string;
  error?: string;
}

export class NerfApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "NerfApiError";
  }
}

// ── Validation ────────────────────────────────────────────────────────────────

function validatePhotoUrls(urls: string[]): void {
  if (urls.length < 2) {
    throw new Error("NeRF reconstruction requires at least 2 photos.");
  }
  if (urls.length > 15) {
    throw new Error("NeRF reconstruction supports at most 15 photos.");
  }
}

// ── API helpers ───────────────────────────────────────────────────────────────

function lumaHeaders(apiKey: string): Headers {
  return new Headers({
    "Authorization": `luma-api-key ${apiKey}`,
    "Content-Type": "application/json",
  });
}

async function lumaFetch(url: string, init: RequestInit, apiKey: string): Promise<unknown> {
  const res = await fetch(url, { ...init, headers: lumaHeaders(apiKey) });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    throw new NerfApiError(
      (body["error"] as string) ?? `Luma API error: ${res.status}`,
      res.status
    );
  }
  return res.json();
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Submits a NeRF capture job to Luma AI.
 *
 * @param input   Photos (2–15), user ID, internal job ID.
 * @param apiKey  Luma AI API key (`LUMA_API_KEY` env var).
 * @returns       `{ lumaJobId }` for subsequent `pollNerfJob` calls.
 */
export async function submitNerfJob(
  input: NerfJobInput,
  apiKey: string
): Promise<NerfSubmitResult> {
  validatePhotoUrls(input.photoUrls);

  const body = JSON.stringify({
    title: `inkstudio-scar-cover-${input.jobId}`,
    input_type: "image",
    images: input.photoUrls.map((url) => ({ url })),
  });

  const data = await lumaFetch(LUMA_API_BASE, { method: "POST", body }, apiKey) as {
    id: string;
  };
  return { lumaJobId: data.id };
}

/**
 * Polls the status of a Luma NeRF job.
 *
 * @param lumaJobId  Job ID returned by `submitNerfJob`.
 * @param apiKey     Luma AI API key.
 * @returns          Current `NerfJobStatus`.
 */
export async function pollNerfJob(
  lumaJobId: string,
  apiKey: string
): Promise<NerfJobStatus> {
  const data = await lumaFetch(
    `${LUMA_API_BASE}/${lumaJobId}`,
    { method: "GET" },
    apiKey
  ) as {
    state: string;
    output?: { mesh_url?: string };
    error?: string;
  };

  const state = data.state as NerfJobStatus["state"];

  return {
    state,
    meshUrl: data.output?.mesh_url,
    error: data.error,
  };
}
