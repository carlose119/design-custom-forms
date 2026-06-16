import { Redis } from "ioredis";

const url = process.env["REDIS_URL"];
if (!url && process.env["NODE_ENV"] === "production") {
  throw new Error("REDIS_URL environment variable is required in production");
}

/**
 * Singleton Redis client.
 * Falls back to a default local URL when REDIS_URL is not set (dev/test).
 */
export const redis = new Redis(url ?? "redis://localhost:6379", {
  // Disable retrying in tests so failures surface immediately
  maxRetriesPerRequest: process.env["NODE_ENV"] === "test" ? 0 : 3,
  lazyConnect: true,
});
