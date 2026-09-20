import { z } from "zod";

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

  if (response.status === 204) {
    return undefined as z.infer<TSchema>;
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

/** Shapes that match the shipped Hono /v1 routes (not the older contract snapshots). */
export const MeProfileSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  createdAt: z.string().optional(),
  deletedAt: z.string().nullable().optional(),
  tier: z.enum(["free", "pro", "studio"]),
  generationsUsed: z.number().int().nonnegative(),
  generationsLimit: z.number().int().positive(),
});

export const PhotoUploadUrlSchema = z.object({
  uploadUrl: z.string().min(1),
  key: z.string().min(1),
});

export const PhotoConfirmSchema = z.object({
  photoId: z.string().min(1),
});

export const GenerationQueuedSchema = z.object({
  generationId: z.string().min(1),
  status: z.string().min(1),
});

export const GenerationStatusSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  resultUrl: z.string().nullable(),
  createdAt: z.string(),
});

export const LibraryListSchema = z.object({
  designs: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullable(),
      tags: z.array(z.string()),
      status: z.string(),
      resultStorageKey: z.string().nullable().optional(),
      resultUrl: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
});

export const CheckoutSessionSchema = z.object({
  checkoutUrl: z.string().min(1),
});

export function createApiClient(config: ApiClientConfig) {
  return {
    me: {
      get() {
        return apiFetch(config, "/v1/me", { method: "GET" }, MeProfileSchema);
      },
      export() {
        return apiFetch(config, "/v1/me/export", { method: "GET" }, z.unknown());
      },
      delete() {
        return apiFetch(config, "/v1/me", { method: "DELETE" }, z.void().optional());
      },
    },

    photos: {
      uploadUrl(data: { contentType: string; fileSizeBytes: number }) {
        return apiFetch(
          config,
          "/v1/photos/upload-url",
          { method: "POST", body: JSON.stringify(data) },
          PhotoUploadUrlSchema,
        );
      },
      confirm(data: { key: string; consent: boolean }) {
        return apiFetch(
          config,
          "/v1/photos/confirm",
          { method: "POST", body: JSON.stringify(data) },
          PhotoConfirmSchema,
        );
      },
    },

    generations: {
      create(request: {
        photoId: string;
        prompt: string;
        style: string;
        elements?: string[];
      }) {
        if (
          !request.photoId ||
          !request.style ||
          typeof request.prompt !== "string" ||
          request.prompt.length < 10
        ) {
          throw new ApiError(400, "INVALID_REQUEST", "Request validation failed");
        }
        return apiFetch(
          config,
          "/v1/generations",
          {
            method: "POST",
            body: JSON.stringify({
              photoId: request.photoId,
              prompt: request.prompt,
              style: request.style,
              elements: request.elements ?? [],
            }),
          },
          GenerationQueuedSchema,
        );
      },

      get(id: string) {
        return apiFetch(
          config,
          `/v1/generations/${encodeURIComponent(id)}`,
          { method: "GET" },
          GenerationStatusSchema,
        );
      },
    },

    library: {
      list(query: { page?: number; limit?: number; tag?: string } = {}) {
        const params = new URLSearchParams();
        if (query.page) params.set("page", String(query.page));
        if (query.limit) params.set("limit", String(query.limit));
        if (query.tag) params.set("tag", query.tag);
        const qs = params.toString();
        return apiFetch(
          config,
          `/v1/library${qs ? `?${qs}` : ""}`,
          { method: "GET" },
          LibraryListSchema,
        );
      },
    },

    billing: {
      checkout(tier: "pro" | "studio") {
        return apiFetch(
          config,
          "/v1/billing/checkout",
          { method: "POST", body: JSON.stringify({ tier }) },
          CheckoutSessionSchema,
        );
      },
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Browser client that talks to the Next rewrite (`/api` → Hono `/v1`…`).
 * Token comes from the caller so this module stays free of the Supabase singleton in tests.
 */
export function createBrowserApiClient(
  getAccessToken: () => Promise<string | null>,
  baseUrl = "/api",
): ApiClient {
  return createApiClient({ baseUrl, getAccessToken });
}
