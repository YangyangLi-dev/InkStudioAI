/**
 * composite.ts — Tattoo design compositing onto reference photos.
 *
 * Uses sharp to composite an overlay image on top of a background photo.
 */

import sharp from "sharp";

/**
 * Overlays an image buffer on top of a background photo.
 *
 * @param background - Background photo buffer (JPEG/PNG).
 * @param overlay - Overlay image buffer (PNG with transparency recommended).
 * @returns Composited image as JPEG buffer.
 */
export async function overlayOnPhoto(
  background: Buffer,
  overlay: Buffer
): Promise<Buffer> {
  const result = await sharp(background)
    .composite([
      {
        input: overlay,
        blend: "multiply",
      },
    ])
    .jpeg({ quality: 90 })
    .toBuffer();

  return result;
}
