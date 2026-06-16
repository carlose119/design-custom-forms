import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Unit test for the rate-limit helper.
 * Redis is mocked — we never hit a real server.
 */

// Mock ioredis before importing the module under test
vi.mock("ioredis", () => {
  const store = new Map<string, number>();
  const ttls = new Map<string, number>();

  const MockRedis = vi.fn().mockImplementation(() => ({
    incr: vi.fn(async (key: string) => {
      const val = (store.get(key) ?? 0) + 1;
      store.set(key, val);
      return val;
    }),
    expire: vi.fn(async (key: string, seconds: number) => {
      ttls.set(key, seconds);
      return 1;
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
      ttls.delete(key);
      return 1;
    }),
    get: vi.fn(async (key: string) => {
      return store.get(key)?.toString() ?? null;
    }),
    quit: vi.fn(async () => "OK"),
    _store: store,
    _ttls: ttls,
  }));

  return { default: MockRedis };
});

describe("checkRateLimit (unit, Redis mocked)", () => {
  beforeEach(async () => {
    // Reset modules between tests so the store is fresh
    vi.resetModules();
  });

  it("allows requests below the limit", async () => {
    const { createRateLimiter } = await import("../src/lib/rate-limit.js");
    const redis = (await import("ioredis")).default;
    const instance = new (redis as any)();
    const limiter = createRateLimiter(instance);

    const result = await limiter.check("127.0.0.1", "auth", 5, 15 * 60 * 1000);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it("blocks when limit is exceeded", async () => {
    const { createRateLimiter } = await import("../src/lib/rate-limit.js");
    const redis = (await import("ioredis")).default;
    const instance = new (redis as any)();
    const limiter = createRateLimiter(instance);

    // Exhaust the limit
    for (let i = 0; i < 5; i++) {
      await limiter.check("10.0.0.1", "auth", 5, 15 * 60 * 1000);
    }
    // 6th attempt should be blocked
    const result = await limiter.check("10.0.0.1", "auth", 5, 15 * 60 * 1000);
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("uses different keys for different IPs", async () => {
    const { createRateLimiter } = await import("../src/lib/rate-limit.js");
    const redis = (await import("ioredis")).default;
    const instance = new (redis as any)();
    const limiter = createRateLimiter(instance);

    // Exhaust IP A
    for (let i = 0; i < 5; i++) {
      await limiter.check("192.168.1.1", "auth", 5, 15 * 60 * 1000);
    }
    // IP B should still be allowed
    const result = await limiter.check("192.168.1.2", "auth", 5, 15 * 60 * 1000);
    expect(result.allowed).toBe(true);
  });

  it("key format is rate-limit:{namespace}:{ip}", async () => {
    const { createRateLimiter } = await import("../src/lib/rate-limit.js");
    const redis = (await import("ioredis")).default;
    const instance = new (redis as any)();
    const limiter = createRateLimiter(instance);

    await limiter.check("1.2.3.4", "auth", 5, 15 * 60 * 1000);
    // The mock's incr should have been called with the right key
    expect(instance.incr).toHaveBeenCalledWith("rate-limit:auth:1.2.3.4");
  });
});
