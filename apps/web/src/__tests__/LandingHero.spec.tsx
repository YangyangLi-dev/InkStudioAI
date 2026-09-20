import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { LandingHero } from "../components/landing/LandingHero";

describe("LandingHero", () => {
  it("states the Phase 1 promise and current prices", () => {
    render(<LandingHero />);
    expect(
      screen.getByRole("heading", { name: /the tattoo certainty engine/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/\$19/)).toBeInTheDocument();
    expect(screen.getByText(/\$79/)).toBeInTheDocument();
    expect(screen.getByText(/not AR/i)).toBeInTheDocument();
  });
});
