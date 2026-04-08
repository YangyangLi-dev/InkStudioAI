/**
 * errors.ts — Custom error types for the AI package.
 */

/**
 * Thrown when the upstream provider (Replicate) returns a non-retryable error
 * after all retry attempts are exhausted.
 */
export class ProviderError extends Error {
  readonly code = "PROVIDER_ERROR";
  readonly statusCode: number;

  constructor(message: string, statusCode: number = 500) {
    super(message);
    this.name = "ProviderError";
    this.statusCode = statusCode;
  }
}

/**
 * Thrown when Replicate returns HTTP 422, indicating the prompt or input
 * violates their content policy.
 */
export class ContentPolicyError extends Error {
  readonly code = "CONTENT_POLICY_ERROR";

  constructor(message: string = "Content policy violation") {
    super(message);
    this.name = "ContentPolicyError";
  }
}
