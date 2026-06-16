import { Hono } from "hono";
import { z } from "zod";
import { AppError } from "../lib/errors.js";
import type { DbClient } from "@repo/db";
import type { ResponseRepo } from "@repo/db";

// ── Validation schemas ─────────────────────────────────────────────────────────

const SubmitBodySchema = z.object({
  responses: z.array(
    z.object({
      fieldId: z.string(),
      value: z.union([z.string(), z.array(z.string())]),
    })
  ),
});

// ── Types ──────────────────────────────────────────────────────────────────────

export interface PublicFormRepo {
  getFormBySlug(slug: string): Promise<{
    id: string;
    userId: string;
    title: string;
    description: string | null;
    slug: string | null;
    status: "draft" | "published" | "closed";
    closedMessage: string | null;
    createdAt: Date;
    updatedAt: Date;
  } | null>;
  getFieldsByFormId(formId: string): Promise<
    Array<{
      id: string;
      formId: string;
      type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
      label: string;
      required: boolean;
      options: string[] | null;
      position: number;
      createdAt: Date;
    }>
  >;
}

export interface PublicRouterDeps {
  db: DbClient;
  publicRepo: PublicFormRepo;
  responseRepo: ResponseRepo;
}

// ── Server-side field validation ───────────────────────────────────────────────

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldDef {
  id: string;
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required: boolean;
}

interface ValidationError {
  fieldId: string;
  message: string;
}

function validateSubmission(
  fields: FieldDef[],
  answersMap: Map<string, string | string[]>
): ValidationError[] {
  const errors: ValidationError[] = [];

  for (const field of fields) {
    const rawValue = answersMap.get(field.id);

    if (field.type === "checkbox") {
      const arr = Array.isArray(rawValue) ? rawValue : [];
      if (field.required && arr.length === 0) {
        errors.push({ fieldId: field.id, message: `${field.label} is required` });
      }
      continue;
    }

    const strValue = typeof rawValue === "string" ? rawValue.trim() : "";

    if (field.required && strValue === "") {
      errors.push({ fieldId: field.id, message: `${field.label} is required` });
      continue;
    }

    if (strValue === "") continue; // optional and empty — skip type checks

    if (field.type === "email" && !EMAIL_REGEX.test(strValue)) {
      errors.push({ fieldId: field.id, message: `${field.label} must be a valid email address` });
      continue;
    }

    if (field.type === "number" && isNaN(Number(strValue))) {
      errors.push({ fieldId: field.id, message: `${field.label} must be a number` });
    }
  }

  return errors;
}

// ── Router factory ─────────────────────────────────────────────────────────────

/**
 * createPublicRouter — unauthenticated public form endpoints.
 *
 * GET /public/forms/:slug
 *   - published → 200 { form, fields }
 *   - closed    → 200 { status: 'closed', title, closedMessage }
 *   - draft     → 404
 *   - not found → 404
 *
 * POST /public/forms/:slug/submit
 *   - published → validates + inserts → 201 { responseId }
 *   - closed    → 422 FORM_CLOSED
 *   - draft     → 404
 *   - not found → 404
 *
 * No auth middleware is applied here. The router is mounted at /public
 * in app.ts without requireAuth.
 */
export function createPublicRouter({ publicRepo, responseRepo }: PublicRouterDeps) {
  const router = new Hono();

  // ── GET /public/forms/:slug ─────────────────────────────────────────────────
  router.get("/forms/:slug", async (c) => {
    const slug = c.req.param("slug");
    const form = await publicRepo.getFormBySlug(slug);

    if (!form) throw AppError.notFound();

    if (form.status === "draft") throw AppError.notFound();

    if (form.status === "closed") {
      return c.json(
        {
          status: "closed" as const,
          title: form.title,
          closedMessage:
            form.closedMessage ?? "This form is no longer accepting responses",
        },
        200
      );
    }

    // Published
    const fields = await publicRepo.getFieldsByFormId(form.id);
    return c.json({ form, fields }, 200);
  });

  // ── POST /public/forms/:slug/submit ─────────────────────────────────────────
  router.post("/forms/:slug/submit", async (c) => {
    const slug = c.req.param("slug");
    const form = await publicRepo.getFormBySlug(slug);

    if (!form) throw AppError.notFound();

    if (form.status === "draft") throw AppError.notFound();

    if (form.status === "closed") throw AppError.formClosed();

    // Parse body
    const rawBody = await c.req.json().catch(() => ({}));
    const parsed = SubmitBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw AppError.validation(
        parsed.error.errors.map((e) => e.message).join(", ")
      );
    }

    // Load current fields (snapshot source — read ONCE at submit time, INV-2)
    const fields = await publicRepo.getFieldsByFormId(form.id);

    // Build answers map for validation
    const answersMap = new Map<string, string | string[]>();
    for (const r of parsed.data.responses) {
      answersMap.set(r.fieldId, r.value);
    }

    // Server-side validation — returns 422 (not 400) for field-level errors
    const validationErrors = validateSubmission(fields, answersMap);
    if (validationErrors.length > 0) {
      const messages = validationErrors.map((e) => e.message).join(", ");
      throw AppError.submissionValidation(messages);
    }

    // Build snapshots (field_label + field_position at submit time — INV-2)
    const snapshots = fields.map((f) => ({
      fieldId: f.id,
      fieldLabel: f.label,
      fieldPosition: f.position,
    }));

    // Build answers array (serialize arrays as JSON string for storage)
    const answers = fields.map((f) => {
      const raw = answersMap.get(f.id);
      let value: string;
      if (Array.isArray(raw)) {
        value = JSON.stringify(raw);
      } else {
        value = typeof raw === "string" ? raw : "";
      }
      return { fieldId: f.id, value };
    });

    const { id: responseId } = await responseRepo.submit(form.id, snapshots, answers);

    return c.json({ responseId }, 201);
  });

  return router;
}
