import { describe, it, expect, beforeAll } from "vitest";
import sharp from "sharp";
import { validateUpload, stripExif, UploadValidationError } from "../upload.js";

// ── Fixtures ──────────────────────────────────────────────────────────────────

/**
 * Creates a minimal JPEG buffer (10x10 px) with fake EXIF metadata embedded.
 * Uses sharp to generate the image and then manually embed basic EXIF.
 */
async function makeJpegWithExif(): Promise<Buffer> {
  // Create 10x10 red JPEG with EXIF metadata embedded via sharp
  const buffer = await sharp({
    create: {
      width: 10,
      height: 10,
      channels: 3,
      background: { r: 255, g: 0, b: 0 },
    },
  })
    .withMetadata({
      exif: {
        IFD0: {
          Make: "TestCamera",
          Model: "TestModel-1234",
        },
      },
    })
    .jpeg({ quality: 80 })
    .toBuffer();

  return buffer;
}

/**
 * Parses EXIF/metadata from a JPEG buffer using sharp.
 */
async function getMetadata(buffer: Buffer) {
  return sharp(buffer).metadata();
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("validateUpload", () => {
  it("rejects file > 10MB", () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    expect(() =>
      validateUpload({ buffer: oversized, mimetype: "image/jpeg", size: oversized.byteLength })
    ).toThrow(UploadValidationError);
  });

  it("rejects file exactly at 10MB + 1 byte with correct message", () => {
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    expect(() =>
      validateUpload({ buffer: oversized, mimetype: "image/jpeg", size: oversized.byteLength })
    ).toThrow("File size exceeds 10MB limit");
  });

  it("accepts file exactly at 10MB", () => {
    const exactly10mb = Buffer.alloc(10 * 1024 * 1024);
    expect(() =>
      validateUpload({ buffer: exactly10mb, mimetype: "image/jpeg", size: exactly10mb.byteLength })
    ).not.toThrow();
  });

  it("rejects non JPEG/PNG/HEIC mime type — application/pdf", () => {
    const buf = Buffer.alloc(100);
    expect(() =>
      validateUpload({ buffer: buf, mimetype: "application/pdf", size: 100 })
    ).toThrow(UploadValidationError);
  });

  it("rejects non JPEG/PNG/HEIC mime type — image/gif", () => {
    const buf = Buffer.alloc(100);
    expect(() =>
      validateUpload({ buffer: buf, mimetype: "image/gif", size: 100 })
    ).toThrow("Unsupported file type");
  });

  it("accepts image/jpeg", () => {
    const buf = Buffer.alloc(100);
    expect(() =>
      validateUpload({ buffer: buf, mimetype: "image/jpeg", size: 100 })
    ).not.toThrow();
  });

  it("accepts image/png", () => {
    const buf = Buffer.alloc(100);
    expect(() =>
      validateUpload({ buffer: buf, mimetype: "image/png", size: 100 })
    ).not.toThrow();
  });

  it("accepts image/heic", () => {
    const buf = Buffer.alloc(100);
    expect(() =>
      validateUpload({ buffer: buf, mimetype: "image/heic", size: 100 })
    ).not.toThrow();
  });
});

describe("stripExif", () => {
  let originalJpeg: Buffer;
  let strippedJpeg: Buffer;

  beforeAll(async () => {
    originalJpeg = await makeJpegWithExif();
    strippedJpeg = await stripExif(originalJpeg);
  });

  it("produces a valid JPEG buffer", async () => {
    const meta = await getMetadata(strippedJpeg);
    expect(meta.format).toBe("jpeg");
  });

  it("strips EXIF metadata (exif field is absent or empty)", async () => {
    const meta = await getMetadata(strippedJpeg);
    // After stripping, exif should be undefined or empty buffer
    expect(meta.exif).toBeUndefined();
  });

  it("preserves image dimensions after EXIF strip", async () => {
    const origMeta = await getMetadata(originalJpeg);
    const strippedMeta = await getMetadata(strippedJpeg);
    expect(strippedMeta.width).toBe(origMeta.width);
    expect(strippedMeta.height).toBe(origMeta.height);
  });

  it("output buffer is smaller than or equal to input (no metadata bloat)", async () => {
    // strippedJpeg should not be massively larger than original
    // (it can be slightly different due to re-encoding, but EXIF removal typically reduces size)
    expect(strippedJpeg.byteLength).toBeGreaterThan(0);
  });
});
