export const TIER_LIMITS = {
  free: {
    generationsLimit: 3,
    monthlyPrice: 0,
    features: {
      watermark: true,
      ar: false,
      stencil: "basic" as const,
      bulkExport: false,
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
    },
  },
} as const;

export type Tier = keyof typeof TIER_LIMITS;
export type StencilTier = "basic" | "svg" | null;
