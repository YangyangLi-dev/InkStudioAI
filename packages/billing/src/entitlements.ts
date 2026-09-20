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
  // Phase 2D — AR platform flags
  arWeb: boolean;
  arIos: boolean;
  // Phase 3A — Aging simulation
  aging: boolean;
  // Phase 3B — 3D scar-covering NeRF
  scarCover: boolean;
  // Phase 3C — Studio dashboard
  studioDashboard: boolean;
  studioMemberSeats: number | null; // null = unlimited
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
 * Accept-path quota consume: returns a new state with generationsUsed + 1.
 * Throws QuotaExceededError if the user is already at the tier limit.
 */
export function consumeGeneration(state: EntitlementState): EntitlementState {
  canGenerate(state);
  return {
    ...state,
    generationsUsed: state.generationsUsed + 1,
  };
}

export interface EntitlementRow {
  tier: Tier;
  generations_used: number;
  generations_limit: number;
}

export interface AcceptedGenerationQuota {
  tier: Tier;
  generationsUsed: number;
  generationsLimit: number;
}

/**
 * Maps a DB entitlement row (or null = free, 0 used) onto a consumed quota.
 * This is the shipped accept path used by POST /v1/generations.
 */
export function acceptGenerationQuota(
  row: EntitlementRow | null
): AcceptedGenerationQuota {
  const state: EntitlementState = row
    ? { tier: row.tier, generationsUsed: row.generations_used }
    : { tier: "free", generationsUsed: 0 };
  const next = consumeGeneration(state);
  return {
    tier: next.tier,
    generationsUsed: next.generationsUsed,
    generationsLimit: TIER_LIMITS[next.tier].generationsLimit,
  };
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
    arWeb: features.arWeb,
    arIos: features.arIos,
    aging: features.aging,
    scarCover: features.scarCover,
    studioDashboard: features.studioDashboard,
    studioMemberSeats: features.studioMemberSeats,
  };
}
