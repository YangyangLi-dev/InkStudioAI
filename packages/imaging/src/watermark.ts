/**
 * watermark.ts — Watermarking for generated tattoo previews.
 *
 * Adds a semi-transparent "INKSTUDIO" text in the bottom-right corner
 * using sharp's SVG overlay approach.
 */

import sharp from "sharp";

const DEFAULT_WATERMARK_TEXT = "INKSTUDIO";
const WATERMARK_WIDTH = 200;
const WATERMARK_HEIGHT = 40;

function buildWatermarkSvg(text: string): Buffer {
  const svg = `
    <svg width="${WATERMARK_WIDTH}" height="${WATERMARK_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="rgba(0,0,0,0.35)" rx="4"/>
      <text
        x="50%"
        y="50%"
        dominant-baseline="middle"
        text-anchor="middle"
        font-family="Arial, sans-serif"
        font-size="16"
        font-weight="bold"
        letter-spacing="3"
        fill="rgba(255,255,255,0.85)"
      >${text}</text>
    </svg>
  `.trim();
  return Buffer.from(svg);
}

/**
 * Adds a semi-transparent watermark to the bottom-right corner of an image.
 *
 * @param imageBuffer - Source image buffer (JPEG/PNG).
 * @param text - Watermark text (default: "INKSTUDIO").
 * @returns Watermarked image as JPEG buffer.
 */
export async function addWatermark(
  imageBuffer: Buffer,
  text: string = DEFAULT_WATERMARK_TEXT
): Promise<Buffer> {
  const image = sharp(imageBuffer);
  const metadata = await image.metadata();

  const imgWidth = metadata.width ?? 512;
  const imgHeight = metadata.height ?? 512;

  const margin = 12;
  const left = imgWidth - WATERMARK_WIDTH - margin;
  const top = imgHeight - WATERMARK_HEIGHT - margin;

  const watermarkSvg = buildWatermarkSvg(text);

  const result = await sharp(imageBuffer)
    .composite([
      {
        input: watermarkSvg,
        left: Math.max(0, left),
        top: Math.max(0, top),
        blend: "over",
      },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();

  return result;
}
