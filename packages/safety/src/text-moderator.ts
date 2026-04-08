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

  // Call OpenAI Moderation API
  let response: Response;
  try {
    response = await fetch("https://api.moderation.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ input: prompt }),
    });
  } catch (err) {
    // Network failure — fail open (log in prod; for safety, we could fail closed)
    console.warn("[safety] OpenAI moderation API unreachable:", err);
    return { safe: true };
  }

  if (!response.ok) {
    console.warn("[safety] OpenAI moderation API returned", response.status);
    return { safe: true }; // Fail open on API errors
  }

  const data = (await response.json()) as OpenAIModerationResponse;
  const result = data.results[0];

  if (!result) {
    return { safe: true };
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
