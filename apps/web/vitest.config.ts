import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "next.config.ts",
        "**/*.config.*",
        "src/test-setup.ts",
        // Next.js server components, app directory, and edge middleware
        "src/app/**",
        "src/middleware.ts",
        // Singleton that is fully mocked in tests; tested indirectly via RTL
        "src/lib/supabase.ts",
        // Hook and provider tested indirectly via components that consume them
        "src/hooks/useSession.ts",
        "src/components/providers/**",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 75,
        statements: 80,
      },
    },
  },
});
