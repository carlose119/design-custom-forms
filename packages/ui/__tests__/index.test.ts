import { describe, it, expect } from "vitest";

describe("@repo/ui — barrel export", () => {
  it("src/index.ts is an importable module (object or namespace)", async () => {
    // Dynamic import avoids React/DOM peer dep issues in a node test environment.
    // We just verify the module loads without throwing.
    const mod = await import("../src/index.js");
    expect(typeof mod).toBe("object");
  });
});
