/**
 * aging.spec.ts — TDD tests for the tattoo aging/healing simulation.
 *
 * These are pixel-level correctness tests (no golden-image fixtures required
 * at this stage).  SSIM fixture tests belong in a separate golden-image suite
 * once reference renders are committed.
 */
import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { ageModel, ageFactor } from "../aging.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Creates a solid-colour PNG buffer of the given size and RGB values. */
async function solidColor(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
}

/** Mean absolute difference between two raw pixel buffers. */
function meanAbsDiff(a: Buffer, b: Buffer): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return sum / len;
}

/** Average grayscale brightness of a PNG buffer. */
async function avgBrightness(buf: Buffer): Promise<number> {
  const raw = await sharp(buf).greyscale().raw().toBuffer();
  let sum = 0;
  for (let i = 0; i < raw.length; i++) sum += (raw[i] ?? 0);
  return sum / raw.length;
}

// ── ageFactor ────────────────────────────────────────────────────────────────

describe("ageFactor", () => {
  it("returns 0 at day 1 (fresh ink — no aging applied)", () => {
    expect(ageFactor(1)).toBe(0);
  });

  it("returns 1 at day 7300 (20-year maximum)", () => {
    expect(ageFactor(7300)).toBe(1);
  });

  it("increases monotonically through the canonical timesteps", () => {
    const timesteps = [1, 7, 30, 365, 1825, 7300];
    const factors = timesteps.map(ageFactor);
    for (let i = 1; i < factors.length; i++) {
      expect(factors[i]!).toBeGreaterThanOrEqual(factors[i - 1]!);
    }
  });

  it("clamps to 0 for days ≤ 0", () => {
    expect(ageFactor(0)).toBe(0);
    expect(ageFactor(-100)).toBe(0);
  });

  it("clamps to 1 for days > 7300", () => {
    expect(ageFactor(99999)).toBe(1);
  });

  it("returns a value in [0.1, 0.5] at 1 year (365 days)", () => {
    const f = ageFactor(365);
    expect(f).toBeGreaterThanOrEqual(0.1);
    expect(f).toBeLessThanOrEqual(0.5);
  });
});

// ── ageModel ─────────────────────────────────────────────────────────────────

describe("ageModel", () => {
  it("returns a Buffer", async () => {
    const input = await solidColor(20, 20, 0, 0, 0);
    const result = await ageModel(input, 365);
    expect(Buffer.isBuffer(result)).toBe(true);
  });

  it("output has the same dimensions as the input", async () => {
    const input = await solidColor(50, 60, 200, 100, 50);
    const result = await ageModel(input, 30);
    const meta = await sharp(result).metadata();
    expect(meta.width!).toBe(50);
    expect(meta.height!).toBe(60);
  });

  it("day-1 output is near-identical to the original (≤10 mean px diff)", async () => {
    const input = await solidColor(20, 20, 80, 40, 160);
    const [origRaw, agedRaw] = await Promise.all([
      sharp(input).raw().toBuffer(),
      ageModel(input, 1).then((b) => sharp(b).raw().toBuffer()),
    ]);
    expect(meanAbsDiff(origRaw, agedRaw)).toBeLessThan(10);
  });

  it("20-year-old ink is brighter (more faded) than day-1 ink", async () => {
    const input = await solidColor(30, 30, 50, 20, 100); // dark purple
    const [day1, year20] = await Promise.all([
      ageModel(input, 1),
      ageModel(input, 7300),
    ]);
    const [b1, b20] = await Promise.all([avgBrightness(day1), avgBrightness(year20)]);
    expect(b20).toBeGreaterThan(b1);
  });

  it("intermediate steps are ordered: day1 < 1yr < 5yr brightness", async () => {
    const input = await solidColor(20, 20, 60, 30, 120);
    const [r1, r365, r1825] = await Promise.all([
      ageModel(input, 1),
      ageModel(input, 365),
      ageModel(input, 1825),
    ]);
    const [b1, b365, b1825] = await Promise.all([
      avgBrightness(r1),
      avgBrightness(r365),
      avgBrightness(r1825),
    ]);
    expect(b365).toBeGreaterThanOrEqual(b1);
    expect(b1825).toBeGreaterThanOrEqual(b365);
  });

  it("output is a valid PNG (can be re-parsed by sharp)", async () => {
    const input = await solidColor(10, 10, 255, 128, 0);
    const result = await ageModel(input, 365);
    const meta = await sharp(result).metadata();
    expect(meta.format).toBe("png");
  });
});
