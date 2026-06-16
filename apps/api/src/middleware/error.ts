import type { Context } from "hono";
import { AppError } from "../lib/errors.js";

/**
 * onError handler for Hono.
 *
 * Used via: app.onError(onError)
 *
 * Catches AppError → maps to standard error envelope { error: { code, message } }.
 * Catches unknown errors → 500 INTERNAL with a generic message (no stack leak).
 */
export function onError(err: Error, c: Context): Response {
  if (err instanceof AppError) {
    return c.json(
      { error: { code: err.code, message: err.message } },
      err.status as any
    );
  }

  // Unknown error — log for ops, never expose details to the client
  console.error("[error-handler] Unhandled error:", err);
  return c.json(
    { error: { code: "INTERNAL", message: "An internal error occurred" } },
    500
  );
}
