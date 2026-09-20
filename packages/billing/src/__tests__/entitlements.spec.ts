import { describe, it, expect } from "vitest";
import {
  canGenerate,
  consumeGeneration,
  acceptGenerationQuota,
  resolveFeatures,
  QuotaExceededError,
} from "../entitlements.js";

describe("canGenerate", () => {
  describe("free tier (limit: 3)", () => {
    it("returns true when 0 generations used", () => {
      expect(canGenerate({ tier: "free", generationsUsed: 0 })).toBe(true);
    });

    it("returns true when 2 generations used", () => {
      expect(canGenerate({ tier: "free", generationsUsed: 2 })).toBe(true);
    });

    it("throws QuotaExceededError when 3 generations used (at limit)", () => {
      expect(() => canGenerate({ tier: "free", generationsUsed: 3 })).toThrow(
        QuotaExceededError
      );
    });

    it("throws QuotaExceededError with correct tier and limit", () => {
      try {
        canGenerate({ tier: "free", generationsUsed: 3 });
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(QuotaExceededError);
        const qe = err as QuotaExceededError;
        expect(qe.tier).toBe("free");
        expect(qe.limit).toBe(3);
      }
    });
  });

  describe("pro tier (limit: 100)", () => {
    it("returns true when 99 generations used", () => {
      expect(canGenerate({ tier: "pro", generationsUsed: 99 })).toBe(true);
    });

    it("throws QuotaExceededError when 100 generations used (at limit)", () => {
      expect(() => canGenerate({ tier: "pro", generationsUsed: 100 })).toThrow(
        QuotaExceededError
      );
    });

    it("throws with correct tier and limit", () => {
      try {
        canGenerate({ tier: "pro", generationsUsed: 100 });
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(QuotaExceededError);
        const qe = err as QuotaExceededError;
        expect(qe.tier).toBe("pro");
        expect(qe.limit).toBe(100);
      }
    });
  });

  describe("studio tier (limit: 500)", () => {
    it("returns true when 499 generations used", () => {
      expect(canGenerate({ tier: "studio", generationsUsed: 499 })).toBe(true);
    });

    it("throws QuotaExceededError when 500 generations used (at limit)", () => {
      expect(() =>
        canGenerate({ tier: "studio", generationsUsed: 500 })
      ).toThrow(QuotaExceededError);
    });

    it("throws with correct tier and limit", () => {
      try {
        canGenerate({ tier: "studio", generationsUsed: 500 });
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(QuotaExceededError);
        const qe = err as QuotaExceededError;
        expect(qe.tier).toBe("studio");
        expect(qe.limit).toBe(500);
      }
    });
  });
});

describe("consumeGeneration", () => {
  it("increments generationsUsed on a successful accept path", () => {
    const before = { tier: "free" as const, generationsUsed: 0 };
    const after = consumeGeneration(before);

    expect(after.generationsUsed).toBe(1);
    expect(after.tier).toBe("free");
    // Immutability: caller state is not mutated
    expect(before.generationsUsed).toBe(0);
  });

  it("increments from 2 to 3 on free (last allowed generation)", () => {
    const after = consumeGeneration({ tier: "free", generationsUsed: 2 });
    expect(after.generationsUsed).toBe(3);
  });

  it("throws QuotaExceededError instead of incrementing when already at the limit", () => {
    expect(() => consumeGeneration({ tier: "free", generationsUsed: 3 })).toThrow(
      QuotaExceededError
    );
  });
});

describe("acceptGenerationQuota", () => {
  it("treats a missing entitlement row as free with 0 used, then increments to 1", () => {
    const accepted = acceptGenerationQuota(null);
    expect(accepted.tier).toBe("free");
    expect(accepted.generationsUsed).toBe(1);
    expect(accepted.generationsLimit).toBe(3);
  });

  it("increments generations_used from an existing row", () => {
    const accepted = acceptGenerationQuota({
      tier: "pro",
      generations_used: 41,
      generations_limit: 100,
    });
    expect(accepted.tier).toBe("pro");
    expect(accepted.generationsUsed).toBe(42);
    expect(accepted.generationsLimit).toBe(100);
  });
});

describe("resolveFeatures", () => {
  it("returns free features: watermark=true, ar=false, stencil=basic, bulkExport=false", () => {
    const features = resolveFeatures("free");
    expect(features).toMatchObject({
      watermark: true,
      ar: false,
      stencil: "basic",
      bulkExport: false,
    });
  });

  it("returns pro features: watermark=false, ar=true, stencil=svg, bulkExport=false", () => {
    const features = resolveFeatures("pro");
    expect(features).toMatchObject({
      watermark: false,
      ar: true,
      stencil: "svg",
      bulkExport: false,
    });
  });

  it("returns studio features: watermark=false, ar=true, stencil=svg, bulkExport=true", () => {
    const features = resolveFeatures("studio");
    expect(features).toMatchObject({
      watermark: false,
      ar: true,
      stencil: "svg",
      bulkExport: true,
    });
  });
});
