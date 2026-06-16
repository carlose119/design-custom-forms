import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";
import type { RateLimiter } from "../src/lib/rate-limit.js";

/**
 * Integration tests for POST /auth/logout.
 */

const allowAll: RateLimiter = { check: async () => ({ allowed: true, remaining: 4 }) };

function makeApp(invalidateSession: ReturnType<typeof vi.fn>) {
  const mockAuthRepo = {
    findUserByEmail: vi.fn(async () => undefined),
    createUser: vi.fn(async () => ({ id: "id" })),
    createToken: vi.fn(async () => ({ rawToken: "tok" })),
    findUserById: vi.fn(async () => undefined),
    markTokenUsed: vi.fn(async () => {}),
    confirmEmail: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    deleteAllSessions: vi.fn(async () => {}),
    findToken: vi.fn(async () => undefined),
  };
  const mockMailer = { sendConfirmation: vi.fn(), sendReset: vi.fn() };
  const mockLucia = {
    createSession: vi.fn(async () => ({ id: "sid" })),
    createSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "v",
      attributes: {},
    })),
    invalidateSession,
    validateSession: vi.fn(async () => ({ session: null, user: null })),
    sessionCookieName: "auth_session",
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: { maxAge: 0 },
    })),
  };

  return createApp({
    authRepo: mockAuthRepo as any,
    mailer: mockMailer as any,
    lucia: mockLucia as any,
    rateLimiter: allowAll,
  });
}

describe("POST /auth/logout", () => {
  it("returns 401 when no session cookie is present", async () => {
    const app = makeApp(vi.fn(async () => {}));
    const res = await app.request("/auth/logout", { method: "POST" });

    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 204 and invalidates the session when a valid cookie is present", async () => {
    const invalidateFn = vi.fn(async () => {});
    const app = makeApp(invalidateFn);

    const res = await app.request("/auth/logout", {
      method: "POST",
      headers: { Cookie: "auth_session=valid-session-id" },
    });

    expect(res.status).toBe(204);
    expect(invalidateFn).toHaveBeenCalledWith("valid-session-id");
  });

  it("clears the session cookie on logout", async () => {
    const app = makeApp(vi.fn(async () => {}));

    const res = await app.request("/auth/logout", {
      method: "POST",
      headers: { Cookie: "auth_session=some-session-id" },
    });

    expect(res.status).toBe(204);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("auth_session=");
    expect(cookie).toContain("Max-Age=0");
  });
});
