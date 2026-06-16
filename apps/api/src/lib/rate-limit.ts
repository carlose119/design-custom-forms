import type { Redis } from "ioredis";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

export interface RateLimiter {
  /**
   * Increment the counter for an IP under a given namespace.
   *
   * @param ip         - Client IP address
   * @param namespace  - Key namespace (e.g. "auth", "submit")
   * @param limit      - Maximum attempts allowed
   * @param windowMs   - Window duration in milliseconds
   */
  check(
    ip: string,
    namespace: string,
    limit: number,
    windowMs: number
  ): Promise<RateLimitResult>;
}

/**
 * Create a Redis-backed rate limiter using the INCR + EXPIRE pattern.
 *
 * Key format: rate-limit:{namespace}:{ip}
 * The first INCR within a window sets the TTL; subsequent calls within the
 * same window do not reset it (because EXPIRE is only called when count === 1).
 */
export function createRateLimiter(redis: Redis): RateLimiter {
  return {
    async check(ip, namespace, limit, windowMs): Promise<RateLimitResult> {
      const key = `rate-limit:${namespace}:${ip}`;
      const count = await redis.incr(key);

      // Set TTL only on first increment to avoid sliding-window behaviour
      if (count === 1) {
        await redis.expire(key, Math.ceil(windowMs / 1000));
      }

      const allowed = count <= limit;
      const remaining = Math.max(0, limit - count);

      return { allowed, remaining };
    },
  };
}
