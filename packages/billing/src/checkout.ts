import type Stripe from "stripe";
import { getStripeClient } from "./stripe-client.js";
import type { Tier } from "./tiers.js";

export interface CreateCheckoutSessionParams {
  userId: string;
  tier: Extract<Tier, "pro" | "studio">;
  successUrl: string;
  cancelUrl: string;
}

const PRICE_IDS: Record<Extract<Tier, "pro" | "studio">, string> = {
  pro: process.env["STRIPE_PRO_PRICE_ID"] ?? "price_pro_placeholder",
  studio: process.env["STRIPE_STUDIO_PRICE_ID"] ?? "price_studio_placeholder",
};

/**
 * createCheckoutSession — creates a Stripe Checkout Session for the given user and tier.
 * Returns the checkout URL.
 */
export async function createCheckoutSession(
  params: CreateCheckoutSessionParams
): Promise<{ checkoutUrl: string }> {
  const stripe = getStripeClient();
  const { userId, tier, successUrl, cancelUrl } = params;

  const priceId = PRICE_IDS[tier];

  const session: Stripe.Checkout.Session =
    await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: userId,
      metadata: { tier },
      success_url: successUrl,
      cancel_url: cancelUrl,
    });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL");
  }

  return { checkoutUrl: session.url };
}
