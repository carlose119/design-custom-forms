import { Lucia, TimeSpan } from "lucia";
import type { DbClient } from "@repo/db";
import { createLuciaAdapter } from "@repo/db";

// Lucia v3's session cookie is httpOnly unconditionally (not configurable
// via SessionCookieAttributesOptions) — only these attributes are typed.
declare module "lucia" {
  interface Register {
    DatabaseUserAttributes: {
      email: string;
      email_confirmed_at: Date | null;
    };
  }
}

/**
 * Create a Lucia v3 instance bound to the provided Drizzle MySQL client.
 *
 * Session config (D1):
 * - Cookie: httpOnly (Lucia default, not configurable), sameSite=lax, secure in production
 * - Expiry: 7 days
 * - Lucia manages session renewal automatically
 */
export function createLucia(db: DbClient) {
  const adapter = createLuciaAdapter(db);

  const lucia = new Lucia(adapter, {
    sessionExpiresIn: new TimeSpan(7, "d"),
    sessionCookie: {
      name: "auth_session",
      attributes: {
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
      },
    },
    getUserAttributes(attrs) {
      return {
        email: attrs.email,
        emailConfirmedAt: attrs.email_confirmed_at,
      };
    },
  });

  return lucia;
}

export type AppLucia = ReturnType<typeof createLucia>;
