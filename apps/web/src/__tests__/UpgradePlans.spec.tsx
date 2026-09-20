import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  },
}));

import { UpgradePlans } from "../components/upgrade/UpgradePlans";
import type { ApiClient } from "../lib/apiClient";

describe("UpgradePlans", () => {
  it("shows Pro $19 and Studio $79 with upgrade buttons", () => {
    render(<UpgradePlans />);
    expect(
      screen.getByRole("heading", { name: /upgrade your plan/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/\$19/)).toBeInTheDocument();
    expect(screen.getByText(/\$79/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /upgrade to pro/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /upgrade to studio/i })).toBeInTheDocument();
  });

  it("starts Stripe checkout for Pro", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test",
    });
    const redirectTo = vi.fn();
    const api = {
      billing: { checkout },
    } as unknown as ApiClient;

    render(<UpgradePlans api={api} redirectTo={redirectTo} />);
    await userEvent.click(screen.getByRole("button", { name: /upgrade to pro/i }));

    expect(checkout).toHaveBeenCalledWith("pro");
    expect(redirectTo).toHaveBeenCalledWith(
      "https://checkout.stripe.com/c/pay/cs_test"
    );
  });

  it("surfaces a checkout error", async () => {
    const api = {
      billing: {
        checkout: vi.fn().mockRejectedValue(new Error("Stripe down")),
      },
    } as unknown as ApiClient;

    render(<UpgradePlans api={api} />);
    await userEvent.click(screen.getByRole("button", { name: /upgrade to studio/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/stripe down/i);
  });
});
