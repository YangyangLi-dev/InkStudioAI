import { TIER_LIMITS, type Tier, type StencilTier } from "./tiers.js";

export interface EntitlementState {
  tier: Tier;
  generationsUsed: number;
}

export interface Features {
  watermark: boolean;
  ar: boolean;
  stencil: StencilTier;
  bulkExport: boolean;
}

export class QuotaExceededError extends Error {
  constructor(
    public readonly tier: Tier,
    public readonly limit: number
  ) {
    super(`Quota exceeded: ${limit}/${limit} for tier ${tier}`);
    this.name = "QuotaExceededError";
  }
}

/**
 * canGenerate — checks if a user may start another generation.
 * Pure function: no DB, no side effects.
 * Throws QuotaExceededError if generationsUsed >= tier limit.
 */
export function canGenerate(state: EntitlementState): boolean {
  const { tier, generationsUsed } = state;
  const limit = TIER_LIMITS[tier].generationsLimit;

  if (generationsUsed >= limit) {
    throw new QuotaExceededError(tier, limit);
  }

  return true;
}

/**
 * resolveFeatures — returns the feature set for a given tier.
 * Pure function: no DB, no side effects.
 */
export function resolveFeatures(tier: Tier): Features {
  const { features } = TIER_LIMITS[tier];
  return {
    watermark: features.watermark,
    ar: features.ar,
    stencil: features.stencil,
    bulkExport: features.bulkExport,
  };
}
