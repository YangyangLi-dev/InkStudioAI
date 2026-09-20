import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { AppNav } from "../components/nav/AppNav";

describe("AppNav", () => {
  it("links to generate, library, upgrade, and settings", () => {
    render(<AppNav />);
    expect(screen.getByRole("link", { name: /generate/i })).toHaveAttribute(
      "href",
      "/generate"
    );
    expect(screen.getByRole("link", { name: /library/i })).toHaveAttribute(
      "href",
      "/library"
    );
    expect(screen.getByRole("link", { name: /upgrade/i })).toHaveAttribute(
      "href",
      "/upgrade"
    );
    expect(screen.getByRole("link", { name: /settings/i })).toHaveAttribute(
      "href",
      "/settings"
    );
  });
});
