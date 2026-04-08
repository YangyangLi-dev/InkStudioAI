/**
 * image-moderator.ts — Image NSFW safety moderation.
 *
 * NSFW_MOCK=1 → skip real inference, return { safe: true, score: 0 }
 * NSFW_API_URL env → POST image (base64) to external API
 * Otherwise: use threshold-based placeholder
 */

export interface ImageModerationResult {
  safe: boolean;
  score: number;
}

const DEFAULT_THRESHOLD = 0.7;

interface NSFWApiResponse {
  score: number;
  safe: boolean;
}

/**
 * Checks an image buffer for NSFW content.
 *
 * @param buffer - Raw image bytes.
 * @param threshold - NSFW score threshold above which the image is blocked (default 0.7).
 * @returns { safe: boolean, score: number }
 */
export async function checkImage(
  buffer: Buffer,
  threshold: number = DEFAULT_THRESHOLD
): Promise<ImageModerationResult> {
  // Mock mode for tests
  if (process.env["NSFW_MOCK"] === "1") {
    return { safe: true, score: 0 };
  }

  const apiUrl = process.env["NSFW_API_URL"];

  if (apiUrl) {
    // POST base64-encoded image to external NSFW API
    const base64Image = buffer.toString("base64");

    let response: Response;
    try {
      response = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64Image }),
      });
    } catch (err) {
      console.warn("[safety] NSFW API unreachable:", err);
      return { safe: true, score: 0 }; // Fail open on network error
    }

    if (!response.ok) {
      console.warn("[safety] NSFW API returned", response.status);
      return { safe: true, score: 0 }; // Fail open on API error
    }

    const data = (await response.json()) as NSFWApiResponse;
    const score = data.score ?? 0;

    return {
      safe: score < threshold,
      score,
    };
  }

  // No API configured — treat all images as safe (placeholder)
  return { safe: true, score: 0 };
}
