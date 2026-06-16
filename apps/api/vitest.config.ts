import { defineConfig } from "vitest/config";
import { resolve } from "path";

export default defineConfig({
  resolve: {
    alias: {
      // Point Vitest directly at the TypeScript source for workspace packages.
      // This avoids the CJS/ESM mismatch from @repo/db's "require"-only exports.
      "@repo/db": resolve(__dirname, "../../packages/db/src/index.ts"),
      "@repo/types": resolve(__dirname, "../../packages/types/src/index.ts"),
    },
  },
  test: {
    globals: false,
    environment: "node",
    include: ["__tests__/**/*.test.ts", "src/**/*.test.ts"],
  },
});
