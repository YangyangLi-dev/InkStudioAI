import { describe, it, expect } from "vitest";
import { isProtectedPath, PROTECTED_PATHS } from "../lib/protectedPaths";

describe("isProtectedPath", () => {
  it("guards generate, library, upgrade, and settings in addition to dashboard", () => {
    expect(PROTECTED_PATHS).toEqual(
      expect.arrayContaining([
        "/dashboard",
        "/generate",
        "/library",
        "/upgrade",
        "/settings",
      ])
    );
    expect(isProtectedPath("/generate")).toBe(true);
    expect(isProtectedPath("/library")).toBe(true);
    expect(isProtectedPath("/upgrade")).toBe(true);
    expect(isProtectedPath("/settings")).toBe(true);
    expect(isProtectedPath("/dashboard/stats")).toBe(true);
  });

  it("leaves marketing and auth routes public", () => {
    expect(isProtectedPath("/")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/signup")).toBe(false);
    expect(isProtectedPath("/privacy")).toBe(false);
    expect(isProtectedPath("/billing/success")).toBe(false);
  });
});
