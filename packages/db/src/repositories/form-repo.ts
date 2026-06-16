import { eq, and } from "drizzle-orm";
import type { DbClient } from "../client";
import type { OwnerId } from "../withOwner";
import { forms } from "../schema/forms";
import { generateSlug, ensureUniqueSlug } from "../lib/slug";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FormRow {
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

export interface CreateFormInput {
  title: string;
  description?: string;
}

export interface UpdateFormInput {
  title?: string;
  description?: string;
  status?: "draft" | "published" | "closed";
  closedMessage?: string;
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createFormRepo — ownership-scoped form queries.
 *
 * Methods that mutate or read a specific form take (ownerId, formId) explicitly,
 * even though ownerId is also captured in the closure. This keeps the signature
 * self-documenting and allows route-layer tests to assert the right ownerId is
 * passed without relying solely on the closure.
 *
 * The single exception is bySlug() — intentional NON-owner path for public access.
 */
export function createFormRepo(db: DbClient, ownerId: OwnerId) {
  return {
    /** List all forms owned by this user. */
    async list(): Promise<FormRow[]> {
      return db
        .select()
        .from(forms)
        .where(eq(forms.userId, ownerId)) as Promise<FormRow[]>;
    },

    /** Get a single form by id; returns null if not found or not owned. */
    async byId(_ownerId: OwnerId | string, formId: string): Promise<FormRow | null> {
      const [row] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)))
        .limit(1);
      return (row as FormRow | undefined) ?? null;
    },

    /** Create a new draft form owned by this user. */
    async create(
      _ownerId: OwnerId | string,
      data: CreateFormInput
    ): Promise<FormRow> {
      // MariaDB UUID() default is server-side; we must fetch after insert
      await db.insert(forms).values({
        userId: ownerId,
        title: data.title,
        description: data.description ?? null,
        // Temporary placeholder slug; real slug set on publish
        slug: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        status: "draft",
      });

      // Retrieve the newly created row
      const [row] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.userId, ownerId), eq(forms.title, data.title)))
        .limit(1);

      if (!row) throw new Error("Form creation failed: row not found after insert");
      return row as FormRow;
    },

    /** Update form metadata. Returns updated row; throws if not found/owned. */
    async update(
      _ownerId: OwnerId | string,
      formId: string,
      data: UpdateFormInput
    ): Promise<FormRow> {
      await db
        .update(forms)
        .set({
          ...(data.title !== undefined && { title: data.title }),
          ...(data.description !== undefined && { description: data.description }),
          ...(data.status !== undefined && { status: data.status }),
          ...(data.closedMessage !== undefined && { closedMessage: data.closedMessage }),
        })
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)));

      const [row] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)))
        .limit(1);

      if (!row) throw new Error("NOT_FOUND");
      return row as FormRow;
    },

    /** Delete a form (cascade via FK to fields, responses, response_data). */
    async delete(_ownerId: OwnerId | string, formId: string): Promise<void> {
      await db
        .delete(forms)
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)));
    },

    /**
     * bySlug — intentional NON-owner exception (public access path).
     * Returns null if the form does not exist.
     */
    async bySlug(slug: string): Promise<FormRow | null> {
      const [row] = await db
        .select()
        .from(forms)
        .where(eq(forms.slug, slug))
        .limit(1);
      return (row as FormRow | undefined) ?? null;
    },

    /**
     * publish — generate unique slug and set status = 'published'.
     * Caller must verify fields exist before calling.
     */
    async publish(_ownerId: OwnerId | string, formId: string): Promise<FormRow> {
      const [current] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)))
        .limit(1);

      if (!current) throw new Error("NOT_FOUND");

      const base = generateSlug((current as FormRow).title) || `form-${formId.slice(-8)}`;
      const slug = await ensureUniqueSlug(db, base);

      await db
        .update(forms)
        .set({ status: "published", slug })
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)));

      const [row] = await db
        .select()
        .from(forms)
        .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)))
        .limit(1);

      if (!row) throw new Error("NOT_FOUND");
      return row as FormRow;
    },

    /** close — set status = 'closed'. */
    async close(_ownerId: OwnerId | string, formId: string): Promise<FormRow> {
      return this.update(_ownerId, formId, { status: "closed" });
    },
  };
}

export type FormRepo = ReturnType<typeof createFormRepo>;
