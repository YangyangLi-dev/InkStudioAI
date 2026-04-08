/**
 * prompt-builder.ts — Builds generation prompts from structured inputs.
 */

import { TATTOO_STYLE_META, type TattooStyleId } from "./styles.js";

export interface PromptInput {
  style: TattooStyleId | string;
  elements?: string[];
  userText?: string;
}

/**
 * Builds a structured prompt string for the Replicate model.
 * Combines style-specific modifiers with user-provided elements and text.
 */
export function buildPrompt(input: PromptInput): string {
  const { style, elements = [], userText } = input;

  const styleMeta = TATTOO_STYLE_META.find((s) => s.id === style);
  const styleModifier = styleMeta?.promptModifier ?? `${style} tattoo style`;

  const parts: string[] = ["tattoo design"];

  if (elements.length > 0) {
    parts.push(`featuring ${elements.join(", ")}`);
  }

  if (userText) {
    parts.push(userText.trim());
  }

  parts.push(styleModifier);
  parts.push("on skin, professional tattoo photography, high quality");

  return parts.join(", ");
}
