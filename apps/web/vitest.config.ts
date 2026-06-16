import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    // Web unit tests will be added in later slices.
    // Playwright E2E is configured separately (playwright.config.ts).
    include: ["__tests__/**/*.test.ts", "__tests__/**/*.test.tsx"],
  },
});
