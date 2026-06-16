import { cookies } from "next/headers";
import { redirect } from "next/navigation";

/**
 * Session utilities for Next.js server components.
 *
 * Reads the Lucia session cookie server-side.
 * Apps/web never validates the session itself — it reads the cookie value and
 * includes it in requests to apps/api, which does the actual validation.
 */

const SESSION_COOKIE_NAME = "auth_session";

/**
 * Get the session cookie value for use in server-to-API requests.
 * Returns null if not present.
 */
export async function getSessionCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

/**
 * Require an authenticated session.
 * If no session cookie is present, redirects to /login.
 * Returns the session cookie value.
 */
export async function requireSession(): Promise<string> {
  const session = await getSessionCookie();
  if (!session) {
    redirect("/login");
  }
  return session;
}
