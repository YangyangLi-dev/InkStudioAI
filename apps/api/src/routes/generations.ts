/**
 * generations.ts — Generation pipeline API routes.
 *
 * POST /v1/generations  — Enqueue a new generation job
 * GET  /v1/generations/:id — Get current status and result URL
 */

import { Hono } from "hono";
import { z } from "zod";
import { createServiceRoleClient } from "@inkstudio/db";
import { canGenerate, QuotaExceededError, type Tier } from "@inkstudio/billing";
import type { AppEnv } from "../types.js";

const generations = new Hono<AppEnv>();

// ── Schemas ────────────────────────────────────────────────────────────────

const CreateGenerationBodySchema = z.object({
  photoId: z.string().min(1),
  prompt: z.string().min(10).max(500),
  style: z.string().min(1),
  elements: z.array(z.string()).optional().default([]),
});

// ── Routes ─────────────────────────────────────────────────────────────────

/**
 * POST /v1/generations
 * Auth: required
 * Body: { photoId, prompt, style, elements? }
 *
 * 1. Load entitlement from DB and call canGenerate()
 * 2. Insert generation row: status = "queued"
 * 3. Enqueue to GENERATION_QUEUE
 * 4. Return { generationId, status: "queued" }
 */
generations.post("/", async (c) => {
  const userId = c.get("userId");

  // Real entitlement check: load from DB and call canGenerate
  const db = createServiceRoleClient();
  const { data: entitlement, error: entError } = await db
    .from("entitlements")
    .select("tier, generations_used, generations_limit")
    .eq("user_id", userId)
    .single();

  if (entError || !entitlement) {
    // No entitlement row found — treat as free tier with 0 used
    try {
      canGenerate({ tier: "free", generationsUsed: 0 });
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        return c.json({ error: "Quota exceeded", code: "QUOTA_EXCEEDED" }, 402);
      }
      throw err;
    }
  } else {
    try {
      canGenerate({
        tier: entitlement.tier as Tier,
        generationsUsed: entitlement.generations_used,
      });
    } catch (err) {
      if (err instanceof QuotaExceededError) {
        return c.json({ error: "Quota exceeded", code: "QUOTA_EXCEEDED" }, 402);
      }
      throw err;
    }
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
