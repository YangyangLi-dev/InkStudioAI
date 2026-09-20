/**
 * generation-consumer.ts — Cloudflare Queue consumer for generation jobs.
 *
 * Flow:
 *  1. Update DB status → "processing"
 *  2. Safety check prompt text
 *  3. Call Replicate (or mock) to generate image
 *  4. Apply watermark for free-tier
 *  5. Upload result to R2
 *  6. Update DB status → "complete" with result_storage_key
 *
 * On error → status = "failed"
 * On safety block → status = "blocked"
 */

import { generate, buildPrompt, ContentPolicyError } from "@inkstudio/ai";
import { checkText } from "@inkstudio/safety";
import { addWatermark, extractStencil, overlayOnPhoto } from "@inkstudio/imaging";
import { createServiceRoleClient } from "@inkstudio/db";

export interface GenerationJobPayload {
  generationId: string;
  userId: string;
  photoId: string;
  /** R2 object key for the uploaded body photo (never an `r2://` URL). */
  photoStorageKey: string;
  prompt: string;
  style: string;
  tier: "free" | "pro" | "studio";
}

export interface WorkerEnv {
  STORAGE: R2Bucket;
  REPLICATE_API_TOKEN?: string;
  OPENAI_API_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

// Minimal 1x1 transparent PNG for mock mode
const MOCK_IMAGE_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64"
);

async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch image from ${url}: ${res.status}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function loadPhotoBuffer(
  env: WorkerEnv,
  photoStorageKey: string
): Promise<Buffer> {
  if (!photoStorageKey || photoStorageKey.startsWith("r2://")) {
    throw new Error("Invalid photo storage key; expected an R2 object key");
  }

  const object = await env.STORAGE.get(photoStorageKey);
  if (!object) {
    throw new Error(`Photo not found in storage: ${photoStorageKey}`);
  }

  const arrayBuffer = await object.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

async function loadDesignBuffer(
  payload: GenerationJobPayload,
  env: WorkerEnv
): Promise<Buffer> {
  if (process.env["REPLICATE_MOCK"] === "1") {
    // Placeholder design only — the production result is still overlayOnPhoto(photo, design).
    return MOCK_IMAGE_BUFFER;
  }

  const prompt = buildPrompt({
    style: payload.style,
    userText: payload.prompt,
  });

  const result = await generate(
    {
      prompt,
      style: payload.style,
    },
    { apiToken: env.REPLICATE_API_TOKEN }
  );

  return fetchImageBuffer(result.imageUrl);
}

/**
 * Handles a single generation job from the queue.
 * Returns the status string for testing purposes.
 */
export async function handleGenerationJob(
  payload: GenerationJobPayload,
  env: WorkerEnv
): Promise<"complete" | "failed" | "blocked"> {
  const db = createServiceRoleClient();

  // 1. Mark as processing
  await db
    .from("generations")
    .update({ status: "processing" })
    .eq("id", payload.generationId);

  try {
    // 2. Safety check
    const textSafety = await checkText(payload.prompt, {
      apiKey: env.OPENAI_API_KEY,
    });

    if (!textSafety.safe) {
      await db
        .from("generations")
        .update({ status: "blocked", model_version: textSafety.reason ?? "safety_blocked" })
        .eq("id", payload.generationId);
      return "blocked";
    }

    // 3. Load the user's body photo and a tattoo design, then composite on-skin
    const photoBuffer = await loadPhotoBuffer(env, payload.photoStorageKey);
    const designBuffer = await loadDesignBuffer(payload, env);
    const composited = await overlayOnPhoto(photoBuffer, designBuffer);

    // 4. Apply watermark for free tier
    const finalBuffer =
      payload.tier === "free"
        ? await addWatermark(composited)
        : composited;

    // 5. Upload preview to R2
    const storageKey = `previews/${payload.userId}/${payload.generationId}.jpg`;

    await env.STORAGE.put(storageKey, finalBuffer, {
      httpMetadata: { contentType: "image/jpeg" },
    });

    // 5b. Generate stencil and upload to R2 (Pro/Studio tiers only)
    if (payload.tier !== "free") {
      try {
        const stencilBuffer = await extractStencil(finalBuffer);
        const stencilKey = `stencils/${payload.userId}/${payload.generationId}/stencil.png`;
        await env.STORAGE.put(stencilKey, stencilBuffer, {
          httpMetadata: { contentType: "image/png" },
        });
      } catch {
        // Stencil generation is non-critical — log and continue
      }
    }

    // 6. Mark as complete
    await db
      .from("generations")
      .update({ status: "complete", result_storage_key: storageKey })
      .eq("id", payload.generationId);

    return "complete";
  } catch (err) {
    if (err instanceof ContentPolicyError) {
      await db
        .from("generations")
        .update({ status: "blocked", model_version: "content_policy" })
        .eq("id", payload.generationId);
      return "blocked";
    }

    const errorMessage =
      err instanceof Error ? err.message : "Unknown generation error";

    await db
      .from("generations")
      .update({ status: "failed", model_version: errorMessage.slice(0, 255) })
      .eq("id", payload.generationId);

    return "failed";
  }
}
