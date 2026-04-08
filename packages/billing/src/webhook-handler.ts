import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import type { Database } from "@inkstudio/db";
import { TIER_LIMITS, type Tier } from "./tiers.js";

export interface WebhookDeps {
  db: SupabaseClient<Database>;
}

const DUPLICATE_KEY_CODE = "23505";

/**
 * Inserts the Stripe event id into stripe_events for idempotency.
 * Returns true if the event was already processed (duplicate), false otherwise.
 */
async function recordStripeEvent(
  db: SupabaseClient<Database>,
  eventId: string
): Promise<boolean> {
  const { error } = await db
    .from("stripe_events")
    .insert({ id: eventId });

  if (error && (error as { code?: string }).code === DUPLICATE_KEY_CODE) {
    // Already processed — idempotent no-op
    return true;
  }

  return false;
}

function getTierFromSubscription(subscription: Stripe.Subscription): Tier {
  // Check subscription-level metadata first
  const metaTier = subscription.metadata?.["tier"];
  if (metaTier && metaTier in TIER_LIMITS) {
    return metaTier as Tier;
  }

  // Fall back to price metadata
  const firstItem = subscription.items?.data?.[0];
  const priceTier = firstItem?.price?.metadata?.["tier"];
  if (priceTier && priceTier in TIER_LIMITS) {
    return priceTier as Tier;
  }

  return "free";
}

async function handleCheckoutSessionCompleted(
  session: Stripe.Checkout.Session,
  db: SupabaseClient<Database>
): Promise<void> {
  const userId = session.client_reference_id;
  const stripeCustomerId = session.customer as string;
  const stripeSubscriptionId = session.subscription as string;
  const tier = (session.metadata?.["tier"] as Tier | undefined) ?? "free";

  if (!userId) {
    throw new Error("checkout.session.completed: missing client_reference_id");
  }

  const limit = TIER_LIMITS[tier].generationsLimit;
  const resetAt = new Date();
  resetAt.setMonth(resetAt.getMonth() + 1);

  const { error: subError } = await db.from("subscriptions").upsert({
    user_id: userId,
    stripe_customer_id: stripeCustomerId,
    stripe_subscription_id: stripeSubscriptionId,
    tier,
    status: "active",
    current_period_end: resetAt.toISOString(),
  });

  if (subError) {
    throw new Error(`Failed to upsert subscription: ${subError.message}`);
  }

  const { error: entError } = await db.from("entitlements").upsert({
    user_id: userId,
    tier,
    generations_used: 0,
    generations_limit: limit,
    reset_at: resetAt.toISOString(),
  });

  if (entError) {
    throw new Error(`Failed to upsert entitlement: ${entError.message}`);
  }
}

async function handleSubscriptionUpdated(
  subscription: Stripe.Subscription,
  db: SupabaseClient<Database>
): Promise<void> {
  const userId = subscription.metadata?.["userId"];
  if (!userId) {
    // Without userId we can't update; skip gracefully
    return;
  }

  const tier = getTierFromSubscription(subscription);
  const limit = TIER_LIMITS[tier].generationsLimit;
  const currentPeriodEnd = new Date(
    (subscription.current_period_end as number) * 1000
  ).toISOString();

  const { error: subError } = await db
    .from("subscriptions")
    .update({
      tier,
      status: subscription.status,
      current_period_end: currentPeriodEnd,
    })
    .eq("stripe_subscription_id", subscription.id);

  if (subError) {
    throw new Error(`Failed to update subscription: ${subError.message}`);
  }

  const { error: entError } = await db
    .from("entitlements")
    .update({ tier, generations_limit: limit })
    .eq("user_id", userId);

  if (entError) {
    throw new Error(`Failed to update entitlement: ${entError.message}`);
  }
}

async function handleSubscriptionDeleted(
  subscription: Stripe.Subscription,
  db: SupabaseClient<Database>
): Promise<void> {
  const userId = subscription.metadata?.["userId"];
  if (!userId) {
    return;
  }

  const freeTier: Tier = "free";
  const freeLimit = TIER_LIMITS[freeTier].generationsLimit;

  const { error: subError } = await db
    .from("subscriptions")
    .update({ tier: freeTier, status: "canceled" })
    .eq("stripe_subscription_id", subscription.id);

  if (subError) {
    throw new Error(`Failed to downgrade subscription: ${subError.message}`);
  }

  const { error: entError } = await db
    .from("entitlements")
    .update({ tier: freeTier, generations_limit: freeLimit })
    .eq("user_id", userId);

  if (entError) {
    throw new Error(`Failed to reset entitlement: ${entError.message}`);
  }
}

/**
 * handleStripeEvent — processes a verified Stripe webhook event.
 * Uses stripe_events table for idempotency (duplicate events are no-ops).
 */
export async function handleStripeEvent(
  event: Stripe.Event,
  deps: WebhookDeps
): Promise<void> {
  const { db } = deps;

  const isDuplicate = await recordStripeEvent(db, event.id);
  if (isDuplicate) {
    return;
  }

  switch (event.type) {
    case "checkout.session.completed":
      await handleCheckoutSessionCompleted(
        event.data.object as Stripe.Checkout.Session,
        db
      );
      break;

    case "customer.subscription.updated":
      await handleSubscriptionUpdated(
        event.data.object as Stripe.Subscription,
        db
      );
      break;

    case "customer.subscription.deleted":
      await handleSubscriptionDeleted(
        event.data.object as Stripe.Subscription,
        db
      );
      break;

    default:
      // Unknown event type — no-op (we still recorded it above)
      break;
  }
}
