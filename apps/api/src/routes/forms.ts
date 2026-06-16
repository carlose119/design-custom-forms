import { Hono } from "hono";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import type { AuthedEnv } from "../middleware/auth.js";
import type { AppLucia } from "../lib/lucia.js";
import type { WithOwner, ResponseRepo } from "@repo/db";
import type { DbClient } from "@repo/db";

// ── Validation schemas ─────────────────────────────────────────────────────────

const CreateFormSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  description: z.string().max(2000).optional(),
});

const UpdateFormSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional(),
});

// ── Router factory ─────────────────────────────────────────────────────────────

export interface FormsRouterDeps {
  lucia: AppLucia;
  db: DbClient;
  withOwner: WithOwner;
  /** Optional response repo — when provided, responseCount is included in list results */
  responseRepo?: ResponseRepo;
}

/**
 * createFormsRouter — all owner-scoped form endpoints.
 *
 * All routes require authentication via requireAuth middleware.
 * All data access goes through withOwner(db, ownerId) — INV-1/INV-2.
 *
 * Repo methods receive (ownerId, formId, ...) explicitly so that tests
 * can assert the correct ownerId is forwarded from the session.
 */
export function createFormsRouter({ lucia, db, withOwner, responseRepo }: FormsRouterDeps) {
  const router = new Hono<AuthedEnv>();

  // Apply auth middleware to all routes in this router
  router.use("*", requireAuth(lucia));

  // ── GET /forms — list all forms for the authenticated user ─────────────────
  router.get("/", async (c) => {
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);
    const forms = await repo.forms.list();

    // Include responseCount for each form when responseRepo is available
    if (responseRepo) {
      const formsWithCount = await Promise.all(
        forms.map(async (form) => ({
          ...form,
          responseCount: await responseRepo.countByForm(form.id),
        }))
      );
      return c.json({ forms: formsWithCount }, 200);
    }

    return c.json({ forms }, 200);
  });

  // ── POST /forms — create a new draft form ─────────────────────────────────
  router.post("/", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const parsed = CreateFormSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);
    const form = await repo.forms.create(ownerId, parsed.data);
    return c.json({ form }, 201);
  });

  // ── GET /forms/:id — get a single form ───────────────────────────────────
  router.get("/:id", async (c) => {
    const formId = c.req.param("id");
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);
    const form = await repo.forms.byId(ownerId, formId);
    if (!form) throw AppError.notFound();
    const formFields = await repo.fields.listByForm(ownerId, formId);
    return c.json({ form, fields: formFields }, 200);
  });

  // ── PUT /forms/:id — update a form ───────────────────────────────────────
  router.put("/:id", async (c) => {
    const formId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const parsed = UpdateFormSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    // Verify ownership before update — 404 if not found or not owned
    const existing = await repo.forms.byId(ownerId, formId);
    if (!existing) throw AppError.notFound();

    try {
      const form = await repo.forms.update(ownerId, formId, parsed.data);
      const formFields = await repo.fields.listByForm(ownerId, formId);
      return c.json({ form, fields: formFields }, 200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "NOT_FOUND") throw AppError.notFound();
      throw err;
    }
  });

  // ── DELETE /forms/:id — delete a form ────────────────────────────────────
  router.delete("/:id", async (c) => {
    const formId = c.req.param("id");
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    // Verify ownership — return 404 if not found or not owned (INV-2)
    const existing = await repo.forms.byId(ownerId, formId);
    if (!existing) throw AppError.notFound();

    await repo.forms.delete(ownerId, formId);
    return new Response(null, { status: 204 });
  });

  // ── POST /forms/:id/publish — publish a form ──────────────────────────────
  router.post("/:id/publish", async (c) => {
    const formId = c.req.param("id");
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    // Verify ownership
    const existing = await repo.forms.byId(ownerId, formId);
    if (!existing) throw AppError.notFound();

    // Check that the form has at least one field
    const formFields = await repo.fields.listByForm(ownerId, formId);
    if (formFields.length === 0) {
      throw AppError.noFields();
    }

    const form = await repo.forms.publish(ownerId, formId);
    return c.json({ form }, 200);
  });

  // ── POST /forms/:id/close — close a form ─────────────────────────────────
  router.post("/:id/close", async (c) => {
    const formId = c.req.param("id");
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    // Verify ownership
    const existing = await repo.forms.byId(ownerId, formId);
    if (!existing) throw AppError.notFound();

    const form = await repo.forms.close(ownerId, formId);
    return c.json({ form }, 200);
  });

  return router;
}
