/**
 * generations.ts — Generation pipeline API routes.
 *
 * POST /v1/generations  — Enqueue a new generation job
 * GET  /v1/generations/:id — Get current status and result URL
 */

import { Hono } from "hono";
import { z } from "zod";
import { createServiceRoleClient } from "@inkstudio/db";
import type { AppEnv } from "../types.js";

const generations = new Hono<AppEnv>();

// ── Schemas ────────────────────────────────────────────────────────────────

const CreateGenerationBodySchema = z.object({
  photoId: z.string().min(1),
  prompt: z.string().min(10).max(500),
  style: z.string().min(1),
  elements: z.array(z.string()).optional().default([]),
});

// ── Helpers ────────────────────────────────────────────────────────────────

function getEnvVar(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env) {
    return process.env[key];
  }
  return undefined;
}

// ── Routes ─────────────────────────────────────────────────────────────────

/**
 * POST /v1/generations
 * Auth: required
 * Body: { photoId, prompt, style, elements? }
 *
 * 1. Check entitlement (Phase 1F: env QUOTA_EXHAUSTED=1 → 402)
 * 2. Insert generation row: status = "queued"
 * 3. Enqueue to GENERATION_QUEUE
 * 4. Return { generationId, status: "queued" }
 */
generations.post("/", async (c) => {
  const userId = c.get("userId");

  // Phase 1F simplified entitlement check (Phase 1G will replace with real check)
  const bindingEnv = (c.env as unknown as Record<string, string | undefined>) ?? {};
  const quotaExhausted =
    getEnvVar("QUOTA_EXHAUSTED") === "1" ||
    bindingEnv["QUOTA_EXHAUSTED"] === "1";

  if (quotaExhausted) {
    return c.json(
      { error: "Quota exceeded", code: "QUOTA_EXCEEDED" },
      402
    );
  }

  const rawBody = await c.req.json().catch(() => null);
  const parseResult = CreateGenerationBodySchema.safeParse(rawBody);

  if (!parseResult.success) {
    return c.json(
      {
        error: "Invalid request body",
        code: "VALIDATION_ERROR",
        details: parseResult.error.issues,
      },
      400
    );
  }

  const { photoId, prompt, style, elements } = parseResult.data;

  const db = createServiceRoleClient();

  // Insert generation row
  const { data: generationData, error: dbError } = await db
    .from("generations")
    .insert({
      user_id: userId,
      photo_id: photoId,
      prompt,
      style,
      status: "queued",
      tags: elements,
    })
    .select("id")
    .single();

  if (dbError || !generationData) {
    return c.json(
      { error: "Failed to create generation record", code: "DB_ERROR" },
      500
    );
  }

  const generationId = generationData.id as string;

  // Enqueue to GENERATION_QUEUE (Cloudflare Queue)
  const queue = c.env?.GENERATION_QUEUE;
  if (queue) {
    await queue.send({
      generationId,
      userId,
      photoId,
      prompt,
      style,
      tier: "free", // Phase 1G will determine tier from subscription
    });
  }

  return c.json({ generationId, status: "queued" }, 201);
});

/**
 * GET /v1/generations/:id
 * Auth: required
 * Returns: { id, status, resultUrl?, createdAt }
 */
generations.get("/:id", async (c) => {
  const userId = c.get("userId");
  const generationId = c.req.param("id");

  const db = createServiceRoleClient();

  const { data: generation, error } = await db
    .from("generations")
    .select(
      "id, status, result_storage_key, created_at, seed, model_version"
    )
    .eq("id", generationId)
    .eq("user_id", userId)
    .single();

  if (error || !generation) {
    return c.json(
      { error: "Generation not found", code: "NOT_FOUND" },
      404
    );
  }

  // Build result URL if complete
  // Phase 1F: return CDN URL placeholder; Phase 1G will generate signed R2 URLs
  let resultUrl: string | null = null;
  if (generation.status === "complete" && generation.result_storage_key) {
    resultUrl = `https://cdn.inkstudio.ai/${generation.result_storage_key as string}`;
  }

  return c.json({
    id: generation.id,
    status: generation.status,
    resultUrl,
    createdAt: generation.created_at,
  });
});

export default generations;
