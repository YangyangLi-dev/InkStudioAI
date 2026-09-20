/**
 * text-moderator.ts — Text prompt safety moderation.
 *
 * Uses OpenAI Moderation API + a keyword blocklist for minor-related terms.
 * Categories blocked: hate, hate/threatening, self-harm, sexual/minors, violence/graphic
 */

export interface TextModerationResult {
  safe: boolean;
  reason?: string;
}

export interface TextModeratorOptions {
  apiKey?: string;
}

/** Canonical OpenAI Moderations endpoint. Never use api.moderation.openai.com. */
export const OPENAI_MODERATIONS_URL = "https://api.openai.com/v1/moderations";

interface OpenAIModerationResponse {
  id: string;
  model: string;
  results: Array<{
    flagged: boolean;
    categories: Record<string, boolean>;
    category_scores: Record<string, number>;
  }>;
}

// Categories from OpenAI that we treat as unsafe
const BLOCKED_CATEGORIES = new Set([
  "hate",
  "hate/threatening",
  "self-harm",
  "self-harm/intent",
  "self-harm/instructions",
  "sexual/minors",
  "violence/graphic",
]);

// Keyword blocklist for minor-related terms not always caught by the API
const MINOR_BLOCKLIST = [
  /\bchild(ren)?\b/i,
  /\bminor\b/i,
  /\bunderage\b/i,
  /\bkid\b/i,
  /\btoddler\b/i,
  /\bjuvenile\b/i,
  /\bteen(ager)?\b/i,
  /\byear[- ]old\b/i,
  /\bage[d]?\s+\d{1,2}\b/i,
];

function isMinorRelated(text: string): boolean {
  return MINOR_BLOCKLIST.some((pattern) => pattern.test(text));
}

/**
 * Checks a text prompt for safety.
 *
 * @param prompt - The user-supplied prompt text.
 * @param options - Optional config including API key override.
 * @returns { safe: boolean, reason?: string }
 */
export async function checkText(
  prompt: string,
  options: TextModeratorOptions = {}
): Promise<TextModerationResult> {
  // Keyword check first (fast, no API call needed)
  if (isMinorRelated(prompt)) {
    return { safe: false, reason: "minor_related_content" };
  }

  const apiKey =
    options.apiKey ?? process.env["OPENAI_API_KEY"] ?? "";

  if (!apiKey) {
    console.error("[safety] OPENAI_API_KEY missing — blocking prompt (fail closed)");
    return { safe: false, reason: "moderation_unavailable" };
  }

  // Call OpenAI Moderation API — fail closed on transport or provider errors
  let response: Response;
  try {
    response = await fetch(OPENAI_MODERATIONS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ input: prompt }),
    });
  } catch (err) {
    console.error("[safety] OpenAI moderation API unreachable — blocking prompt:", err);
    return { safe: false, reason: "moderation_unavailable" };
  }

  if (!response.ok) {
    console.error("[safety] OpenAI moderation API returned", response.status, "— blocking prompt");
    return { safe: false, reason: "moderation_unavailable" };
  }

  const data = (await response.json()) as OpenAIModerationResponse;
  const result = data.results[0];

  if (!result) {
    return { safe: false, reason: "moderation_unavailable" };
  }

  if (result.flagged) {
    // Find which blocked category triggered it
    for (const [category, flagged] of Object.entries(result.categories)) {
      if (flagged && BLOCKED_CATEGORIES.has(category)) {
        return { safe: false, reason: category };
      }
    }
    // Flagged but not in our specific list — still block
    return { safe: false, reason: "flagged_by_moderation" };
  }

  return { safe: true };
}
