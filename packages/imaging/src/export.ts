/**
 * export.ts — Stencil export to PDF and SVG formats.
 *
 * Provides tier-gated export:
 * - Free  (null)  → blocked, returns null
 * - Basic (Pro)   → PNG buffer
 * - SVG   (Studio) → SVG string with embedded stencil image
 *
 * PDF uses pdf-lib for reliable cross-platform rendering.
 * SVG uses base64-embedded PNG with a placeholder <path> element.
 * Full vectorisation (potrace) is deferred to a future phase.
 */

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

/** Tier identifier for stencil export access */
export type StencilTier = null | "basic" | "svg";

export interface StencilExportResult {
  type: "png" | "svg" | "pdf";
  data: Buffer | string;
}

/**
 * Exports a stencil image as a PDF with the given physical width.
 * Page dimensions are calculated at 300 DPI.
 *
 * @param stencil - Greyscale PNG stencil buffer
 * @param options.widthMm - Desired print width in millimetres
 * @returns PDF buffer starting with `%PDF`
 */
export async function exportStencilPdf(
  stencil: Buffer,
  options: { widthMm: number }
): Promise<Buffer> {
  const MM_PER_INCH = 25.4;
  const DPI = 300;

  // Determine stencil dimensions
  const meta = await sharp(stencil).metadata();
  const srcWidth = meta.width ?? 100;
  const srcHeight = meta.height ?? 100;

  // Scale height to maintain aspect ratio
  const widthPx = Math.round((options.widthMm / MM_PER_INCH) * DPI);
  const heightPx = Math.round((srcHeight / srcWidth) * widthPx);

  // Points at 72 DPI (PDF default unit)
  const pointsPerMm = 72 / MM_PER_INCH;
  const pageWidthPt = options.widthMm * pointsPerMm;
  const pageHeightPt = ((srcHeight / srcWidth) * options.widthMm) * pointsPerMm;

  // Resize stencil to target resolution
  const resizedPng = await sharp(stencil)
    .resize(widthPx, heightPx, { fit: "fill" })
    .png()
    .toBuffer();

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([pageWidthPt, pageHeightPt]);

  const pngImage = await pdfDoc.embedPng(resizedPng);
  page.drawImage(pngImage, {
    x: 0,
    y: 0,
    width: pageWidthPt,
    height: pageHeightPt,
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}

/**
 * Exports a stencil image as an SVG string with an embedded base64 PNG image
 * and a placeholder <path> element.
 *
 * Full vectorisation via potrace is deferred to a future phase.
 *
 * @param stencil - Greyscale PNG stencil buffer
 * @returns SVG string with <svg> and <path> elements
 */
export async function exportStencilSvg(stencil: Buffer): Promise<string> {
  const meta = await sharp(stencil).metadata();
  const width = meta.width ?? 100;
  const height = meta.height ?? 100;

  const base64 = stencil.toString("base64");
  const mimeType = "image/png";

  // Wrap PNG as SVG with embedded image and placeholder path
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"`,
    `  width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <image width="${width}" height="${height}"`,
    `    xlink:href="data:${mimeType};base64,${base64}"/>`,
    `  <path d="" fill="none" stroke="none" data-placeholder="true"/>`,
    `</svg>`,
  ].join("\n");

  return svg;
}

/**
 * Tier-gated stencil export.
 *
 * - null  (free)   → returns null (export blocked)
 * - 'basic' (Pro)  → returns PNG Buffer
 * - 'svg' (Studio) → returns SVG string
 *
 * @param stencil - Greyscale PNG stencil buffer
 * @param tier - Access tier; null means free (blocked)
 */
export async function exportStencilForTier(
  stencil: Buffer,
  tier: StencilTier
): Promise<StencilExportResult | null> {
  if (tier === null) {
    return null;
  }

  if (tier === "basic") {
    return { type: "png", data: stencil };
  }

  // tier === "svg"
  const svgString = await exportStencilSvg(stencil);
  return { type: "svg", data: svgString };
}
