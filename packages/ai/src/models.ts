/**
 * models.ts — Pinned model versions for Replicate.
 *
 * NEVER use "latest" — always pin to a specific version hash.
 * REPLICATE_MOCK=1 → returns mock model version for testing.
 */

const REPLICATE_MODEL_ID = "black-forest-labs/flux-dev";

// Pinned hash — placeholder for Phase 0 LoRA fine-tune
const REPLICATE_MODEL_VERSION =
  "a60988715b1f3c96e13e1df7b8a2a3dc98d4c5f9e78b6a342cf1d082e4a7b91c";

const MOCK_MODEL_VERSION = "mock-version-00000000000000000000000000000000";

export interface ModelInfo {
  id: string;
  version: string;
}

/**
 * Returns the active tattoo model info.
 * When REPLICATE_MOCK=1 is set, returns a mock version safe for testing.
 */
export function getActiveTattooModel(): ModelInfo {
  if (process.env["REPLICATE_MOCK"] === "1") {
    return { id: REPLICATE_MODEL_ID, version: MOCK_MODEL_VERSION };
  }
  return { id: REPLICATE_MODEL_ID, version: REPLICATE_MODEL_VERSION };
}
