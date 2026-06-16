import { describe, it, expect, vi } from "vitest";
import { Hono } from "hono";
import { requireAuth } from "../src/middleware/auth.js";
import { onError } from "../src/middleware/error.js";

/**
 * Unit tests for the requireAuth middleware.
 *
 * Tests the contract: no cookie → 401, valid session → sets ownerId on context.
 */

function buildApp(validateSession: ReturnType<typeof vi.fn>) {
  const mockLucia = {
    sessionCookieName: "auth_session",
    validateSession,
  };

  const app = new Hono();
  app.onError(onError);

  // A protected route that echoes ownerId if auth passes
  app.use("/protected", requireAuth(mockLucia as any));
  app.get("/protected", (c) => {
    const ownerId = c.get("ownerId") as string;
    return c.json({ ownerId });
  });

  return app;
}

describe("requireAuth middleware", () => {
  it("returns 401 when no cookie is present", async () => {
    const app = buildApp(vi.fn(async () => ({ session: null, user: null })));

    const res = await app.request("/protected", { method: "GET" });

    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("returns 401 when cookie is present but session is invalid", async () => {
    const app = buildApp(vi.fn(async () => ({ session: null, user: null })));

    const res = await app.request("/protected", {
      method: "GET",
      headers: { Cookie: "auth_session=expired-or-invalid" },
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("UNAUTHENTICATED");
  });

  it("passes through and sets ownerId when session is valid", async () => {
    const mockValidate = vi.fn(async () => ({
      session: { id: "session-123" },
      user: { id: "user-abc" },
    }));
    const app = buildApp(mockValidate);

    const res = await app.request("/protected", {
      method: "GET",
      headers: { Cookie: "auth_session=valid-session-id" },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    // ownerId should be the user id (from asOwnerId)
    expect(body.ownerId).toBe("user-abc");
  });

  it("calls validateSession with the cookie value", async () => {
    const mockValidate = vi.fn(async () => ({
      session: { id: "s1" },
      user: { id: "u1" },
    }));
    const app = buildApp(mockValidate);

    await app.request("/protected", {
      method: "GET",
      headers: { Cookie: "auth_session=the-session-id" },
    });

    expect(mockValidate).toHaveBeenCalledWith("the-session-id");
  });
});
