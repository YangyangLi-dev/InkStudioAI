/**
 * replicate-adapter.ts — fetch-based Replicate client with retry logic.
 *
 * Pinned model: black-forest-labs/flux-dev
 * - 429 / 5xx: retry up to 3 attempts, exponential backoff (1s/2s/4s)
 * - 422: throw ContentPolicyError immediately (no retry)
 * - Still failing after retries: throw ProviderError
 */

import { ContentPolicyError, ProviderError } from "./errors.js";
import { getActiveTattooModel } from "./models.js";

export interface GenerateInput {
  /** Optional reference image. Phase 1 jobs composite onto the user photo locally and omit this. */
  photoUrl?: string;
  prompt: string;
  style: string;
  seed?: number;
}

export interface GenerateOutput {
  imageUrl: string;
  seed: number;
  model: string;
}

export interface GenerateOptions {
  apiToken?: string;
}

interface ReplicatePrediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: string | string[] | null;
  error?: string | null;
  logs?: string | null;
}

const REPLICATE_API_BASE = "https://api.replicate.com/v1";
const MAX_RETRIES = 3;
const BASE_BACKOFF_MS = 1000;
const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 300_000; // 5 minutes

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status < 600);
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  options: RequestInit,
  attempt = 1
): Promise<Response> {
  const response = await fetch(url, options);

  if (response.status === 422) {
    return response; // Pass through for ContentPolicyError handling
  }

  if (isRetryableStatus(response.status) && attempt < MAX_RETRIES) {
    const backoff = BASE_BACKOFF_MS * Math.pow(2, attempt - 1);
    await sleep(backoff);
    return fetchWithRetry(url, options, attempt + 1);
  }

  return response;
}

async function pollPrediction(
  predictionId: string,
  headers: Record<string, string>
): Promise<ReplicatePrediction> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);

    const res = await fetch(`${REPLICATE_API_BASE}/predictions/${predictionId}`, {
      headers,
    });

    if (!res.ok) {
      throw new ProviderError(
        `Failed to poll prediction ${predictionId}: ${res.status}`,
        res.status
      );
    }

    const prediction = (await res.json()) as ReplicatePrediction;

    if (prediction.status === "succeeded") {
      return prediction;
    }

    if (prediction.status === "failed" || prediction.status === "canceled") {
      throw new ProviderError(
        `Prediction ${predictionId} ${prediction.status}: ${prediction.error ?? "unknown error"}`
      );
    }
  }

  throw new ProviderError(`Prediction ${predictionId} timed out after ${POLL_TIMEOUT_MS}ms`);
}

/**
 * Generates a tattoo image via Replicate.
 *
 * Retries on 429/5xx (max 3 attempts, 1s/2s/4s backoff).
 * Throws ContentPolicyError on 422.
 * Throws ProviderError after max retries or on non-retryable errors.
 */
export async function generate(
  input: GenerateInput,
  options: GenerateOptions = {}
): Promise<GenerateOutput> {
  const apiToken =
    options.apiToken ?? process.env["REPLICATE_API_TOKEN"] ?? "";

  const model = getActiveTattooModel();
  const seed = input.seed ?? Math.floor(Math.random() * 2_147_483_647);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Token ${apiToken}`,
    Prefer: "wait", // Replicate synchronous mode (if supported)
  };

  const modelInput: Record<string, unknown> = {
    prompt: input.prompt,
    seed,
    num_inference_steps: 28,
    guidance_scale: 3.5,
  };
  if (input.photoUrl) {
    modelInput["image"] = input.photoUrl;
  }

  const body = JSON.stringify({
    version: model.version,
    input: modelInput,
  });

  let response: Response;

  try {
    response = await fetchWithRetry(`${REPLICATE_API_BASE}/predictions`, {
      method: "POST",
      headers,
      body,
    });
  } catch (err) {
    throw new ProviderError(
      `Network error calling Replicate: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (response.status === 422) {
    const errorBody = await response.json().catch(() => ({})) as Record<string, unknown>;
    throw new ContentPolicyError(
      typeof errorBody["detail"] === "string"
        ? errorBody["detail"]
        : "Content policy violation detected by Replicate"
    );
  }

  if (!response.ok) {
    throw new ProviderError(
      `Replicate API error after retries: ${response.status} ${response.statusText}`,
      response.status
    );
  }

  const prediction = (await response.json()) as ReplicatePrediction;

  // If Replicate returned synchronously (status=succeeded), use directly
  let finalPrediction = prediction;

  if (prediction.status !== "succeeded") {
    finalPrediction = await pollPrediction(prediction.id, headers);
  }

  const rawOutput = finalPrediction.output;
  let imageUrl: string;

  if (Array.isArray(rawOutput) && typeof rawOutput[0] === "string") {
    imageUrl = rawOutput[0];
  } else if (typeof rawOutput === "string") {
    imageUrl = rawOutput;
  } else {
    throw new ProviderError("Replicate returned unexpected output format");
  }

  return {
    imageUrl,
    seed,
    model: `${model.id}:${model.version}`,
  };
}
