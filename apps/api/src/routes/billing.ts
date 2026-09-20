/**
 * billing.ts — Billing API routes.
 *
 * POST /v1/billing/checkout — Create a Stripe Checkout Session (auth required)
 * POST /v1/billing/webhook  — Handle Stripe webhook events (public, sig verified)
 */

import { Hono } from "hono";
import type { Context } from "hono";
import { z } from "zod";
import Stripe from "stripe";
import { createServiceRoleClient } from "@inkstudio/db";
import { handleStripeEvent, createCheckoutSession } from "@inkstudio/billing";
import type { AppEnv } from "../types.js";

// ── Schemas ────────────────────────────────────────────────────────────────

const CheckoutBodySchema = z.object({
  tier: z.enum(["pro", "studio"]),
});

// ── Helpers ────────────────────────────────────────────────────────────────

function getStripeWebhookSecret(): string {
  const secret = process.env["STRIPE_WEBHOOK_SECRET"];
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET environment variable is required");
  }
  return secret;
}

function getBaseUrl(c: Context): string {
  const publicWeb = process.env["PUBLIC_WEB_URL"];
  if (publicWeb) {
    return publicWeb.replace(/\/$/, "");
  }
  const url = new URL(c.req.url);
  return `${url.protocol}//${url.host}`;
}

// ── Handler functions (exported for testing) ──────────────────────────────

/**
 * POST /v1/billing/checkout
 * Auth: required
 * Body: { tier: 'pro' | 'studio' }
 * Creates a Stripe Checkout Session.
 * Returns: { checkoutUrl: string }
 */
export async function checkoutHandler(c: Context<AppEnv>) {
  const userId = c.get("userId");

  const rawBody = await c.req.json().catch(() => null);
  const parseResult = CheckoutBodySchema.safeParse(rawBody);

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

  const { tier } = parseResult.data;
  const baseUrl = getBaseUrl(c);

  const { checkoutUrl } = await createCheckoutSession({
    userId,
    tier,
    successUrl: `${baseUrl}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${baseUrl}/billing/cancel`,
  });

  return c.json({ checkoutUrl });
}

/**
 * POST /v1/billing/webhook
 * No auth — Stripe signature verification instead.
 * Verifies Stripe-Signature header using stripe.webhooks.constructEvent().
 * Invalid signature → 400.
 * Delegates to handleStripeEvent().
 * Returns 200 on success.
 */
export async function webhookHandler(c: Context<AppEnv>) {
  const signature = c.req.header("stripe-signature");

  if (!signature) {
    return c.json({ error: "Missing stripe-signature header", code: "MISSING_SIGNATURE" }, 400);
  }

  const rawBody = await c.req.text();
  let webhookSecret: string;

  try {
    webhookSecret = getStripeWebhookSecret();
  } catch {
    return c.json({ error: "Webhook secret not configured", code: "CONFIG_ERROR" }, 500);
  }

  // Construct Stripe client for signature verification
  const stripeSecretKey = process.env["STRIPE_SECRET_KEY"];
  if (!stripeSecretKey) {
    return c.json({ error: "Stripe not configured", code: "CONFIG_ERROR" }, 500);
  }

  const stripe = new Stripe(stripeSecretKey, {
    apiVersion: "2025-02-24.acacia",
    typescript: true,
  });

  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return c.json({ error: "Invalid webhook signature", code: "INVALID_SIGNATURE" }, 400);
  }

  const db = createServiceRoleClient();

  await handleStripeEvent(event, { db });

  return c.json({ received: true });
}

// ── Route registration ─────────────────────────────────────────────────────

const billing = new Hono<AppEnv>();

billing.post("/checkout", checkoutHandler);
billing.post("/webhook", webhookHandler);

export default billing;
