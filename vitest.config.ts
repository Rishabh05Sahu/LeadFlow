import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Resolves the `@/*` alias from tsconfig; Vite supports this natively, so no
  // plugin is required.
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // Playwright specs are driven by `pnpm test:e2e`, not by Vitest.
    // Integration specs talk to a real database and take minutes; they run on
    // their own config via `pnpm test:integration`, so the unit suite stays
    // fast enough to run on every save.
    exclude: [
      "node_modules/**",
      "e2e/**",
      ".next/**",
      "src/**/*.integration.test.ts",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/components/ui/**",
        "src/types/**",
      ],
    },
  },
});
