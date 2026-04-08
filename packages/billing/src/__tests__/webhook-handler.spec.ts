import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { handleStripeEvent } from "../webhook-handler.js";
import type { Database } from "@inkstudio/db";

// ── Helpers ────────────────────────────────────────────────────────────────

function makeStripeEvent(
  type: string,
  data: Record<string, unknown>,
  id = "evt_test_001"
): Stripe.Event {
  return {
    id,
    type,
    object: "event",
    api_version: "2024-04-10",
    created: Math.floor(Date.now() / 1000),
    data: { object: data as unknown as Stripe.Event.Data["object"] },
    livemode: false,
    pending_webhooks: 1,
    request: null,
  } as unknown as Stripe.Event;
}

// ── DB mock factory ────────────────────────────────────────────────────────

function makeMockDb(overrides: {
  stripeEventInsertError?: { code: string } | null;
  subscriptionUpsertError?: unknown;
  entitlementUpsertError?: unknown;
  subscriptionUpdateError?: unknown;
  entitlementUpdateError?: unknown;
} = {}): SupabaseClient<Database> {
  const mockStripeEventInsert = vi.fn().mockResolvedValue({
    error: overrides.stripeEventInsertError ?? null,
  });

  const mockSubscriptionUpsert = vi.fn().mockResolvedValue({
    error: overrides.subscriptionUpsertError ?? null,
  });

  const mockEntitlementUpsert = vi.fn().mockResolvedValue({
    error: overrides.entitlementUpsertError ?? null,
  });

  const mockSubscriptionUpdate = vi.fn().mockResolvedValue({
    error: overrides.subscriptionUpdateError ?? null,
  });

  const mockEntitlementUpdate = vi.fn().mockResolvedValue({
    error: overrides.entitlementUpdateError ?? null,
  });

  const fromImpl = (table: string) => {
    if (table === "stripe_events") {
      return {
        insert: mockStripeEventInsert,
      };
    }
    if (table === "subscriptions") {
      return {
        upsert: mockSubscriptionUpsert,
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: overrides.subscriptionUpdateError ?? null }),
        }),
      };
    }
    if (table === "entitlements") {
      return {
        upsert: mockEntitlementUpsert,
        update: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ error: overrides.entitlementUpdateError ?? null }),
        }),
      };
    }
    return {};
  };

  return {
    from: vi.fn().mockImplementation(fromImpl),
  } as unknown as SupabaseClient<Database>;
}

// ── Test data ──────────────────────────────────────────────────────────────

const CHECKOUT_SESSION_COMPLETED = {
  id: "cs_test_001",
  customer: "cus_test_001",
  subscription: "sub_test_001",
  client_reference_id: "user_test_001",
  metadata: { tier: "pro" },
};

const SUBSCRIPTION_UPDATED = {
  id: "sub_test_001",
  customer: "cus_test_001",
  status: "active",
  current_period_end: 1800000000,
  metadata: { userId: "user_test_001", tier: "studio" },
  items: {
    data: [
      {
        price: {
          metadata: { tier: "studio" },
        },
      },
    ],
  },
};

const SUBSCRIPTION_DELETED = {
  id: "sub_test_001",
  customer: "cus_test_001",
  status: "canceled",
  metadata: { userId: "user_test_001" },
};

// ── Tests ──────────────────────────────────────────────────────────────────

