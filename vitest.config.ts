import { defineConfig } from "vitest/config";

// Root-level vitest config.
// Individual packages have their own vitest.config.ts; this file
// allows running `vitest run` from the repo root when not using turbo.
export default defineConfig({
  test: {
    globals: false,
    environment: "node",
  },
});
