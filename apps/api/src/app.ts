import { Hono } from "hono";
import { onError } from "./middleware/error.js";
import { securityMiddleware } from "./middleware/security.js";
import { createAuthRouter } from "./routes/auth.js";
import { createFormsRouter } from "./routes/forms.js";
import { createFieldsRouter } from "./routes/fields.js";
import { createPublicRouter } from "./routes/public.js";
import { createResponsesRouter } from "./routes/responses.js";
import { createExportRouter } from "./routes/export.js";
import { createAuthService } from "./services/auth-service.js";
import { createRateLimiter } from "./lib/rate-limit.js";
import type { AuthRepo, WithOwner, DbClient } from "@repo/db";
import type { Mailer } from "./lib/mailer.js";
import type { AppLucia } from "./lib/lucia.js";
import type { RateLimiter } from "./lib/rate-limit.js";
import type { PublicFormRepo } from "./routes/public.js";
import type { ResponseRepo, ExportRepo } from "@repo/db";

/**
 * AppDeps — all injectable runtime dependencies.
 *
 * Providing these in the factory allows tests to substitute mocks without
 * importing real DB / Redis / Lucia instances.
 */
export interface AppDeps {
  authRepo: AuthRepo;
  mailer: Mailer;
  lucia: AppLucia;
  rateLimiter?: RateLimiter;
  /** Drizzle DB client — required for form/field routes in production */
  db?: DbClient;
  /** withOwner factory — injectable for testing without a real DB */
  withOwner?: WithOwner;
  /** Public form repo — no auth required (injectable for testing) */
  publicRepo?: PublicFormRepo;
  /** Response repo — for storing form submissions (injectable for testing) */
  responseRepo?: ResponseRepo;
  /** Export repo — for XLSX export of all responses (injectable for testing) */
  exportRepo?: ExportRepo;
}

/**
 * createApp — Hono application factory.
 *
 * Separated from the entry point (index.ts) so it can be imported in tests
 * without binding to a port or connecting to external services.
 */
export function createApp(deps?: AppDeps) {
  const app = new Hono();

  // ── Error handler (catches thrown AppError and unknown errors) ────────────
  app.onError(onError);

  // ── Global middleware ──────────────────────────────────────────────────────
  app.use("*", securityMiddleware);

  // ── Health check ───────────────────────────────────────────────────────────
  app.get("/health", (c) => {
    return c.json({ status: "ok" }, 200);
  });

  // ── Auth routes (mounted only when deps are provided) ──────────────────────
  if (deps) {
    const { authRepo, mailer, lucia } = deps;

    // Allow injecting a custom rate limiter (e.g., mock in tests)
    const rateLimiter: RateLimiter = deps.rateLimiter ?? {
      check: async () => ({ allowed: true, remaining: 999 }),
    };

    const authService = createAuthService({ authRepo, mailer, lucia });
    const authRouter = createAuthRouter({ authService, rateLimiter, lucia });

    app.route("/auth", authRouter);

    // ── Form + field routes (require withOwner to be provided) ────────────
    if (deps.withOwner) {
      const withOwner = deps.withOwner;
      // db is nullable in tests (mock withOwner ignores it)
      const db = deps.db ?? ({} as DbClient);

      const formsRouter = createFormsRouter({
        lucia,
        db,
        withOwner,
        responseRepo: deps.responseRepo,
      });
      const fieldsRouter = createFieldsRouter({ lucia, db, withOwner });

      app.route("/forms", formsRouter);
      // Fields are nested under /forms/:formId/fields
      // Hono requires the param name to match what the child router reads
      app.route("/forms/:formId/fields", fieldsRouter);

      // Responses are nested under /forms/:formId/responses
      if (deps.responseRepo) {
        const responseRepo = deps.responseRepo;
        const responsesRouter = createResponsesRouter({
          lucia,
          db,
          withOwner,
          responseRepo,
        });
        app.route("/forms/:formId/responses", responsesRouter);
      }

      // XLSX export: GET /forms/:formId/export
      if (deps.exportRepo) {
        const exportRepo = deps.exportRepo;
        const exportRouter = createExportRouter({
          lucia,
          db,
          withOwner,
          exportRepo,
        });
        app.route("/forms/:formId/export", exportRouter);
      }
    }
  }

  // ── Public routes (no auth middleware) ────────────────────────────────────
  // Mounted unconditionally so unauthenticated GET /public/forms/:slug works
  // even when no deps are provided. Deps default to no-op fallbacks when absent.
  if (deps?.publicRepo && deps?.responseRepo) {
    const publicRouter = createPublicRouter({
      db: deps.db ?? ({} as DbClient),
      publicRepo: deps.publicRepo,
      responseRepo: deps.responseRepo,
    });
    app.route("/public", publicRouter);
  }

  return app;
}
