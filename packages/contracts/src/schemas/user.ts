import { z } from "zod";

export const UuidSchema = z.string().uuid().brand<"Uuid">();
export type Uuid = z.infer<typeof UuidSchema>;

export const IsoDateTimeSchema = z.string().datetime({ offset: true });

export const UserSchema = z.object({
  id: UuidSchema,
  email: z.string().email(),
  createdAt: IsoDateTimeSchema,
  deletedAt: IsoDateTimeSchema.nullable(),
});

export type User = z.infer<typeof UserSchema>;
