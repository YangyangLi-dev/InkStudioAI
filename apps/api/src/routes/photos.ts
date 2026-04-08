import { Hono } from "hono";
import { z } from "zod";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createServiceRoleClient } from "@inkstudio/db";
import type { AppEnv } from "../types.js";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png", "image/heic"] as const;
type AcceptedMimeType = (typeof ACCEPTED_MIME_TYPES)[number];

const MIME_TO_EXT: Record<AcceptedMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
};

// ── Zod schemas ───────────────────────────────────────────────────────────────

const UploadUrlBodySchema = z.object({
  // Accept any string so we can return a domain-specific UNSUPPORTED_TYPE code
  contentType: z.string().min(1),
  fileSizeBytes: z.number().int().positive(),
});

const ConfirmBodySchema = z.object({
  key: z.string().min(1),
  consent: z.boolean(),
});

// ── Helpers ───────────────────────────────────────────────────────────────────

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
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

function generateKey(userId: string, mimeType: AcceptedMimeType): string {
  const ext = MIME_TO_EXT[mimeType];
  const uuid = crypto.randomUUID();
  return `photos/${userId}/${uuid}.${ext}`;
}

// ── Routes ────────────────────────────────────────────────────────────────────

const photos = new Hono<AppEnv>();

// Stub GET / to maintain backward compatibility with existing tests
photos.get("/", (c) => {
  return c.json({ error: "Not Implemented", code: "NOT_IMPLEMENTED" }, 501);
});

/**
 * POST /v1/photos/upload-url
 *
 * Returns a presigned R2 PUT URL and the storage key.
 * Auth: required
 */
photos.post("/upload-url", async (c) => {
  const userId = c.get("userId");

  const rawBody = await c.req.json().catch(() => null);
  const parseResult = UploadUrlBodySchema.safeParse(rawBody);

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

  const { contentType: rawContentType, fileSizeBytes } = parseResult.data;

  // Validate mime type explicitly (returns domain-specific code)
  if (!(ACCEPTED_MIME_TYPES as ReadonlyArray<string>).includes(rawContentType)) {
    return c.json(
      {
        error: `Unsupported file type: ${rawContentType}`,
        code: "UNSUPPORTED_TYPE",
      },
      400
    );
  }

  const contentType = rawContentType as AcceptedMimeType;

  // Validate file size
  if (fileSizeBytes > MAX_FILE_SIZE) {
    return c.json(
      { error: "File size exceeds 10MB limit", code: "FILE_TOO_LARGE" },
      400
    );
  }

  const key = generateKey(userId, contentType);
  const bucketName = getEnvVar("R2_BUCKET_NAME") ?? "inkstudio";

  const s3 = createR2Client();
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: contentType,
    ContentLength: fileSizeBytes,
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });

  return c.json({ uploadUrl, key }, 200);
});

/**
 * POST /v1/photos/confirm
 *
 * Confirms a completed upload, creates a photos DB row + consent_log entry.
 * Auth: required
 * PIPEDA: consent must be true
 */
photos.post("/confirm", async (c) => {
  const userId = c.get("userId");

  const rawBody = await c.req.json().catch(() => null);
  const parseResult = ConfirmBodySchema.safeParse(rawBody);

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

  const { key, consent } = parseResult.data;

  // PIPEDA: consent is mandatory
  if (!consent) {
    return c.json({ error: "Consent required", code: "CONSENT_REQUIRED" }, 400);
  }

  // Validate the key belongs to this user
  const expectedPrefix = `photos/${userId}/`;
  if (!key.startsWith(expectedPrefix)) {
    return c.json(
      { error: "Invalid storage key for this user", code: "INVALID_KEY" },
      400
    );
  }

  const now = new Date().toISOString();
  const db = createServiceRoleClient();

  // Insert into photos table
  const { data: photoData, error: photoError } = await db
    .from("photos")
    .insert({
      user_id: userId,
      storage_key: key,
      consent_given_at: now,
      uploaded_at: now,
    })
    .select("id")
    .single();

  if (photoError || !photoData) {
    return c.json({ error: "Failed to create photo record", code: "DB_ERROR" }, 500);
  }

  // Insert into consent_log table
  await db.from("consent_log").insert({
    user_id: userId,
    consent_type: "photo_upload",
    consented_at: now,
  });

  return c.json({ photoId: photoData.id }, 201);
});

export default photos;
