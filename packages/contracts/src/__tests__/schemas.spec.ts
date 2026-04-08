import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { OpenAPIHono } from "@hono/zod-openapi";
import {
  UserSchema,
  PhotoSchema,
  GenerationRequestSchema,
  GenerationResultSchema,
  SubscriptionSchema,
  EntitlementSchema,
} from "../index.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// ─── OpenAPI helpers ──────────────────────────────────────────────────────────

function buildOpenApiApp(): OpenAPIHono {
  const app = new OpenAPIHono();
  app.openAPIRegistry.register("User", UserSchema);
  app.openAPIRegistry.register("Photo", PhotoSchema);
  app.openAPIRegistry.register("GenerationRequest", GenerationRequestSchema);
  app.openAPIRegistry.register("GenerationResult", GenerationResultSchema);
  app.openAPIRegistry.register("Subscription", SubscriptionSchema);
  app.openAPIRegistry.register("Entitlement", EntitlementSchema);
  app.doc("/openapi.json", {
    openapi: "3.1.0",
    info: { title: "InkStudio API", version: "0.1.0", description: "The Tattoo Certainty Engine API" },
    servers: [
      { url: "https://api.inkstudio.ai", description: "Production" },
      { url: "http://localhost:8787", description: "Local development" },
    ],
  });
  return app;
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";
const VALID_UUID_2 = "987fbc97-4bed-5078-af07-9141ba07c9f3";
const VALID_DATETIME = "2024-01-15T10:30:00.000Z";

const validUser = {
  id: VALID_UUID,
  email: "artist@inkstudio.ai",
  createdAt: VALID_DATETIME,
  deletedAt: null,
};

const validPhoto = {
  id: VALID_UUID,
  userId: VALID_UUID_2,
  storageKey: "photos/user-123/photo-456.jpg",
  uploadedAt: VALID_DATETIME,
  consentGivenAt: VALID_DATETIME,
};

const validGenerationRequest = {
  photoId: VALID_UUID,
  prompt: "A wolf howling at the moon with geometric patterns surrounding it",
  style: "geometric" as const,
  elements: ["wolf", "moon", "geometric"],
};

const validGenerationResult = {
  id: VALID_UUID,
  status: "complete" as const,
  resultUrl: "https://r2.example.com/generations/result-123.jpg",
  seed: 42,
  modelVersion: "flux-dev-lora-v1.0",
};

const validSubscription = {
  id: VALID_UUID,
  userId: VALID_UUID_2,
  stripeCustomerId: "cus_abc123",
  stripeSubscriptionId: "sub_xyz789",
  tier: "pro" as const,
  status: "active" as const,
  currentPeriodEnd: VALID_DATETIME,
};

const validEntitlement = {
  id: VALID_UUID,
  userId: VALID_UUID_2,
  tier: "free" as const,
  generationsUsed: 2,
  generationsLimit: 3,
  resetAt: VALID_DATETIME,
};

// ─── UserSchema ───────────────────────────────────────────────────────────────

describe("UserSchema", () => {
  it("parses a valid user fixture", () => {
    const result = UserSchema.safeParse(validUser);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("artist@inkstudio.ai");
      expect(result.data.deletedAt).toBeNull();
    }
  });

  it("parses a user with a non-null deletedAt", () => {
    const result = UserSchema.safeParse({
      ...validUser,
      deletedAt: VALID_DATETIME,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a user with an invalid email", () => {
    const result = UserSchema.safeParse({ ...validUser, email: "not-an-email" });
    expect(result.success).toBe(false);
  });

  it("rejects a user with an invalid UUID id", () => {
    const result = UserSchema.safeParse({ ...validUser, id: "not-a-uuid" });
    expect(result.success).toBe(false);
  });

  it("rejects a user with a missing createdAt field", () => {
    const { createdAt: _omit, ...withoutCreatedAt } = validUser;
    const result = UserSchema.safeParse(withoutCreatedAt);
    expect(result.success).toBe(false);
  });

  it("rejects a user with an invalid datetime string", () => {
    const result = UserSchema.safeParse({
      ...validUser,
      createdAt: "not-a-date",
    });
    expect(result.success).toBe(false);
  });
});

// ─── PhotoSchema ─────────────────────────────────────────────────────────────

describe("PhotoSchema", () => {
  it("parses a valid photo fixture", () => {
    const result = PhotoSchema.safeParse(validPhoto);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.storageKey).toBe("photos/user-123/photo-456.jpg");
    }
  });

  it("rejects a photo with an empty storageKey", () => {
    const result = PhotoSchema.safeParse({ ...validPhoto, storageKey: "" });
    expect(result.success).toBe(false);
  });

  it("rejects a photo with an invalid userId", () => {
    const result = PhotoSchema.safeParse({ ...validPhoto, userId: "bad-uuid" });
    expect(result.success).toBe(false);
  });

  it("rejects a photo with a missing consentGivenAt", () => {
    const { consentGivenAt: _omit, ...withoutConsent } = validPhoto;
    const result = PhotoSchema.safeParse(withoutConsent);
    expect(result.success).toBe(false);
  });
});

