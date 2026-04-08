import { z } from "zod";
import { UuidSchema } from "./user.js";

export const TattooStyleEnum = z.enum([
  "traditional",
  "neo-traditional",
  "realism",
  "watercolor",
  "blackwork",
  "geometric",
  "japanese",
  "tribal",
  "new-school",
  "fine-line",
]);

export type TattooStyle = z.infer<typeof TattooStyleEnum>;

export const GenerationRequestSchema = z.object({
  photoId: UuidSchema,
  prompt: z.string().min(10).max(500),
  style: TattooStyleEnum,
  elements: z.array(z.string()),
});

export type GenerationRequest = z.infer<typeof GenerationRequestSchema>;

export const GenerationStatusEnum = z.enum([
  "queued",
  "processing",
  "complete",
  "failed",
  "blocked",
]);

export type GenerationStatus = z.infer<typeof GenerationStatusEnum>;

export const GenerationResultSchema = z.object({
  id: UuidSchema,
  status: GenerationStatusEnum,
  resultUrl: z.string().url().nullable(),
  seed: z.number().int().nullable(),
  modelVersion: z.string().nullable(),
});

export type GenerationResult = z.infer<typeof GenerationResultSchema>;
