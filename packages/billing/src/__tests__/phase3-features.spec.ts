/**
 * phase3-features.spec.ts — TDD tests for Phase 3 feature flags.
 *
 * Tests the new aging, scarCover, studioMembers, arWeb, arIos flags
 * added to resolveFeatures().
 */
import { describe, it, expect } from "vitest";
import { resolveFeatures } from "../entitlements.js";

describe("resolveFeatures — Phase 3 feature flags", () => {
  // ── arWeb / arIos (Phase 2D) ────────────────────────────────────────────

  it("free: arWeb=false, arIos=false", () => {
    const f = resolveFeatures("free");
    expect(f.arWeb).toBe(false);
    expect(f.arIos).toBe(false);
  });

  it("pro: arWeb=true, arIos=true", () => {
    const f = resolveFeatures("pro");
    expect(f.arWeb).toBe(true);
    expect(f.arIos).toBe(true);
  });

  it("studio: arWeb=true, arIos=true", () => {
    const f = resolveFeatures("studio");
    expect(f.arWeb).toBe(true);
    expect(f.arIos).toBe(true);
  });

  // ── aging (Phase 3A) ────────────────────────────────────────────────────

  it("free: aging=false", () => {
    expect(resolveFeatures("free").aging).toBe(false);
  });

  it("pro: aging=true", () => {
    expect(resolveFeatures("pro").aging).toBe(true);
  });

  it("studio: aging=true", () => {
    expect(resolveFeatures("studio").aging).toBe(true);
  });

  // ── scarCover / NeRF (Phase 3B) ─────────────────────────────────────────

  it("free: scarCover=false", () => {
    expect(resolveFeatures("free").scarCover).toBe(false);
  });

  it("pro: scarCover=false", () => {
    expect(resolveFeatures("pro").scarCover).toBe(false);
  });

  it("studio: scarCover=true", () => {
    expect(resolveFeatures("studio").scarCover).toBe(true);
  });

  // ── studioDashboard (Phase 3C) ──────────────────────────────────────────

  it("free: studioDashboard=false", () => {
    expect(resolveFeatures("free").studioDashboard).toBe(false);
  });

  it("pro: studioDashboard=false", () => {
    expect(resolveFeatures("pro").studioDashboard).toBe(false);
  });

  it("studio: studioDashboard=true", () => {
    expect(resolveFeatures("studio").studioDashboard).toBe(true);
  });

  // ── studioMemberSeats ───────────────────────────────────────────────────

  it("free: studioMemberSeats=0", () => {
    expect(resolveFeatures("free").studioMemberSeats).toBe(0);
  });

  it("pro: studioMemberSeats=0", () => {
    expect(resolveFeatures("pro").studioMemberSeats).toBe(0);
  });

  it("studio: studioMemberSeats=null (unlimited)", () => {
    expect(resolveFeatures("studio").studioMemberSeats).toBeNull();
  });
});
