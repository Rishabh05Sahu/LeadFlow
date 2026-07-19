import { defineConfig, devices } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  // Serial, deliberately. These specs run against one shared database with a
  // fixed set of seeded users, so parallel workers genuinely interfere: two
  // tests booking the same agent collide with the double-booking guard, and a
  // burst of notifications can push an expected one out of the recent list.
  // The contention is real rather than an artefact, so the suite is serialised
  // instead of being made to tolerate it.
  fullyParallel: false,
  workers: 1,
  // Fail the build if a `test.only` was committed.
  forbidOnly: process.env.CI === "true",
  // One retry locally too. Against a shared Neon endpoint a long serial run
  // occasionally sees a single request stall past the timeout — environmental
  // rather than a defect, and cheaper to retry than to pad every timeout.
  retries: process.env.CI === "true" ? 2 : 1,
  reporter: process.env.CI === "true" ? "github" : "list",

  /**
   * The 5s default is too tight for the first request against a cold server
   * and a cold Neon endpoint: connection setup plus a deliberately slow
   * cost-12 bcrypt comparison regularly exceeds it. Raising the floor here
   * beats scattering per-assertion timeouts, which hide the reason.
   */
  expect: { timeout: 15_000 },

  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },

  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],

  webServer: {
    command: "pnpm build && pnpm start",
    url: BASE_URL,
    reuseExistingServer: process.env.CI !== "true",
    timeout: 180_000,
  },
});
