import Stripe from "stripe";

let _stripe: Stripe | null = null;

/**
 * Returns a singleton Stripe client.
 * Reads STRIPE_SECRET_KEY from environment variables.
 */
export function getStripeClient(): Stripe {
  if (_stripe) {
    return _stripe;
  }

  const secretKey = process.env["STRIPE_SECRET_KEY"];
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY environment variable is required");
  }

  _stripe = new Stripe(secretKey, {
    apiVersion: "2025-02-24.acacia",
    typescript: true,
  });

  return _stripe;
}

/**
 * Reset the singleton (useful for tests).
 */
export function resetStripeClient(): void {
  _stripe = null;
}
