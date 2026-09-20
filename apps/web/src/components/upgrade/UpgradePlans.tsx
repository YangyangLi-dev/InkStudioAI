"use client";

import { useState } from "react";
import type { ApiClient } from "../../lib/apiClient";
import { createBrowserApiClient } from "../../lib/apiClient";
import { supabase } from "../../lib/supabase";

interface UpgradePlansProps {
  api?: ApiClient;
  redirectTo?: (url: string) => void;
}

export function UpgradePlans({ api, redirectTo }: UpgradePlansProps) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"pro" | "studio" | null>(null);

  async function startCheckout(tier: "pro" | "studio") {
    setError(null);
    setPending(tier);
    try {
      const client =
        api ??
        createBrowserApiClient(async () => {
          const { data } = await supabase.auth.getSession();
          return data.session?.access_token ?? null;
        });
      const { checkoutUrl } = await client.billing.checkout(tier);
      const go = redirectTo ?? ((url: string) => {
        window.location.assign(url);
      });
      go(checkoutUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
      setPending(null);
    }
  }

  return (
    <main style={{ maxWidth: "720px", margin: "0 auto", padding: "2rem" }}>
      <h1>Upgrade your plan</h1>
      <p>Stripe subscriptions. One current offer — no one-time packs.</p>

      <section>
        <h2>Pro — $19 / month</h2>
        <p>100 generations, no watermark, SVG stencil.</p>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void startCheckout("pro")}
        >
          Upgrade to Pro
        </button>
      </section>

      <section>
        <h2>Studio — $79 / month</h2>
        <p>500 generations, bulk export. Studio dashboard comes in a later phase.</p>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void startCheckout("studio")}
        >
          Upgrade to Studio
        </button>
      </section>

      {error && <p role="alert">{error}</p>}
    </main>
  );
}
