/**
 * whiteboard.ts — Whiteboard/sketch image extraction.
 *
 * Isolates the darkest features (pen strokes, line art) from a whiteboard
 * or sketched image using a high-threshold binary pipeline.
 */

import sharp from "sharp";

export interface WhiteboardResult {
  /** Binary PNG buffer with isolated dark features */
  buffer: Buffer;
  /** Count of non-white pixels (pixels with value < 255 in greyscale) */
  pixelCount: number;
}

/**
 * Extracts a binary image isolating the darkest features from a whiteboard photo.
 *
 * Processing pipeline:
 * 1. Convert to greyscale
 * 2. Normalize contrast
 * 3. Apply high threshold (200) to isolate only the darkest features
 * 4. Invert so dark features are black on white
 *
 * @param imageBuffer - Source image as a Buffer (JPEG, PNG, etc.)
 * @returns Object with binary PNG buffer and count of non-white (dark feature) pixels
 */
export async function extractWhiteboard(imageBuffer: Buffer): Promise<WhiteboardResult> {
  // threshold(200): pixels >= 200 → 255 (white/background), pixels < 200 → 0 (black/dark features)
  // This isolates dark features (ink/lines) without inverting
  const buffer = await sharp(imageBuffer)
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .greyscale()
    .normalize()
    .threshold(200)
    .png()
    .toBuffer();

  // Count non-white pixels (value < 255) in the greyscale output
  const { data, info } = await sharp(buffer)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let pixelCount = 0;
  for (let i = 0; i < info.width * info.height; i++) {
    if ((data[i] ?? 255) < 255) {
      pixelCount++;
    }
  }

  return { buffer, pixelCount };
}
