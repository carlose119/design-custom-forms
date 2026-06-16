import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import { AppError } from "../lib/errors.js";
import type { AuthService } from "../services/auth-service.js";
import type { RateLimiter } from "../lib/rate-limit.js";
import type { AppLucia } from "../lib/lucia.js";

/**
 * Auth routes — POST /auth/register, /auth/register/confirm, /auth/login,
 * /auth/logout, /auth/reset-password, /auth/reset-password/confirm
 *
 * Dependencies are injected so routes are testable without real infrastructure.
 */
export function createAuthRouter(deps: {
  authService: AuthService;
  rateLimiter: RateLimiter;
  lucia: AppLucia;
}) {
  const { authService, rateLimiter, lucia } = deps;
  const router = new Hono();

  // ── POST /auth/register ───────────────────────────────────────────────────
  router.post("/register", async (c) => {
    // Rate limit registration attempts per IP
    const ip = c.req.header("x-forwarded-for") ?? c.req.raw.headers.get("x-real-ip") ?? "unknown";
    const rl = await rateLimiter.check(ip, "auth", 5, 15 * 60 * 1000);
    if (!rl.allowed) throw AppError.rateLimited();

    const body = await c.req.json();
    const { userId, sessionCookie } = await authService.register(body);

    c.header(
      "Set-Cookie",
      `${sessionCookie.name}=${sessionCookie.value}; HttpOnly; SameSite=Lax; Path=/`
    );
    return c.json({ userId }, 201);
  });

  // ── POST /auth/register/confirm ───────────────────────────────────────────
  router.post("/register/confirm", async (c) => {
    const body = await c.req.json();
    const result = await authService.confirmEmail(body);
    return c.json(result, 200);
  });

  // ── POST /auth/login ──────────────────────────────────────────────────────
  router.post("/login", async (c) => {
    const ip = c.req.header("x-forwarded-for") ?? c.req.raw.headers.get("x-real-ip") ?? "unknown";
    const rl = await rateLimiter.check(ip, "auth", 5, 15 * 60 * 1000);
    if (!rl.allowed) throw AppError.rateLimited();

    const body = await c.req.json();
    const { userId, sessionCookie } = await authService.login(body);

    c.header(
      "Set-Cookie",
      `${sessionCookie.name}=${sessionCookie.value}; HttpOnly; SameSite=Lax; Path=/`
    );
    return c.json({ userId }, 200);
  });

  // ── POST /auth/logout ─────────────────────────────────────────────────────
  router.post("/logout", async (c) => {
    const sessionId = getCookie(c, lucia.sessionCookieName ?? "auth_session");
    if (!sessionId) {
      throw AppError.unauthenticated();
    }

    await authService.logout(sessionId);

    // Clear the session cookie and return 204 (no body)
    return new Response(null, {
      status: 204,
      headers: {
        "Set-Cookie": "auth_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
      },
    });
  });

  // ── POST /auth/reset-password ─────────────────────────────────────────────
  router.post("/reset-password", async (c) => {
    const ip = c.req.header("x-forwarded-for") ?? c.req.raw.headers.get("x-real-ip") ?? "unknown";
    const rl = await rateLimiter.check(ip, "auth", 5, 15 * 60 * 1000);
    if (!rl.allowed) throw AppError.rateLimited();

    const body = await c.req.json();
    await authService.requestReset(body);
    return c.json({ requested: true }, 202);
  });

  // ── POST /auth/reset-password/confirm ─────────────────────────────────────
  router.post("/reset-password/confirm", async (c) => {
    const body = await c.req.json();
    const result = await authService.confirmReset(body);
    return c.json(result, 200);
  });

  return router;
}
