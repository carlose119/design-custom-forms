import type { Context, Next } from "hono";

/**
 * Security headers middleware for API responses.
 *
 * Applied globally in app.ts so every response carries the baseline headers.
 * CORS is strict — only the known web origin is permitted.
 */
export async function securityMiddleware(c: Context, next: Next): Promise<void | Response> {
  const webOrigin = process.env["WEB_ORIGIN"] ?? "http://localhost:3000";
  const origin = c.req.header("origin");
  const isAllowedOrigin = origin === webOrigin;

  // Preflight requests never reach a route handler (no route defines OPTIONS),
  // so they must be answered here with a 2xx status before next() runs —
  // otherwise the browser sees the eventual 404 and fails the CORS check.
  if (c.req.method === "OPTIONS") {
    if (isAllowedOrigin) {
      c.res.headers.set("Access-Control-Allow-Origin", webOrigin);
      c.res.headers.set("Access-Control-Allow-Credentials", "true");
      c.res.headers.set(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, Cookie"
      );
      c.res.headers.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, DELETE, OPTIONS"
      );
    }
    return c.body(null, 204);
  }

  await next();

  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("X-Frame-Options", "DENY");
  c.res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  c.res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  c.res.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");

  // CORS — strict: only allow the web app origin, no wildcard
  if (isAllowedOrigin) {
    c.res.headers.set("Access-Control-Allow-Origin", webOrigin);
    c.res.headers.set("Access-Control-Allow-Credentials", "true");
    c.res.headers.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, Cookie"
    );
    c.res.headers.set(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, DELETE, OPTIONS"
    );
  }
}
