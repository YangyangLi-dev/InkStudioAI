/**
 * me.ts — User account routes (CCPA + PIPEDA compliance).
 *
 * GET    /v1/me         — Return user profile + entitlement summary
 * DELETE /v1/me         — Account deletion (soft-delete user + generations, hard-delete photos, cancel Stripe, purge R2)
 * GET    /v1/me/export  — Data portability export (all user data tables)
 */

import { Hono } from "hono";
import Stripe from "stripe";
import {
  S3Client,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { createServiceRoleClient } from "@inkstudio/db";
import type { AppEnv } from "../types.js";

// ── Helpers ────────────────────────────────────────────────────────────────

function getEnvVar(key: string): string | undefined {
  if (typeof process !== "undefined" && process.env) {
    return process.env[key];
  }
  return undefined;
}

function createR2Client(): S3Client {
  const accountId = getEnvVar("R2_ACCOUNT_ID") ?? "placeholder";
  const accessKeyId = getEnvVar("R2_ACCESS_KEY_ID") ?? "placeholder";
  const secretAccessKey = getEnvVar("R2_SECRET_ACCESS_KEY") ?? "placeholder";

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function createStripeClient(): Stripe {
  const key = getEnvVar("STRIPE_SECRET_KEY") ?? "sk_test_placeholder";
  return new Stripe(key, {
    apiVersion: "2025-02-24.acacia",
    typescript: true,
  });
}

/**
 * Delete all R2 objects under the given prefix (batched up to 1000).
 */
async function deleteR2Prefix(
  s3: S3Client,
  bucket: string,
  prefix: string
): Promise<void> {
  let continuationToken: string | undefined;

  do {
    const listCmd = new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    });
    const listResult = await s3.send(listCmd);

    const keys = (listResult.Contents ?? [])
      .map((obj) => obj.Key)
      .filter((k): k is string => typeof k === "string");

    if (keys.length > 0) {
      const deleteCmd = new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: keys.map((Key) => ({ Key })),
          Quiet: true,
        },
      });
      await s3.send(deleteCmd);
    }

    continuationToken = listResult.IsTruncated
      ? listResult.NextContinuationToken
      : undefined;
  } while (continuationToken);
}

// ── Route definitions ──────────────────────────────────────────────────────

const me = new Hono<AppEnv>();

/**
 * GET /v1/me
 * Auth: required
 * Returns: { id, email, tier, generationsUsed, generationsLimit }
 */
me.get("/", async (c) => {
  const userId = c.get("userId");
  const db = createServiceRoleClient();

  // Fetch user row
  const { data: user, error: userError } = await db
    .from("users")
    .select("id, email, created_at, deleted_at")
    .eq("id", userId)
    .single();

  if (userError || !user) {
    return c.json({ error: "User not found", code: "USER_NOT_FOUND" }, 404);
  }

  // Treat soft-deleted users as not found
  if (user.deleted_at !== null && user.deleted_at !== undefined) {
    return c.json({ error: "User not found", code: "USER_NOT_FOUND" }, 404);
  }

  // Fetch entitlements
  const { data: entitlement } = await db
    .from("entitlements")
    .select("tier, generations_used, generations_limit")
    .eq("user_id", userId)
    .single();

  return c.json({
    id: user.id,
    email: user.email,
    createdAt: user.created_at,
    deletedAt: user.deleted_at ?? null,
    tier: entitlement?.tier ?? "free",
    generationsUsed: entitlement?.generations_used ?? 0,
    generationsLimit: entitlement?.generations_limit ?? 3,
  });
});

/**
 * DELETE /v1/me
 * Auth: required
 * Steps (all in parallel where possible):
 *   1. Soft-delete all user's generations (set deleted_at = NOW())
 *   2. Hard-delete all user's photos
 *   3. Cancel Stripe subscription if exists
 *   4. Delete R2 objects under photos/{userId}/, previews/{userId}/, stencils/{userId}/
 *   5. Soft-delete user row (set deleted_at = NOW())
 * Returns 204
 */
me.delete("/", async (c) => {
  const userId = c.get("userId");
  const db = createServiceRoleClient();
  const now = new Date().toISOString();
  const bucket = getEnvVar("R2_BUCKET_NAME") ?? "inkstudio";

  // ── Step 1 & 2 & 3 in parallel ─────────────────────────────────────────

  // 1. Soft-delete generations
  const softDeleteGenerations = db
    .from("generations")
    .update({ deleted_at: now })
    .eq("user_id", userId);

  // 2a. Fetch photo storage keys before deleting (needed to clean R2 if needed)
  // 2b. Hard-delete photo rows
  const hardDeletePhotos = db
    .from("photos")
    .delete()
    .eq("user_id", userId);

  // 3. Cancel Stripe subscription if exists
  const cancelStripe = (async () => {
    const { data: subs } = await db
      .from("subscriptions")
      .select("stripe_subscription_id, status")
      .eq("user_id", userId);

    const activeSub = (subs ?? []).find(
      (s) => s.status === "active" || s.status === "trialing"
    );

    if (activeSub?.stripe_subscription_id) {
      const stripe = createStripeClient();
      await stripe.subscriptions.cancel(activeSub.stripe_subscription_id);
    }
  })();

  // 4. Delete R2 objects
  const purgeR2 = (async () => {
    const s3 = createR2Client();
    const prefixes = [
      `photos/${userId}/`,
      `previews/${userId}/`,
      `stencils/${userId}/`,
    ];
    await Promise.all(
      prefixes.map((prefix) => deleteR2Prefix(s3, bucket, prefix))
    );
  })();

  // Run all in parallel
  await Promise.all([softDeleteGenerations, hardDeletePhotos, cancelStripe, purgeR2]);

  // ── Step 5: Soft-delete user last ─────────────────────────────────────
  await db.from("users").update({ deleted_at: now }).eq("id", userId);

  return new Response(null, { status: 204 });
});

/**
 * GET /v1/me/export
 * Auth: required
 * Aggregates all user data and returns it as JSON.
 */
me.get("/export", async (c) => {
  const userId = c.get("userId");
  const db = createServiceRoleClient();

  // Fetch all tables in parallel
  const [
    userResult,
    photosResult,
    generationsResult,
    subscriptionsResult,
    entitlementsResult,
    consentLogResult,
    usageEventsResult,
  ] = await Promise.all([
    db.from("users").select("*").eq("id", userId).single(),
    db.from("photos").select("*").eq("user_id", userId),
    db.from("generations").select("*").eq("user_id", userId),
    db.from("subscriptions").select("*").eq("user_id", userId),
    db.from("entitlements").select("*").eq("user_id", userId).single(),
    db.from("consent_log").select("*").eq("user_id", userId),
    db.from("usage_events").select("*").eq("user_id", userId),
  ]);

  return c.json({
    exportedAt: new Date().toISOString(),
    user: userResult.data ?? null,
    photos: photosResult.data ?? [],
    generations: generationsResult.data ?? [],
    subscriptions: subscriptionsResult.data ?? [],
    entitlements: entitlementsResult.data ?? null,
    consentLog: consentLogResult.data ?? [],
    usageEvents: usageEventsResult.data ?? [],
  });
});

export default me;
