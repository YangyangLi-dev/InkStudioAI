export const TIER_LIMITS = {
  free: {
    generationsLimit: 3,
    monthlyPrice: 0,
    features: {
      watermark: true,
      ar: false,
      stencil: "basic" as const,
      bulkExport: false,
      // Phase 2D
      arWeb: false,
      arIos: false,
      // Phase 3A
      aging: false,
      // Phase 3B
      scarCover: false,
      // Phase 3C
      studioDashboard: false,
      studioMemberSeats: 0 as number | null,
    },
  },
  pro: {
    generationsLimit: 100,
    monthlyPrice: 19,
    features: {
      watermark: false,
      ar: true,
      stencil: "svg" as const,
      bulkExport: false,
      // Phase 2D
      arWeb: true,
      arIos: true,
      // Phase 3A
      aging: true,
      // Phase 3B
      scarCover: false,
      // Phase 3C
      studioDashboard: false,
      studioMemberSeats: 0 as number | null,
    },
  },
  studio: {
    generationsLimit: 500,
    monthlyPrice: 79,
    features: {
      watermark: false,
      ar: true,
      stencil: "svg" as const,
      bulkExport: true,
      // Phase 2D
      arWeb: true,
      arIos: true,
      // Phase 3A
      aging: true,
      // Phase 3B
      scarCover: true,
      // Phase 3C
      studioDashboard: true,
      studioMemberSeats: null as number | null,
    },
  },
} as const;

export type Tier = keyof typeof TIER_LIMITS;
export type StencilTier = "basic" | "svg" | null;
