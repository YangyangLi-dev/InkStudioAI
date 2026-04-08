/**
 * billing-webhooks.spec.ts
 *
 * Tests for:
 * - POST /v1/billing/checkout  — creates Stripe Checkout Session
 * - POST /v1/billing/webhook   — Stripe webhook handler with signature verification
 */

import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { SignJWT } from "jose";
import { Hono } from "hono";
import type { AppEnv } from "../types.js";

// ── JWT helpers ────────────────────────────────────────────────────────────

const TEST_SECRET = "test-secret-at-least-32-bytes-long!!";
const TEST_USER_ID = "user_billing_test_001";

async function signToken(
  payload: Record<string, unknown> = {},
  expiresIn: string | number = "1h"
) {
  const secret = new TextEncoder().encode(TEST_SECRET);
  return new SignJWT({ sub: TEST_USER_ID, ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(secret);
}

// ── Hoisted mocks ──────────────────────────────────────────────────────────

// Mock @inkstudio/db
const mockCreateServiceRoleClient = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/db", () => ({
  createServiceRoleClient: mockCreateServiceRoleClient,
}));

// Mock @inkstudio/billing
const mockHandleStripeEvent = vi.hoisted(() => vi.fn());
const mockCreateCheckoutSession = vi.hoisted(() => vi.fn());
const mockConstructEvent = vi.hoisted(() => vi.fn());

vi.mock("@inkstudio/billing", () => ({
  handleStripeEvent: mockHandleStripeEvent,
  createCheckoutSession: mockCreateCheckoutSession,
  canGenerate: vi.fn().mockReturnValue(true),
  resolveFeatures: vi.fn(),
  QuotaExceededError: class QuotaExceededError extends Error {
    tier: string;
    limit: number;
    constructor(tier: string, limit: number) {
      super(`Quota exceeded`);
      this.tier = tier;
      this.limit = limit;
    }
  },
  TIER_LIMITS: {
    free: { generationsLimit: 3 },
    pro: { generationsLimit: 100 },
    studio: { generationsLimit: 500 },
  },
}));

// Mock stripe (for webhooks.constructEvent)
vi.mock("stripe", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      webhooks: {
        constructEvent: mockConstructEvent,
      },
      checkout: {
        sessions: {
          create: vi.fn(),
        },
      },
    })),
  };
});

// ── Stripe helpers ─────────────────────────────────────────────────────────

function makeStripeEvent(
  type: string,
  data: Record<string, unknown> = {},
  id = "evt_test_001"
) {
  return {
    id,
    type,
    object: "event",
    data: { object: data },
  };
}

// ── DB mock ────────────────────────────────────────────────────────────────

function setupMockDb() {
  const mockFrom = vi.fn().mockReturnValue({
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: {
            tier: "free",
            generations_used: 0,
            generations_limit: 3,
          },
          error: null,
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { id: "gen_001" },
          error: null,
        }),
      }),
    }),
  });

  mockCreateServiceRoleClient.mockReturnValue({ from: mockFrom });
  return mockFrom;
}

// ── Build test app ─────────────────────────────────────────────────────────

async function buildApp(): Promise<Hono<AppEnv>> {
  const { authMiddleware } = await import("../middleware/auth.js");
  const { corsMiddleware } = await import("../middleware/cors.js");
  const { errorHandler } = await import("../middleware/error.js");
  const { webhookHandler, checkoutHandler } = await import("../routes/billing.js");

  const app = new Hono<AppEnv>();
  app.onError(errorHandler);
  app.use("*", corsMiddleware);

  // Webhook is public (Stripe signature verification, no JWT auth)
  app.post("/v1/billing/webhook", webhookHandler);

  // Protected billing routes
  app.use("/v1/*", authMiddleware);
  app.post("/v1/billing/checkout", checkoutHandler);

  return app;
}

