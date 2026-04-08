/**
 * library.ts — Personal Design Library API routes.
 *
 * GET    /v1/library        — List current user's generations (paginated, tag-filterable)
 * PATCH  /v1/library/:id   — Rename/retag a design (ownership check)
 * DELETE /v1/library/:id   — Soft-delete a design (ownership check)
 */

import { Hono } from "hono";
import { z } from "zod";
import { createServiceRoleClient } from "@inkstudio/db";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { AppEnv } from "../types.js";

const library = new Hono<AppEnv>();

// ── Helpers ────────────────────────────────────────────────────────────────

const s3 = new S3Client({
  region: "auto",
  endpoint: process.env["R2_ENDPOINT"] ?? "https://r2.example.com",
  credentials: {
    accessKeyId: process.env["R2_ACCESS_KEY_ID"] ?? "placeholder",
    secretAccessKey: process.env["R2_SECRET_ACCESS_KEY"] ?? "placeholder",
  },
});

const R2_BUCKET = process.env["R2_BUCKET"] ?? "inkstudio-previews";
const SIGNED_URL_EXPIRES = 3600; // 1 hour

async function buildResultUrl(storageKey: string | null): Promise<string | null> {
  if (!storageKey) return null;
  const command = new GetObjectCommand({ Bucket: R2_BUCKET, Key: storageKey });
  return getSignedUrl(s3, command, { expiresIn: SIGNED_URL_EXPIRES });
}

// ── Schemas ────────────────────────────────────────────────────────────────

const ListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  tag: z.string().optional(),
});

const PatchBodySchema = z.object({
  name: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
});

// ── Routes ─────────────────────────────────────────────────────────────────

/**
 * GET /v1/library
 * Auth: required
 * Query: page (default 1), limit (default 20, max 50), tag (optional)
 * Returns: { designs, total, page, limit }
 */
library.get("/", async (c) => {
  const userId = c.get("userId");
  const rawQuery = c.req.query();

  const parseResult = ListQuerySchema.safeParse(rawQuery);
  if (!parseResult.success) {
    return c.json(
      { error: "Invalid query parameters", code: "VALIDATION_ERROR" },
      400
    );
  }

  const { page, limit, tag } = parseResult.data;
  const offset = (page - 1) * limit;

  const db = createServiceRoleClient();
  let query = db
    .from("generations")
    .select("id, name, tags, status, result_storage_key, created_at", {
      count: "exact",
    })
    .eq("user_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (tag) {
    query = query.contains("tags", [tag]);
  }

  const { data, error, count } = await query.range(offset, offset + limit - 1);

  if (error) {
    return c.json({ error: "Failed to fetch designs", code: "DB_ERROR" }, 500);
  }

  const designs = await Promise.all(
    (data ?? []).map(async (row) => ({
      id: row.id as string,
      name: (row.name as string | null) ?? null,
      tags: (row.tags as string[]) ?? [],
      status: row.status as string,
      resultStorageKey: (row.result_storage_key as string | null) ?? null,
      resultUrl: await buildResultUrl(row.result_storage_key as string | null),
      createdAt: row.created_at as string,
    }))
  );

  return c.json({ designs, total: count ?? 0, page, limit });
});

/**
 * PATCH /v1/library/:id
 * Auth: required
 * Body: { name?, tags? }
 * Returns: { id, name, tags }
 */
library.patch("/:id", async (c) => {
  const userId = c.get("userId");
  const generationId = c.req.param("id");

  const rawBody = await c.req.json().catch(() => null);
  const parseResult = PatchBodySchema.safeParse(rawBody);
  if (!parseResult.success) {
    return c.json(
      { error: "Invalid request body", code: "VALIDATION_ERROR" },
      400
    );
  }

  const db = createServiceRoleClient();

  // Ownership check: generation must belong to this user
  const { data: existing, error: fetchError } = await db
    .from("generations")
    .select("id")
    .eq("id", generationId)
    .eq("user_id", userId)
    .single();

  if (fetchError || !existing) {
    return c.json({ error: "Design not found or access denied", code: "FORBIDDEN" }, 403);
  }

  const updates: { name?: string; tags?: string[] } = {};
  if (parseResult.data.name !== undefined) updates.name = parseResult.data.name;
  if (parseResult.data.tags !== undefined) updates.tags = parseResult.data.tags;

  const { data: updated, error: updateError } = await db
    .from("generations")
    .update(updates)
    .eq("id", generationId)
    .eq("user_id", userId)
    .select("id, name, tags")
    .single();

  if (updateError || !updated) {
    return c.json({ error: "Failed to update design", code: "DB_ERROR" }, 500);
  }

  return c.json({
    id: updated.id,
    name: updated.name,
    tags: updated.tags,
  });
});

/**
 * DELETE /v1/library/:id
 * Auth: required
 * Soft-deletes the design by setting deleted_at = NOW()
 * Returns 204 on success, 403 if not found or access denied
 */
library.delete("/:id", async (c) => {
  const userId = c.get("userId");
  const generationId = c.req.param("id");

  const db = createServiceRoleClient();

  // Ownership check
  const { data: existing, error: fetchError } = await db
    .from("generations")
    .select("id")
    .eq("id", generationId)
    .eq("user_id", userId)
    .single();

  if (fetchError || !existing) {
    return c.json({ error: "Design not found or access denied", code: "FORBIDDEN" }, 403);
  }

  const { error: updateError } = await db
    .from("generations")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", generationId)
    .eq("user_id", userId)
    .single();

  if (updateError) {
    return c.json({ error: "Failed to delete design", code: "DB_ERROR" }, 500);
  }

  return new Response(null, { status: 204 });
});

export default library;
