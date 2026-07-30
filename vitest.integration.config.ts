import { defineConfig } from "vitest/config";

/**
 * Integration suite.
 *
 * These specs run against a real database, so they are slow enough that they
 * would make the unit suite unusable on every save — hence their own config
 * and their own script. Timeouts are generous because the round trip is to a
 * hosted Postgres, not to something on this machine.
 */
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    globals: false,
    include: ["src/**/*.integration.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // One at a time: each spec creates and removes its own organization, and
    // the sweeper is deliberately global — it would otherwise pick up another
    // spec's campaign mid-run.
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
