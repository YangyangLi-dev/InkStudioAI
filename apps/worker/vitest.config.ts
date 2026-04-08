import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    env: {
      REPLICATE_MOCK: "1",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "lcov"],
      exclude: [
        "src/index.ts",
        "vitest.config.ts",
        "node_modules/**",
        "dist/**",
      ],
      thresholds: {
        lines: 75,
        functions: 45, // fetchImageBuffer is only called in non-mock path (integration test territory)
        branches: 65,
        statements: 75,
      },
    },
  },
});
