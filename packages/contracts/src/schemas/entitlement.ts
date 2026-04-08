import { z } from "zod";
import { UuidSchema, IsoDateTimeSchema } from "./user.js";
import { TierEnum } from "./subscription.js";

export const EntitlementSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  tier: TierEnum,
  generationsUsed: z.number().int().nonnegative(),
  generationsLimit: z.number().int().positive(),
  resetAt: IsoDateTimeSchema,
});

export type Entitlement = z.infer<typeof EntitlementSchema>;
