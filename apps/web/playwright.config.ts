import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright configuration for form-builder E2E tests.
 * Tests mock the API — no real backend required in CI.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 2 : 0,
  workers: 1,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: process.env["PLAYWRIGHT_BASE_URL"] ?? "http://localhost:3000",
    trace: "on-first-retry",
    // The tests mock the API — set baseURL for next.js app
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // No webServer — tests are run against a separately started dev server
  // or with mocked routes. CI runs unit-only; E2E run via `npx playwright test`.
});
