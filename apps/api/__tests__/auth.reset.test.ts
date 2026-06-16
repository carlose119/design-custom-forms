import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";
import type { RateLimiter } from "../src/lib/rate-limit.js";

/**
 * Integration tests for password reset flow:
 * - POST /auth/reset-password (request)
 * - POST /auth/reset-password/confirm
 */

const allowAll: RateLimiter = { check: async () => ({ allowed: true, remaining: 4 }) };

// In-memory token store for tests
interface TokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  purpose: "email_confirm" | "password_reset";
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const tokenStore = new Map<string, TokenRow>(); // keyed by rawToken hex

function makeDeps(overrides: Partial<{
  findToken: (raw: string) => Promise<TokenRow | undefined>;
  markTokenUsed: () => Promise<void>;
}> = {}) {
  const mockAuthRepo = {
    findUserByEmail: vi.fn(async (email: string) => {
      if (email === "exists@example.com") {
        return {
          id: "user-id",
          email,
          passwordHash: "$2b$12$abc",
          emailConfirmedAt: new Date("2026-01-01"),
          createdAt: new Date(),
        };
      }
      return undefined;
    }),
    createUser: vi.fn(async () => ({ id: "id" })),
    createToken: vi.fn(async () => {
      const rawToken = "valid-reset-token-hex-string-64chars";
      tokenStore.set(rawToken, {
        id: "token-id",
        userId: "user-id",
        tokenHash: "sha256-of-token",
        purpose: "password_reset",
        expiresAt: new Date(Date.now() + 3600_000),
        usedAt: null,
        createdAt: new Date(),
      });
      return { rawToken };
    }),
    findUserById: vi.fn(async () => undefined),
    markTokenUsed: overrides.markTokenUsed
      ? vi.fn(overrides.markTokenUsed)
      : vi.fn(async (id: string) => {
          for (const [, row] of tokenStore) {
            if (row.id === id) {
              row.usedAt = new Date();
            }
          }
        }),
    confirmEmail: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    deleteAllSessions: vi.fn(async () => {}),
    findToken:
      overrides.findToken
        ? vi.fn(overrides.findToken)
        : vi.fn(async (rawToken: string) => tokenStore.get(rawToken)),
  };

  const mockMailer = {
    sendConfirmation: vi.fn(async () => {}),
    sendReset: vi.fn(async () => {}),
  };

  const mockLucia = {
    createSession: vi.fn(async () => ({ id: "sid" })),
    createSessionCookie: vi.fn(() => ({ name: "auth_session", value: "v", attributes: {} })),
    invalidateSession: vi.fn(async () => {}),
    validateSession: vi.fn(async () => ({ session: null, user: null })),
    sessionCookieName: "auth_session",
    createBlankSessionCookie: vi.fn(() => ({ name: "auth_session", value: "", attributes: {} })),
  };

  const app = createApp({
    authRepo: mockAuthRepo as any,
    mailer: mockMailer as any,
    lucia: mockLucia as any,
    rateLimiter: allowAll,
  });

  return { app, mockAuthRepo, mockMailer, mockLucia };
}

beforeEach(() => {
  tokenStore.clear();
});

// ── Request reset ─────────────────────────────────────────────────────────────

describe("POST /auth/reset-password", () => {
  it("returns 202 when email exists and is confirmed", async () => {
    const { app, mockMailer } = makeDeps();
    const res = await app.request("/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "exists@example.com" }),
    });

    expect(res.status).toBe(202);
    // Give fire-and-forget time to resolve
    await new Promise((r) => setTimeout(r, 20));
    expect(mockMailer.sendReset).toHaveBeenCalled();
  });

  it("returns 202 even when email does not exist (no enumeration)", async () => {
    const { app, mockMailer } = makeDeps();
    const res = await app.request("/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com" }),
    });

    expect(res.status).toBe(202);
    // No email should be sent
    await new Promise((r) => setTimeout(r, 20));
    expect(mockMailer.sendReset).not.toHaveBeenCalled();
  });
});

// ── Confirm reset ─────────────────────────────────────────────────────────────

describe("POST /auth/reset-password/confirm", () => {
  it("returns 200 on valid token and new password", async () => {
    const { app, mockAuthRepo } = makeDeps();

    // Set up a valid token in the store
    const rawToken = "valid-reset-token-hex-string-64chars";
    tokenStore.set(rawToken, {
      id: "token-id",
      userId: "user-id",
      tokenHash: "sha256-of-token",
      purpose: "password_reset",
      expiresAt: new Date(Date.now() + 3600_000),
      usedAt: null,
      createdAt: new Date(),
    });

    const res = await app.request("/auth/reset-password/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toHaveProperty("reset", true);
    expect(mockAuthRepo.updatePassword).toHaveBeenCalled();
    expect(mockAuthRepo.deleteAllSessions).toHaveBeenCalledWith("user-id");
  });

  it("returns 410 on expired token", async () => {
    const rawToken = "expired-token";
    const expiredTokenStore = new Map<string, TokenRow>([
      [rawToken, {
        id: "exp-id",
        userId: "user-id",
        tokenHash: "h",
        purpose: "password_reset",
        expiresAt: new Date(Date.now() - 1000), // in the past
        usedAt: null,
        createdAt: new Date(),
      }],
    ]);

    const { app } = makeDeps({
      findToken: async (t: string) => expiredTokenStore.get(t),
    });

    const res = await app.request("/auth/reset-password/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
    });

    expect(res.status).toBe(410);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("TOKEN_EXPIRED");
  });

  it("returns 400 when token has already been used", async () => {
    const rawToken = "used-token";
    const usedTokenStore = new Map<string, TokenRow>([
      [rawToken, {
        id: "used-id",
        userId: "user-id",
        tokenHash: "h",
        purpose: "password_reset",
        expiresAt: new Date(Date.now() + 3600_000),
        usedAt: new Date(), // already used
        createdAt: new Date(),
      }],
    ]);

    const { app } = makeDeps({
      findToken: async (t: string) => usedTokenStore.get(t),
    });

    const res = await app.request("/auth/reset-password/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("INVALID_TOKEN");
  });

  it("returns 400 when token is invalid (not found)", async () => {
    const { app } = makeDeps({
      findToken: async () => undefined,
    });

    const res = await app.request("/auth/reset-password/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "nonexistent-token", password: "NewPassword1" }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("INVALID_TOKEN");
  });

  it("invalidates all prior sessions after successful reset", async () => {
    const rawToken = "valid-tok";
    tokenStore.set(rawToken, {
      id: "t-id",
      userId: "user-id-2",
      tokenHash: "h",
      purpose: "password_reset",
      expiresAt: new Date(Date.now() + 3600_000),
      usedAt: null,
      createdAt: new Date(),
    });

    const { app, mockAuthRepo } = makeDeps();

    await app.request("/auth/reset-password/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: rawToken, password: "NewPassword1" }),
    });

    expect(mockAuthRepo.deleteAllSessions).toHaveBeenCalledWith("user-id-2");
  });
});