// ─── GenerationRequestSchema ──────────────────────────────────────────────────

describe("GenerationRequestSchema", () => {
  it("parses a valid generation request fixture", () => {
    const result = GenerationRequestSchema.safeParse(validGenerationRequest);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.style).toBe("geometric");
      expect(result.data.elements).toEqual(["wolf", "moon", "geometric"]);
    }
  });

  it("rejects a prompt shorter than 10 characters", () => {
    const result = GenerationRequestSchema.safeParse({
      ...validGenerationRequest,
      prompt: "Short",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a prompt longer than 500 characters", () => {
    const result = GenerationRequestSchema.safeParse({
      ...validGenerationRequest,
      prompt: "A".repeat(501),
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid style value", () => {
    const result = GenerationRequestSchema.safeParse({
      ...validGenerationRequest,
      style: "unknownStyle",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid tattoo styles", () => {
    const styles = [
      "traditional",
      "neo-traditional",
      "realism",
      "watercolor",
      "blackwork",
      "geometric",
      "japanese",
      "tribal",
      "new-school",
      "fine-line",
    ] as const;
    for (const style of styles) {
      const result = GenerationRequestSchema.safeParse({
        ...validGenerationRequest,
        style,
      });
      expect(result.success).toBe(true);
    }
  });

  it("rejects a generation request with an invalid photoId", () => {
    const result = GenerationRequestSchema.safeParse({
      ...validGenerationRequest,
      photoId: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });
});

// ─── GenerationResultSchema ───────────────────────────────────────────────────

describe("GenerationResultSchema", () => {
  it("parses a valid generation result fixture", () => {
    const result = GenerationResultSchema.safeParse(validGenerationResult);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe("complete");
      expect(result.data.seed).toBe(42);
    }
  });

  it("parses a result with null resultUrl, seed, and modelVersion", () => {
    const result = GenerationResultSchema.safeParse({
      ...validGenerationResult,
      status: "queued",
      resultUrl: null,
      seed: null,
      modelVersion: null,
    });
    expect(result.success).toBe(true);
  });

  it("rejects a result with an invalid status", () => {
    const result = GenerationResultSchema.safeParse({
      ...validGenerationResult,
      status: "unknown",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a result with a non-URL resultUrl", () => {
    const result = GenerationResultSchema.safeParse({
      ...validGenerationResult,
      resultUrl: "not-a-url",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid generation statuses", () => {
    const statuses = [
      "queued",
      "processing",
      "complete",
      "failed",
      "blocked",
    ] as const;
    for (const status of statuses) {
      const result = GenerationResultSchema.safeParse({
        ...validGenerationResult,
        status,
      });
      expect(result.success).toBe(true);
    }
  });
});

// ─── SubscriptionSchema ───────────────────────────────────────────────────────

describe("SubscriptionSchema", () => {
  it("parses a valid subscription fixture", () => {
    const result = SubscriptionSchema.safeParse(validSubscription);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tier).toBe("pro");
      expect(result.data.status).toBe("active");
    }
  });

  it("rejects a subscription with an invalid tier", () => {
    const result = SubscriptionSchema.safeParse({
      ...validSubscription,
      tier: "enterprise",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a subscription with an invalid status", () => {
    const result = SubscriptionSchema.safeParse({
      ...validSubscription,
      status: "suspended",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a subscription with empty stripeCustomerId", () => {
    const result = SubscriptionSchema.safeParse({
      ...validSubscription,
      stripeCustomerId: "",
    });
    expect(result.success).toBe(false);
  });

  it("accepts all valid subscription tiers", () => {
    const tiers = ["free", "pro", "studio"] as const;
    for (const tier of tiers) {
      const result = SubscriptionSchema.safeParse({ ...validSubscription, tier });
      expect(result.success).toBe(true);
    }
  });
});

// ─── EntitlementSchema ────────────────────────────────────────────────────────

describe("EntitlementSchema", () => {
  it("parses a valid entitlement fixture", () => {
    const result = EntitlementSchema.safeParse(validEntitlement);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.generationsUsed).toBe(2);
      expect(result.data.generationsLimit).toBe(3);
    }
  });

  it("rejects an entitlement with negative generationsUsed", () => {
    const result = EntitlementSchema.safeParse({
      ...validEntitlement,
      generationsUsed: -1,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an entitlement with zero generationsLimit", () => {
    const result = EntitlementSchema.safeParse({
      ...validEntitlement,
      generationsLimit: 0,
    });
    expect(result.success).toBe(false);
  });

  it("rejects an entitlement with an invalid tier", () => {
    const result = EntitlementSchema.safeParse({
      ...validEntitlement,
      tier: "premium",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an entitlement with a non-integer generationsUsed", () => {
    const result = EntitlementSchema.safeParse({
      ...validEntitlement,
      generationsUsed: 2.5,
    });
    expect(result.success).toBe(false);
  });
});

// ─── OpenAPI Snapshot ─────────────────────────────────────────────────────────

describe("OpenAPI snapshot", () => {
  it("generated OpenAPI spec matches committed golden file", async () => {
    const app = buildOpenApiApp();
    const response = await app.request("/openapi.json");
    const generated = (await response.json()) as unknown;

    const goldenPath = resolve(__dirname, "openapi.snapshot.json");
    const golden = JSON.parse(readFileSync(goldenPath, "utf-8")) as unknown;

    expect(generated).toEqual(golden);
  });

  it("generated OpenAPI spec has all expected schema component names", async () => {
    const app = buildOpenApiApp();
    const response = await app.request("/openapi.json");
    const spec = (await response.json()) as {
      components?: { schemas?: Record<string, unknown> };
    };

    const schemaNames = Object.keys(spec.components?.schemas ?? {});
    expect(schemaNames).toContain("User");
    expect(schemaNames).toContain("Photo");
    expect(schemaNames).toContain("GenerationRequest");
    expect(schemaNames).toContain("GenerationResult");
    expect(schemaNames).toContain("Subscription");
    expect(schemaNames).toContain("Entitlement");
  });

  it("generated OpenAPI spec is valid OpenAPI 3.1.0", async () => {
    const app = buildOpenApiApp();
    const response = await app.request("/openapi.json");
    const spec = (await response.json()) as { openapi?: string; info?: { title?: string; version?: string } };

    expect(spec.openapi).toBe("3.1.0");
    expect(spec.info?.title).toBe("InkStudio API");
    expect(spec.info?.version).toBe("0.1.0");
  });
});