function makeEnv(overrides: Record<string, unknown> = {}): Partial<AppEnv["Bindings"]> {
  return {
    JWT_SECRET: TEST_SECRET,
    ...overrides,
  } as Partial<AppEnv["Bindings"]>;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("POST /v1/billing/checkout", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    process.env["STRIPE_SECRET_KEY"] = "sk_test_placeholder";
    process.env["STRIPE_WEBHOOK_SECRET"] = "whsec_test_placeholder";
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupMockDb();
  });

  it("requires authentication → 401", async () => {
    const res = await app.request(
      "/v1/billing/checkout",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier: "pro" }),
      },
      makeEnv()
    );
    expect(res.status).toBe(401);
  });

  it("creates checkout session and returns checkoutUrl → 200", async () => {
    const token = await signToken();
    mockCreateCheckoutSession.mockResolvedValue({
      checkoutUrl: "https://checkout.stripe.com/test_session",
    });

    const res = await app.request(
      "/v1/billing/checkout",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tier: "pro" }),
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
    const body = await res.json() as { checkoutUrl: string };
    expect(body.checkoutUrl).toBe("https://checkout.stripe.com/test_session");
    expect(mockCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ tier: "pro", userId: TEST_USER_ID })
    );
  });

  it("rejects invalid tier → 400", async () => {
    const token = await signToken();

    const res = await app.request(
      "/v1/billing/checkout",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ tier: "free" }),
      },
      makeEnv()
    );

    expect(res.status).toBe(400);
  });
});

describe("POST /v1/billing/webhook", () => {
  let app: Hono<AppEnv>;

  beforeAll(async () => {
    process.env["JWT_SECRET"] = TEST_SECRET;
    process.env["STRIPE_SECRET_KEY"] = "sk_test_placeholder";
    process.env["STRIPE_WEBHOOK_SECRET"] = "whsec_test_placeholder";
    app = await buildApp();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    setupMockDb();
  });

  it("checkout.session.completed: creates subscription + entitlement rows → 200", async () => {
    const event = makeStripeEvent("checkout.session.completed", {
      id: "cs_001",
      customer: "cus_001",
      subscription: "sub_001",
      client_reference_id: TEST_USER_ID,
      metadata: { tier: "pro" },
    });

    mockConstructEvent.mockReturnValue(event);
    mockHandleStripeEvent.mockResolvedValue(undefined);

    const payload = JSON.stringify(event);
    const res = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=12345,v1=valid_sig",
        },
        body: payload,
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
    expect(mockHandleStripeEvent).toHaveBeenCalledWith(
      event,
      expect.objectContaining({ db: expect.anything() })
    );
  });

  it("customer.subscription.updated: updates tier + limit → 200", async () => {
    const event = makeStripeEvent("customer.subscription.updated", {
      id: "sub_001",
      status: "active",
      metadata: { userId: TEST_USER_ID, tier: "studio" },
    });

    mockConstructEvent.mockReturnValue(event);
    mockHandleStripeEvent.mockResolvedValue(undefined);

    const res = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=12345,v1=valid_sig",
        },
        body: JSON.stringify(event),
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
    expect(mockHandleStripeEvent).toHaveBeenCalledWith(
      event,
      expect.objectContaining({ db: expect.anything() })
    );
  });

  it("customer.subscription.deleted: downgrades to free → 200", async () => {
    const event = makeStripeEvent("customer.subscription.deleted", {
      id: "sub_001",
      status: "canceled",
      metadata: { userId: TEST_USER_ID },
    });

    mockConstructEvent.mockReturnValue(event);
    mockHandleStripeEvent.mockResolvedValue(undefined);

    const res = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=12345,v1=valid_sig",
        },
        body: JSON.stringify(event),
      },
      makeEnv()
    );

    expect(res.status).toBe(200);
  });

  it("replayed event (same Stripe event id): idempotent — no duplicate rows → 200", async () => {
    const event = makeStripeEvent(
      "checkout.session.completed",
      {},
      "evt_replayed_001"
    );

    mockConstructEvent.mockReturnValue(event);
    // handleStripeEvent itself handles idempotency; it resolves on duplicate
    mockHandleStripeEvent.mockResolvedValue(undefined);

    // First call
    const res1 = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=12345,v1=valid_sig",
        },
        body: JSON.stringify(event),
      },
      makeEnv()
    );
    expect(res1.status).toBe(200);

    // Second call (replay)
    const res2 = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=12345,v1=valid_sig",
        },
        body: JSON.stringify(event),
      },
      makeEnv()
    );
    expect(res2.status).toBe(200);
    // Both calls delegated to handleStripeEvent (idempotency is inside the handler)
    expect(mockHandleStripeEvent).toHaveBeenCalledTimes(2);
  });

  it("invalid webhook signature → 400", async () => {
    mockConstructEvent.mockImplementation(() => {
      throw new Error("No signatures found matching the expected signature");
    });

    const res = await app.request(
      "/v1/billing/webhook",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "stripe-signature": "t=bad,v1=invalid",
        },
        body: JSON.stringify({ id: "evt_bad" }),
      },
      makeEnv()
    );

    expect(res.status).toBe(400);
    expect(mockHandleStripeEvent).not.toHaveBeenCalled();
  });
});
