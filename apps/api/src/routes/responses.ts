import { Hono } from "hono";
import { AppError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import type { AuthedEnv } from "../middleware/auth.js";
import type { AppLucia } from "../lib/lucia.js";
import type { WithOwner, ResponseRepo } from "@repo/db";
import type { DbClient } from "@repo/db";

// ── Router factory ─────────────────────────────────────────────────────────────

export interface ResponsesRouterDeps {
  lucia: AppLucia;
  db: DbClient;
  withOwner: WithOwner;
  responseRepo: ResponseRepo;
}

/**
 * createResponsesRouter — authenticated response list and detail endpoints.
 *
 * All routes require authentication. Ownership is verified by checking that
 * the form belongs to the authenticated user before accessing its responses.
 *
 * GET /forms/:formId/responses
 *   - Returns paginated list of responses for a form owned by the current user
 *   - Query params: page (default 1), limit (default 20)
 *   - Returns: { data, total, page, limit }
 *
 * GET /forms/:formId/responses/:responseId
 *   - Returns full response with data rows sorted by field_position ASC
 *   - Returns: { response: ResponseWithData }
 */
export function createResponsesRouter({
  lucia,
  db,
  withOwner,
  responseRepo,
}: ResponsesRouterDeps) {
  const router = new Hono<AuthedEnv>();

  // Apply auth middleware to all routes in this router
  router.use("*", requireAuth(lucia));

  // ── GET /forms/:formId/responses ───────────────────────────────────────────
  router.get("/", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/responses)
    const formId = c.req.param("formId")!;
    const ownerId = c.get("ownerId");

    // Verify form ownership via withOwner
    const repo = withOwner(db, ownerId);
    const form = await repo.forms.byId(ownerId, formId);
    if (!form) throw AppError.notFound();

    // Parse pagination params
    const pageParam = c.req.query("page");
    const limitParam = c.req.query("limit");
    const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(limitParam ?? "20", 10) || 20));

    const result = await responseRepo.listByForm(formId, page, limit);

    return c.json({ ...result, page, limit }, 200);
  });

  // ── GET /forms/:formId/responses/:responseId ───────────────────────────────
  router.get("/:responseId", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/responses)
    const formId = c.req.param("formId")!;
    const responseId = c.req.param("responseId");
    const ownerId = c.get("ownerId");

    // Verify form ownership
    const repo = withOwner(db, ownerId);
    const form = await repo.forms.byId(ownerId, formId);
    if (!form) throw AppError.notFound();

    // Fetch the response (must belong to this form)
    const response = await responseRepo.getById(responseId);
    if (!response || response.formId !== formId) throw AppError.notFound();

    return c.json({ response }, 200);
  });

  return router;
}
