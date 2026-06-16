import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { AppError } from "../lib/errors.js";
import { asOwnerId } from "@repo/db";
import type { OwnerId } from "@repo/db";
import type { AppLucia } from "../lib/lucia.js";

/**
 * AuthedEnv — Hono generic for routers mounted behind requireAuth.
 * Lets `c.get("ownerId")` resolve to the branded OwnerId type instead of
 * `unknown`/`never`. Import into every router that reads ownerId from c.
 */
export interface AuthedEnv {
  Variables: {
    ownerId: OwnerId;
    sessionId: string;
  };
}

/**
 * requireAuth — session validation middleware (D1).
 *
 * Reads the Lucia session cookie, validates it, and attaches an OwnerId to
 * the Hono context. If the session is invalid or missing, returns 401.
 *
 * `asOwnerId()` is called ONLY here — it is the single point where a
 * validated session userId is cast to the branded OwnerId type (C1/C2).
 *
 * Usage in routes:
 *   router.use("*", requireAuth(lucia));
 *   const ownerId = c.get("ownerId"); // OwnerId
 */
export function requireAuth(lucia: AppLucia) {
  return async function authMiddleware(
    c: Context<AuthedEnv>,
    next: Next
  ): Promise<void | Response> {
    const sessionCookieName = lucia.sessionCookieName ?? "auth_session";
    const sessionId = getCookie(c, sessionCookieName);

    if (!sessionId) {
      return c.json(
        { error: { code: "UNAUTHENTICATED", message: "Authentication required" } },
        401
      );
    }

    const { session, user } = await lucia.validateSession(sessionId);

    if (!session || !user) {
      // Clear stale cookie
      c.header(
        "Set-Cookie",
        `${sessionCookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
      );
      return c.json(
        { error: { code: "UNAUTHENTICATED", message: "Session expired or invalid" } },
        401
      );
    }

    // Cast validated session userId to branded OwnerId — ONLY place this is done
    c.set("ownerId", asOwnerId(user.id));
    c.set("sessionId", session.id);

    await next();
  };
}