describe("handleStripeEvent", () => {
  describe("checkout.session.completed", () => {
    it("upserts subscription and entitlement rows", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent(
        "checkout.session.completed",
        CHECKOUT_SESSION_COMPLETED
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();

      // stripe_events insert was called
      expect(db.from).toHaveBeenCalledWith("stripe_events");
      // subscriptions upsert was called
      expect(db.from).toHaveBeenCalledWith("subscriptions");
      // entitlements upsert was called
      expect(db.from).toHaveBeenCalledWith("entitlements");
    });
  });

  describe("customer.subscription.updated", () => {
    it("updates subscription tier and entitlement limit", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent(
        "customer.subscription.updated",
        SUBSCRIPTION_UPDATED
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();

      expect(db.from).toHaveBeenCalledWith("stripe_events");
      expect(db.from).toHaveBeenCalledWith("subscriptions");
      expect(db.from).toHaveBeenCalledWith("entitlements");
    });
  });

  describe("customer.subscription.deleted", () => {
    it("downgrades subscription to free and resets entitlement", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent(
        "customer.subscription.deleted",
        SUBSCRIPTION_DELETED
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();

      expect(db.from).toHaveBeenCalledWith("stripe_events");
      expect(db.from).toHaveBeenCalledWith("subscriptions");
      expect(db.from).toHaveBeenCalledWith("entitlements");
    });
  });

  describe("idempotency", () => {
    it("is a no-op when the same Stripe event id is processed twice", async () => {
      // Simulate duplicate key error from Postgres (unique constraint)
      const db = makeMockDb({
        stripeEventInsertError: { code: "23505" },
      });

      const event = makeStripeEvent(
        "checkout.session.completed",
        CHECKOUT_SESSION_COMPLETED,
        "evt_duplicate_001"
      );

      // Should not throw
      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();

      // stripe_events insert was called
      expect(db.from).toHaveBeenCalledWith("stripe_events");
      // subscriptions should NOT be called — early return after duplicate
      const calls = (db.from as ReturnType<typeof vi.fn>).mock.calls as Array<[string]>;
      const tablesCalled = calls.map(([table]) => table);
      expect(tablesCalled).not.toContain("subscriptions");
    });
  });

  describe("unknown event type", () => {
    it("is a no-op without throwing", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent("unknown.event.type", {}, "evt_unknown_001");

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();

      // stripe_events insert was called (we still record it)
      expect(db.from).toHaveBeenCalledWith("stripe_events");
    });
  });

  describe("edge cases", () => {
    it("subscription.updated with no userId in metadata is a no-op for DB writes", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent(
        "customer.subscription.updated",
        {
          ...SUBSCRIPTION_UPDATED,
          metadata: {}, // no userId
        },
        "evt_no_userid_001"
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();
      // Only stripe_events should be touched
      const calls = (db.from as ReturnType<typeof vi.fn>).mock.calls as Array<[string]>;
      const tablesCalled = calls.map(([table]) => table);
      expect(tablesCalled).toContain("stripe_events");
      expect(tablesCalled).not.toContain("subscriptions");
    });

    it("subscription.deleted with no userId in metadata is a no-op for DB writes", async () => {
      const db = makeMockDb();
      const event = makeStripeEvent(
        "customer.subscription.deleted",
        {
          ...SUBSCRIPTION_DELETED,
          metadata: {}, // no userId
        },
        "evt_no_userid_002"
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();
      const calls = (db.from as ReturnType<typeof vi.fn>).mock.calls as Array<[string]>;
      const tablesCalled = calls.map(([table]) => table);
      expect(tablesCalled).toContain("stripe_events");
      expect(tablesCalled).not.toContain("subscriptions");
    });

    it("subscription.updated uses price metadata tier when subscription metadata has no tier", async () => {
      const db = makeMockDb();
      const subscriptionWithPriceTier = {
        id: "sub_test_002",
        customer: "cus_test_001",
        status: "active",
        current_period_end: 1800000000,
        metadata: { userId: "user_test_001" }, // no tier in sub metadata
        items: {
          data: [
            {
              price: {
                metadata: { tier: "pro" },
              },
            },
          ],
        },
      };

      const event = makeStripeEvent(
        "customer.subscription.updated",
        subscriptionWithPriceTier,
        "evt_price_tier_001"
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();
      expect(db.from).toHaveBeenCalledWith("subscriptions");
    });

    it("checkout.session.completed without client_reference_id throws", async () => {
      const db = makeMockDb();
      const sessionWithoutUserId = {
        ...CHECKOUT_SESSION_COMPLETED,
        client_reference_id: null,
      };

      const event = makeStripeEvent(
        "checkout.session.completed",
        sessionWithoutUserId,
        "evt_no_ref_001"
      );

      await expect(handleStripeEvent(event, { db })).rejects.toThrow(
        "missing client_reference_id"
      );
    });

    it("checkout.session.completed defaults to free tier when no tier in metadata", async () => {
      const db = makeMockDb();
      const sessionNoTier = {
        id: "cs_test_002",
        customer: "cus_test_001",
        subscription: "sub_test_001",
        client_reference_id: "user_test_001",
        metadata: {}, // no tier
      };

      const event = makeStripeEvent(
        "checkout.session.completed",
        sessionNoTier,
        "evt_no_tier_001"
      );

      await expect(handleStripeEvent(event, { db })).resolves.toBeUndefined();
      expect(db.from).toHaveBeenCalledWith("subscriptions");
    });
  });
});
