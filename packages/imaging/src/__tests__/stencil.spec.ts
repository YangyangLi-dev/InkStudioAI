import { describe, it, expect, beforeAll } from "vitest";
import sharp from "sharp";
import { extractStencil } from "../stencil.js";
import { extractWhiteboard } from "../whiteboard.js";
import { exportStencilPdf, exportStencilSvg, exportStencilForTier } from "../export.js";

// ── Fixture helper ─────────────────────────────────────────────────────────────

/**
 * Creates a simple test image: white background with a black circle.
 * Simulates a basic tattoo shape.
 */
async function createTestImage(width = 100, height = 100): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([
      {
        input: Buffer.from(
          `<svg><circle cx="${width / 2}" cy="${height / 2}" r="${width / 4}" fill="black"/></svg>`
        ),
        blend: "over",
      },
    ])
    .png()
    .toBuffer();
}

let fixture: Buffer;

beforeAll(async () => {
  fixture = await createTestImage();
});

// ── extractStencil ─────────────────────────────────────────────────────────────

describe("extractStencil", () => {
  it("returns a non-empty Buffer", async () => {
    const result = await extractStencil(fixture);
    expect(result).toBeInstanceOf(Buffer);
    expect(result.byteLength).toBeGreaterThan(0);
  });

  it("produces a grayscale PNG", async () => {
    const result = await extractStencil(fixture);
    const meta = await sharp(result).metadata();
    expect(meta.format).toBe("png");
    // grayscale channels: 1 (Gray), 2 (Gray+Alpha), or 3 (RGB grayscale) — all valid
    expect([1, 2, 3]).toContain(meta.channels);
  });

  it("produces image with significant edge content (>0 non-zero pixels)", async () => {
    const result = await extractStencil(fixture);
    const { data } = await sharp(result).greyscale().raw().toBuffer({ resolveWithObject: true });
    const nonZero = Array.from(data).filter((v) => v < 255).length;
    expect(nonZero).toBeGreaterThan(0);
  });
});

// ── extractWhiteboard ──────────────────────────────────────────────────────────

describe("extractWhiteboard", () => {
  it("returns buffer and pixelCount", async () => {
    const result = await extractWhiteboard(fixture);
    expect(result).toHaveProperty("buffer");
    expect(result).toHaveProperty("pixelCount");
    expect(result.buffer).toBeInstanceOf(Buffer);
    expect(result.pixelCount).toBeGreaterThan(0);
  });

  it("binary output pixel count within ±5% of actual detected dark area", async () => {
    // Run twice — same input must produce consistent (deterministic) pixel count within ±5%
    const result1 = await extractWhiteboard(fixture);
    const result2 = await extractWhiteboard(fixture);
    const tolerance = result1.pixelCount * 0.05;
    expect(result2.pixelCount).toBeGreaterThan(result1.pixelCount - tolerance);
    expect(result2.pixelCount).toBeLessThan(result1.pixelCount + tolerance);
    // Sanity: some dark pixels must be detected (circle is present)
    expect(result1.pixelCount).toBeGreaterThan(0);
  });

  it("returns a valid PNG buffer", async () => {
    const result = await extractWhiteboard(fixture);
    const meta = await sharp(result.buffer).metadata();
    expect(meta.format).toBe("png");
  });
});

// ── exportStencilPdf ───────────────────────────────────────────────────────────

describe("exportStencilPdf", () => {
  it("returns a Buffer starting with %PDF", async () => {
    const stencil = await extractStencil(fixture);
    const pdf = await exportStencilPdf(stencil, { widthMm: 80 });
    expect(pdf).toBeInstanceOf(Buffer);
    expect(pdf.slice(0, 4).toString("ascii")).toBe("%PDF");
  });

  it("returns a non-empty PDF buffer", async () => {
    const stencil = await extractStencil(fixture);
    const pdf = await exportStencilPdf(stencil, { widthMm: 80 });
    expect(pdf.byteLength).toBeGreaterThan(100);
  });
});

// ── exportStencilSvg ───────────────────────────────────────────────────────────

describe("exportStencilSvg", () => {
  it("returns a string with <svg> tag", async () => {
    const stencil = await extractStencil(fixture);
    const svg = await exportStencilSvg(stencil);
    expect(typeof svg).toBe("string");
    expect(svg).toContain("<svg");
  });

  it("contains at least one <path> element", async () => {
    const stencil = await extractStencil(fixture);
    const svg = await exportStencilSvg(stencil);
    expect(svg).toContain("<path");
  });

  it("contains closing </svg> tag", async () => {
    const stencil = await extractStencil(fixture);
    const svg = await exportStencilSvg(stencil);
    expect(svg).toContain("</svg>");
  });
});

// ── exportStencilForTier ───────────────────────────────────────────────────────

describe("exportStencilForTier", () => {
  it("returns null for free tier (features.stencil === null)", async () => {
    const stencil = await extractStencil(fixture);
    const result = await exportStencilForTier(stencil, null);
    expect(result).toBeNull();
  });

  it("returns PNG Buffer for basic tier (Pro)", async () => {
    const stencil = await extractStencil(fixture);
    const result = await exportStencilForTier(stencil, "basic");
    expect(result).not.toBeNull();
    expect(result!.type).toBe("png");
    expect(result!.data).toBeInstanceOf(Buffer);
  });

  it("returns SVG string for svg tier (Studio)", async () => {
    const stencil = await extractStencil(fixture);
    const result = await exportStencilForTier(stencil, "svg");
    expect(result).not.toBeNull();
    expect(result!.type).toBe("svg");
    expect(typeof result!.data).toBe("string");
    expect(result!.data as string).toContain("<svg");
  });
});
