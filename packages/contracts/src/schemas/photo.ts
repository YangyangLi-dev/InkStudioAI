import { z } from "zod";
import { UuidSchema, IsoDateTimeSchema } from "./user.js";

export const PhotoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  storageKey: z.string().min(1),
  uploadedAt: IsoDateTimeSchema,
  consentGivenAt: IsoDateTimeSchema,
});

export type Photo = z.infer<typeof PhotoSchema>;
