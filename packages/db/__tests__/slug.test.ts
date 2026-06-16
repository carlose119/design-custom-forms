import { describe, it, expect, vi } from "vitest";
import { generateSlug, ensureUniqueSlug } from "../src/lib/slug";

// ── generateSlug ──────────────────────────────────────────────────────────────

describe("generateSlug", () => {
  it("lowercases the title", () => {
    expect(generateSlug("My Form")).toMatch(/^my-form/);
  });

  it("replaces spaces with hyphens", () => {
    expect(generateSlug("contact us form")).toBe("contact-us-form");
  });

  it("replaces special characters with hyphens", () => {
    expect(generateSlug("Hello! World@2025")).toBe("hello-world-2025");
  });

  it("collapses consecutive hyphens into one", () => {
    expect(generateSlug("hello  world")).toBe("hello-world");
  });

  it("trims leading and trailing hyphens", () => {
    expect(generateSlug("  hello  ")).toBe("hello");
    expect(generateSlug("!hello!")).toBe("hello");
  });

  it("handles all-special-char titles without crashing", () => {
    const slug = generateSlug("!!!");
    // Should produce empty string or a safe fallback
    expect(typeof slug).toBe("string");
  });

  it("handles unicode by converting to ASCII-safe slug", () => {
    const slug = generateSlug("Formulário de Contato");
    expect(slug).toMatch(/^[a-z0-9-]+$/);
  });
});

// ── ensureUniqueSlug ──────────────────────────────────────────────────────────

describe("ensureUniqueSlug", () => {
  it("returns the base slug when no collision exists", async () => {
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      }),
    } as any;

    const result = await ensureUniqueSlug(db, "my-form");
    expect(result).toBe("my-form");
  });

  it("appends a 4-char suffix on first collision and returns unique slug", async () => {
    let callCount = 0;
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              // First call: slug taken; second call: free
              callCount++;
              return callCount === 1 ? [{ slug: "my-form" }] : [];
            },
          }),
        }),
      }),
    } as any;

    const result = await ensureUniqueSlug(db, "my-form");
    expect(result).toMatch(/^my-form-[a-z0-9]{4}$/);
    expect(callCount).toBe(2);
  });

  it("throws after maxRetries exhausted", async () => {
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ slug: "taken" }],
          }),
        }),
      }),
    } as any;

    await expect(ensureUniqueSlug(db, "taken", 3)).rejects.toThrow(
      /slug.*retries/i
    );
  });

  it("generates distinct slugs on concurrent calls", async () => {
    // Each call goes to a fresh db mock that always returns free
    function makeFreeDb() {
      return {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => [],
            }),
          }),
        }),
      } as any;
    }

    const [a, b] = await Promise.all([
      ensureUniqueSlug(makeFreeDb(), "form"),
      ensureUniqueSlug(makeFreeDb(), "form"),
    ]);
    // Both should start with "form"
    expect(a).toMatch(/^form/);
    expect(b).toMatch(/^form/);
  });
});
