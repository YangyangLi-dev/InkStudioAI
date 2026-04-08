import { z } from "zod";
import { UuidSchema, IsoDateTimeSchema } from "./user.js";

export const TierEnum = z.enum(["free", "pro", "studio"]);
export type Tier = z.infer<typeof TierEnum>;

export const SubscriptionStatusEnum = z.enum([
  "active",
  "canceled",
  "past_due",
]);
export type SubscriptionStatus = z.infer<typeof SubscriptionStatusEnum>;

export const SubscriptionSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  stripeCustomerId: z.string().min(1),
  stripeSubscriptionId: z.string().min(1),
  tier: TierEnum,
  status: SubscriptionStatusEnum,
  currentPeriodEnd: IsoDateTimeSchema,
});

export type Subscription = z.infer<typeof SubscriptionSchema>;
