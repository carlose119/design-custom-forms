import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcrypt";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";
import type { RateLimiter } from "../src/lib/rate-limit.js";

/**
 * Integration tests for POST /auth/login.
 */

const BCRYPT_COST = 12;

// Pre-hash a known password so tests don't depend on bcrypt timing each run
let confirmedUserHash: string;
let unconfirmedUserHash: string;

const userStore = new Map<string, any>();

function makeMockAuthRepo() {
  return {
    findUserByEmail: vi.fn(async (email: string) => userStore.get(email)),
    createUser: vi.fn(async () => ({ id: "new-id" })),
    createToken: vi.fn(async () => ({ rawToken: "token" })),
    findUserById: vi.fn(async () => undefined),
    markTokenUsed: vi.fn(async () => {}),
    confirmEmail: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    deleteAllSessions: vi.fn(async () => {}),
    findToken: vi.fn(async () => undefined),
  };
}

function makeMockMailer() {
  return {
    sendConfirmation: vi.fn(async () => {}),
    sendReset: vi.fn(async () => {}),
  };
}

function makeMockLucia() {
  return {
    createSession: vi.fn(async () => ({ id: "session-id" })),
    createSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "mock-cookie-value",
      attributes: { httpOnly: true, sameSite: "lax" as const, path: "/" },
    })),
    invalidateSession: vi.fn(async () => {}),
    validateSession: vi.fn(async () => ({ session: null, user: null })),
    sessionCookieName: "auth_session",
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: { httpOnly: true, maxAge: 0, path: "/" },
    })),
  };
}

const allowAllRateLimiter: RateLimiter = {
  check: async () => ({ allowed: true, remaining: 4 }),
};

let app: Hono;
let mockAuthRepo: ReturnType<typeof makeMockAuthRepo>;
let mockMailer: ReturnType<typeof makeMockMailer>;
let mockLucia: ReturnType<typeof makeMockLucia>;

// Hash passwords once before all tests
beforeEach(async () => {
  if (!confirmedUserHash) {
    confirmedUserHash = await bcrypt.hash("Password1", BCRYPT_COST);
    unconfirmedUserHash = await bcrypt.hash("Password1", BCRYPT_COST);
  }

  userStore.clear();
  userStore.set("confirmed@example.com", {
    id: "confirmed-user-id",
    email: "confirmed@example.com",
    passwordHash: confirmedUserHash,
    emailConfirmedAt: new Date("2026-01-01"),
    createdAt: new Date(),
  });
  userStore.set("unconfirmed@example.com", {
    id: "unconfirmed-user-id",
    email: "unconfirmed@example.com",
    passwordHash: unconfirmedUserHash,
    emailConfirmedAt: null,
    createdAt: new Date(),
  });

  mockAuthRepo = makeMockAuthRepo();
  mockMailer = makeMockMailer();
  mockLucia = makeMockLucia();

  app = createApp({
    authRepo: mockAuthRepo as any,
    mailer: mockMailer,
    lucia: mockLucia as any,
    rateLimiter: allowAllRateLimiter,
  });
});

describe("POST /auth/login", () => {
  it("returns 200 and userId with session cookie on valid credentials", async () => {
    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "confirmed@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toHaveProperty("userId", "confirmed-user-id");
    expect(res.headers.get("set-cookie")).toContain("auth_session");
  });

  it("returns 401 on wrong password", async () => {
    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "confirmed@example.com", password: "WrongPassword1" }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("returns 401 when user does not exist", async () => {
    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("returns 403 EMAIL_NOT_CONFIRMED before email confirmation", async () => {
    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "unconfirmed@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("EMAIL_NOT_CONFIRMED");
  });

  it("returns 429 when rate limit is exceeded", async () => {
    const blockRateLimiter: RateLimiter = {
      check: async () => ({ allowed: false, remaining: 0 }),
    };

    const blockedApp = createApp({
      authRepo: mockAuthRepo as any,
      mailer: mockMailer,
      lucia: mockLucia as any,
      rateLimiter: blockRateLimiter,
    });

    const res = await blockedApp.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "confirmed@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(429);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("RATE_LIMITED");
  });

  it("returns 400 when body is invalid", async () => {
    const res = await app.request("/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-valid", password: "" }),
    });

    expect(res.status).toBe(400);
  });
});
