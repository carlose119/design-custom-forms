import { eq, asc } from "drizzle-orm";
import type { DbClient } from "../client";
import { forms } from "../schema/forms";
import { fields } from "../schema/fields";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface PublicFormRow {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  slug: string | null;
  status: "draft" | "published" | "closed";
  closedMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicFieldRow {
  id: string;
  formId: string;
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required: boolean;
  options: string[] | null;
  position: number;
  createdAt: Date;
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createPublicFormRepo — unauthenticated form/field reads.
 *
 * Intentionally bypasses withOwner: public form access has no ownerId to
 * scope against, unlike createFormRepo/createFieldRepo.
 */
export function createPublicFormRepo(db: DbClient) {
  return {
    async getFormBySlug(slug: string): Promise<PublicFormRow | null> {
      const [row] = await db
        .select()
        .from(forms)
        .where(eq(forms.slug, slug))
        .limit(1);
      return (row as PublicFormRow | undefined) ?? null;
    },

    async getFieldsByFormId(formId: string): Promise<PublicFieldRow[]> {
      const rows = await db
        .select()
        .from(fields)
        .where(eq(fields.formId, formId))
        .orderBy(asc(fields.position));
      return rows as PublicFieldRow[];
    },
  };
}

export type PublicFormRepo = ReturnType<typeof createPublicFormRepo>;
