/**
 * stencil.ts — Tattoo stencil extraction using sharp-based image processing.
 *
 * Phase 1H simplified implementation:
 * - Full Canny edge detection deferred to Phase 0 / post-launch (requires native bindings)
 * - Uses greyscale + normalize + threshold pipeline as an approximation
 */

import sharp from "sharp";

/**
 * Extracts a printable stencil from an image buffer.
 *
 * Processing pipeline:
 * 1. Convert to greyscale
 * 2. Normalize contrast
 * 3. Apply threshold at 128 → binary image
 * 4. Invert (tattoo lines become dark on white background)
 *
 * @param imageBuffer - Source image as a Buffer (JPEG, PNG, etc.)
 * @returns PNG buffer suitable for stencil printing
 */
export async function extractStencil(imageBuffer: Buffer): Promise<Buffer> {
  return sharp(imageBuffer)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .greyscale()
    .normalize()
    .threshold(128)
    .negate()
    .png()
    .toBuffer();
}
