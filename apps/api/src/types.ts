export type AppEnv = {
  Variables: {
    userId: string;
  };
  Bindings: {
    JWT_SECRET?: string;
    SUPABASE_URL?: string;
    CORS_ORIGINS?: string;
    STORAGE: R2Bucket;
    RATE_LIMIT: KVNamespace;
    GENERATION_QUEUE: Queue;
    /** Phase 1F: set to "1" in tests to simulate quota exhaustion */
    QUOTA_EXHAUSTED?: string;
  };
};
