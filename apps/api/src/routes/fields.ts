import { Hono } from "hono";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import { requireAuth } from "../middleware/auth.js";
import type { AuthedEnv } from "../middleware/auth.js";
import type { AppLucia } from "../lib/lucia.js";
import type { WithOwner } from "@repo/db";
import type { DbClient } from "@repo/db";

// ── Validation schemas ─────────────────────────────────────────────────────────

const FieldTypeSchema = z.enum([
  "text",
  "email",
  "number",
  "textarea",
  "radio",
  "checkbox",
]);

const CreateFieldSchema = z.object({
  type: FieldTypeSchema,
  label: z.string().min(1, "Label is required").max(255),
  required: z.boolean().optional().default(false),
  options: z.array(z.string()).nullable().optional(),
  position: z.number().int().min(0).optional(),
});

const UpdateFieldSchema = z.object({
  label: z.string().min(1).max(255).optional(),
  required: z.boolean().optional(),
  options: z.array(z.string()).nullable().optional(),
  position: z.number().int().min(0).optional(),
});

const ReorderSchema = z.object({
  orderedIds: z.array(z.string()).min(1),
});

// ── Router factory ─────────────────────────────────────────────────────────────

export interface FieldsRouterDeps {
  lucia: AppLucia;
  db: DbClient;
  withOwner: WithOwner;
}

/**
 * createFieldsRouter — ownership-scoped field endpoints.
 *
 * Mounted at /forms/:formId/fields in app.ts.
 * All routes require authentication. All access goes through withOwner(db, ownerId).
 *
 * NOTE: The reorder route PUT /reorder must be declared BEFORE /:fieldId
 * to prevent "reorder" from being matched as a fieldId parameter.
 */
export function createFieldsRouter({ lucia, db, withOwner }: FieldsRouterDeps) {
  const router = new Hono<AuthedEnv>();

  // Apply auth middleware to all routes in this router
  router.use("*", requireAuth(lucia));

  // ── GET /forms/:formId/fields — list fields ordered by position ────────────
  router.get("/", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/fields)
    const formId = c.req.param("formId")!;
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);
    const fields = await repo.fields.listByForm(ownerId, formId);
    return c.json({ fields }, 200);
  });

  // ── PUT /forms/:formId/fields/reorder — bulk reorder ──────────────────────
  // MUST be declared before /:fieldId to avoid "reorder" matching as a fieldId
  router.put("/reorder", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/fields)
    const formId = c.req.param("formId")!;
    const body = await c.req.json().catch(() => ({}));
    const parsed = ReorderSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    try {
      await repo.fields.reorder(ownerId, formId, parsed.data.orderedIds);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "REORDER_MISMATCH") {
        throw AppError.validation(
          "orderedIds must include exactly the current field IDs for this form"
        );
      }
      if (msg === "NOT_FOUND") throw AppError.notFound();
      throw err;
    }

    return new Response(null, { status: 204 });
  });

  // ── POST /forms/:formId/fields — create a field ───────────────────────────
  router.post("/", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/fields)
    const formId = c.req.param("formId")!;
    const body = await c.req.json().catch(() => ({}));
    const parsed = CreateFieldSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    try {
      const field = await repo.fields.create(ownerId, formId, parsed.data);
      return c.json({ field }, 201);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "NOT_FOUND") throw AppError.notFound();
      throw err;
    }
  });

  // ── PUT /forms/:formId/fields/:fieldId — update a field ──────────────────
  router.put("/:fieldId", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/fields)
    const formId = c.req.param("formId")!;
    const fieldId = c.req.param("fieldId");
    const body = await c.req.json().catch(() => ({}));
    const parsed = UpdateFieldSchema.safeParse(body);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    try {
      const field = await repo.fields.update(ownerId, formId, fieldId, parsed.data);
      return c.json({ field }, 200);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "NOT_FOUND") throw AppError.notFound();
      throw err;
    }
  });

  // ── DELETE /forms/:formId/fields/:fieldId — delete a field ───────────────
  router.delete("/:fieldId", async (c) => {
    // Non-null: "formId" is a parent-mounted param (router is nested under /forms/:formId/fields)
    const formId = c.req.param("formId")!;
    const fieldId = c.req.param("fieldId");
    const ownerId = c.get("ownerId");
    const repo = withOwner(db, ownerId);

    try {
      await repo.fields.delete(ownerId, formId, fieldId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === "NOT_FOUND") throw AppError.notFound();
      throw err;
    }

    return new Response(null, { status: 204 });
  });

  return router;
}
