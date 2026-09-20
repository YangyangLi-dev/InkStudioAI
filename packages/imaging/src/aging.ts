/**
 * aging.ts — Procedural tattoo healing / aging simulation.
 *
 * Model overview:
 *   factor = log(days) / log(7300)  clamped to [0, 1]
 *
 * As factor increases (0 → 1):
 *   blur sigma:       0 → 2.5 px  (ink spreads / blurs)
 *   brightness delta: 0 → +60     (ink fades / lightens)
 *   saturation mult:  1.0 → 0.55  (colour washes out)
 */

import sharp from "sharp";

const MAX_DAYS = 7300; // 20 years

/**
 * Age factor in [0, 1] representing how much a tattoo has faded.
 * - 0  = day 1  (fresh ink, no change)
 * - 1  = 7300 days / 20 years (maximally faded)
 *
 * Uses a square-root curve so mid-life (1–5 years) sits in the 0.2–0.5 range,
 * matching real-world tattoo fading that accelerates early then plateaus.
 */
export function ageFactor(days: number): number {
  if (days <= 1) return 0;
  if (days >= MAX_DAYS) return 1;
  return Math.sqrt((days - 1) / (MAX_DAYS - 1));
}

/**
 * Applies a procedural age/fade effect to a tattoo design image.
 *
 * @param imageBuffer  Source image (PNG/JPEG).
 * @param days         Simulated age in days (1 = fresh, 7300 = 20 years).
 * @returns            Aged PNG buffer.
 */
export async function ageModel(imageBuffer: Buffer, days: number): Promise<Buffer> {
  const factor = ageFactor(days);

  // Progressively blur ink edges (0 → 2.5 σ)
  const blurSigma = factor * 2.5;

  // Progressively lighten ink (0 → +60 brightness on 0-255 scale)
  const brightnessDelta = Math.round(factor * 60);

  // Progressively desaturate (1.0 → 0.55 saturation multiplier)
  const saturation = 1.0 - factor * 0.45;

  let pipeline = sharp(imageBuffer);

  // 1. Blur
  if (blurSigma > 0.3) {
    pipeline = pipeline.blur(blurSigma);
  }

  // 2. Desaturate + lighten via modulate
  pipeline = pipeline.modulate({
    brightness: 1 + factor * 0.35, // relative brightness multiplier
    saturation,
  });

  // 3. Additional linear brightness lift via linear()
  if (brightnessDelta > 0) {
    pipeline = pipeline.linear(1, brightnessDelta);
  }

  // 4. Clamp output to valid [0,255] range
  pipeline = pipeline.png();

  return pipeline.toBuffer();
}
