import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";
import type { RateLimiter } from "../src/lib/rate-limit.js";

/**
 * Integration tests for POST /auth/register.
 *
 * The DB, Lucia, and Mailer are all mocked so no external services
 * are required. We test the HTTP contract.
 */

// ── Mock dependencies ─────────────────────────────────────────────────────────

const userStore = new Map<string, { id: string; email: string; passwordHash: string }>();

function makeMockAuthRepo() {
  return {
    findUserByEmail: vi.fn(async (email: string) => userStore.get(email)),
    createUser: vi.fn(async (input: { email: string; passwordHash: string }) => {
      const id = `user-${Date.now()}`;
      userStore.set(input.email, { id, ...input });
      return { id };
    }),
    createToken: vi.fn(async () => ({ rawToken: "fake-confirm-token" })),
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

const blockAllRateLimiter: RateLimiter = {
  check: async () => ({ allowed: false, remaining: 0 }),
};

// ── Test setup ────────────────────────────────────────────────────────────────

let app: Hono;
let mockAuthRepo: ReturnType<typeof makeMockAuthRepo>;
let mockMailer: ReturnType<typeof makeMockMailer>;
let mockLucia: ReturnType<typeof makeMockLucia>;

beforeEach(() => {
  userStore.clear();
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

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /auth/register", () => {
  it("returns 201 and userId on valid registration", async () => {
    const res = await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "new@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body).toHaveProperty("userId");
    expect(typeof body.userId).toBe("string");
  });

  it("sends a confirmation email (fire-and-forget)", async () => {
    // Wait a tick for fire-and-forget to resolve
    await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "new2@example.com", password: "Password1" }),
    });
    // Give async fire-and-forget time to run
    await new Promise((r) => setTimeout(r, 20));

    expect(mockMailer.sendConfirmation).toHaveBeenCalledWith(
      "new2@example.com",
      "fake-confirm-token"
    );
  });

  it("hashes the password with bcrypt cost 12 (hash starts with $2b$12$)", async () => {
    await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "hash@example.com", password: "Password1" }),
    });

    const [call] = mockAuthRepo.createUser.mock.calls;
    expect(call).toBeDefined();
    const hash = (call as any)[0].passwordHash as string;
    expect(hash).toMatch(/^\$2[ab]\$12\$/);
  });

  it("returns 409 when email is already taken", async () => {
    userStore.set("taken@example.com", {
      id: "existing-id",
      email: "taken@example.com",
      passwordHash: "$2b$12$abc",
    });

    const res = await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "taken@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("EMAIL_TAKEN");
  });

  it("returns 400 when password is too short (< 8 chars)", async () => {
    const res = await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "weak@example.com", password: "short" }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 400 when password has no number", async () => {
    const res = await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nonumber@example.com", password: "NoNumberHere" }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 400 when email is malformed", async () => {
    const res = await app.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email", password: "Password1" }),
    });

    expect(res.status).toBe(400);
  });

  it("returns 429 when rate limit is exceeded", async () => {
    const blockedApp = createApp({
      authRepo: mockAuthRepo as any,
      mailer: mockMailer,
      lucia: mockLucia as any,
      rateLimiter: blockAllRateLimiter,
    });

    const res = await blockedApp.request("/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "rate@example.com", password: "Password1" }),
    });

    expect(res.status).toBe(429);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("RATE_LIMITED");
  });
});
