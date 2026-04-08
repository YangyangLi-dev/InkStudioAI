import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "lcov"],
      // Exclude entry-point wiring, pure type files, and config from coverage
      exclude: [
        "src/index.ts",
        "src/types.ts",
        "src/middleware/logger.ts",
        "vitest.config.ts",
        "node_modules/**",
        "dist/**",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 70, // Worker-only branches (SUPABASE_URL JWKS path, CF Workers process guard) not exercised in Node tests
        statements: 80,
      },
    },
  },
});
