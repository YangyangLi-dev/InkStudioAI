import { z } from "zod";
import {
  UserSchema,
  PhotoSchema,
  GenerationRequestSchema,
  GenerationResultSchema,
  SubscriptionSchema,
  EntitlementSchema,
  type GenerationRequest,
} from "@inkstudio/contracts";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ApiClientConfig = {
  baseUrl: string;
  getAccessToken: () => Promise<string | null>;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/**
 * Safely normalise all HeadersInit variants into a plain Record<string,string>.
 *
 * HeadersInit = string[][] | Record<string, string> | Headers
 */
function normalizeHeaders(
  init: HeadersInit | undefined,
): Record<string, string> {
  if (!init) return {};

  // Headers instance
  if (init instanceof Headers) {
    const result: Record<string, string> = {};
    init.forEach((value, key) => {
      result[key] = value;
    });
    return result;
  }

  // Array of [name, value] tuples
  if (Array.isArray(init)) {
    return Object.fromEntries(init);
  }

  // Plain object
  return { ...init };
}

// ─── Core fetch wrapper ───────────────────────────────────────────────────────

async function apiFetch<TSchema extends z.ZodTypeAny>(
  config: ApiClientConfig,
  path: string,
  options: RequestInit,
  schema: TSchema,
): Promise<z.infer<TSchema>> {
  const token = await config.getAccessToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...normalizeHeaders(options.headers),
  };

  if (token !== null) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${config.baseUrl}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let code = "UNKNOWN_ERROR";
    let message = `HTTP ${response.status}`;
    try {
      const errorBody = (await response.json()) as {
        code?: string;
        error?: string;
      };
      code = errorBody.code ?? code;
      message = errorBody.error ?? message;
    } catch {
      // ignore JSON parse errors
    }
    throw new ApiError(response.status, code, message);
  }

  const raw: unknown = await response.json();
  const parsed = schema.safeParse(raw);

  if (!parsed.success) {
    throw new ApiError(
      500,
      "INVALID_RESPONSE",
      `Response validation failed: ${(parsed.error as z.ZodError).message}`,
    );
  }

  return parsed.data as z.infer<TSchema>;
}

// ─── API Client factory ───────────────────────────────────────────────────────

export function createApiClient(config: ApiClientConfig) {
  return {
    // User endpoints
    me: {
      get() {
        return apiFetch(config, "/v1/me", { method: "GET" }, UserSchema);
      },
    },

    // Photo endpoints
    photos: {
      confirm(data: { storageKey: string; consentGiven: boolean }) {
        return apiFetch(
          config,
          "/v1/photos/confirm",
          {
            method: "POST",
            body: JSON.stringify(data),
          },
          PhotoSchema,
        );
      },
    },

    // Generation endpoints
    generations: {
      create(request: GenerationRequest) {
        // Validate request before sending
        const parsed = GenerationRequestSchema.safeParse(request);
        if (!parsed.success) {
          throw new ApiError(
            400,
            "INVALID_REQUEST",
            `Request validation failed: ${parsed.error.message}`,
          );
        }
        return apiFetch(
          config,
          "/v1/generations",
          {
            method: "POST",
            body: JSON.stringify(parsed.data),
          },
          GenerationResultSchema,
        );
      },

      get(id: string) {
        return apiFetch(
          config,
          `/v1/generations/${encodeURIComponent(id)}`,
          { method: "GET" },
          GenerationResultSchema,
        );
      },
    },

    // Subscription endpoints
    subscription: {
      get() {
        return apiFetch(
          config,
          "/v1/subscription",
          { method: "GET" },
          SubscriptionSchema,
        );
      },
    },

    // Entitlement endpoints
    entitlement: {
      get() {
        return apiFetch(
          config,
          "/v1/entitlement",
          { method: "GET" },
          EntitlementSchema,
        );
      },
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
