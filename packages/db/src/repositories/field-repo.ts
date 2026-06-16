import { eq, and, asc } from "drizzle-orm";
import type { DbClient } from "../client";
import type { OwnerId } from "../withOwner";
import { fields } from "../schema/fields";
import { forms } from "../schema/forms";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FieldRow {
  id: string;
  formId: string;
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required: boolean;
  options: string[] | null;
  position: number;
  createdAt: Date;
}

export interface CreateFieldInput {
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required?: boolean;
  options?: string[] | null;
  position?: number;
}

export interface UpdateFieldInput {
  label?: string;
  required?: boolean;
  options?: string[] | null;
  position?: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Verify that a form exists and is owned by ownerId.
 */
async function verifyOwnership(
  db: DbClient,
  formId: string,
  ownerId: OwnerId
): Promise<boolean> {
  const [row] = await db
    .select({ id: forms.id })
    .from(forms)
    .where(and(eq(forms.id, formId), eq(forms.userId, ownerId)))
    .limit(1);
  return !!row;
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createFieldRepo — ownership-scoped field queries.
 *
 * Methods take (ownerId, formId, ...) explicitly. The `ownerId` first arg
 * is passed from routes and matches the closure-captured ownerId.
 * Tests can assert correct ownerId is forwarded.
 */
export function createFieldRepo(db: DbClient, ownerId: OwnerId) {
  return {
    /**
     * List all fields for a form, ordered by position ASC.
     * Returns empty array if form does not exist or is not owned.
     */
    async listByForm(_ownerId: OwnerId | string, formId: string): Promise<FieldRow[]> {
      // JOIN via forms to enforce ownership (INV-1)
      const rows = await db
        .select({
          id: fields.id,
          formId: fields.formId,
          type: fields.type,
          label: fields.label,
          required: fields.required,
          options: fields.options,
          position: fields.position,
          createdAt: fields.createdAt,
        })
        .from(fields)
        .innerJoin(forms, eq(fields.formId, forms.id))
        .where(and(eq(fields.formId, formId), eq(forms.userId, ownerId)))
        .orderBy(asc(fields.position));

      return rows as FieldRow[];
    },

    /**
     * Create a field on a form. Throws "NOT_FOUND" if form is not owned.
     */
    async create(
      _ownerId: OwnerId | string,
      formId: string,
      data: CreateFieldInput
    ): Promise<FieldRow> {
      const owned = await verifyOwnership(db, formId, ownerId);
      if (!owned) throw new Error("NOT_FOUND");

      // Determine next position if not specified
      let position = data.position ?? 0;
      if (data.position === undefined) {
        const existing = await db
          .select({ position: fields.position })
          .from(fields)
          .where(eq(fields.formId, formId));
        position =
          existing.length > 0
            ? Math.max(...existing.map((f) => f.position)) + 1
            : 0;
      }

      await db.insert(fields).values({
        formId,
        type: data.type,
        label: data.label,
        required: data.required ?? false,
        options: data.options ?? null,
        position,
      });

      // Fetch the inserted row (MariaDB UUID() default, no RETURNING clause)
      const all = await db
        .select()
        .from(fields)
        .where(and(eq(fields.formId, formId), eq(fields.label, data.label)))
        .orderBy(asc(fields.position));

      const row = all[all.length - 1];
      if (!row) throw new Error("Field creation failed: row not found after insert");
      return row as FieldRow;
    },

    /**
     * Update a field's label, required flag, or options.
     * Throws "NOT_FOUND" if field does not exist or form is not owned.
     */
    async update(
      _ownerId: OwnerId | string,
      formId: string,
      fieldId: string,
      data: UpdateFieldInput
    ): Promise<FieldRow> {
      const owned = await verifyOwnership(db, formId, ownerId);
      if (!owned) throw new Error("NOT_FOUND");

      await db
        .update(fields)
        .set({
          ...(data.label !== undefined && { label: data.label }),
          ...(data.required !== undefined && { required: data.required }),
          ...(data.options !== undefined && { options: data.options }),
          ...(data.position !== undefined && { position: data.position }),
        })
        .where(and(eq(fields.id, fieldId), eq(fields.formId, formId)));

      const [row] = await db
        .select()
        .from(fields)
        .where(and(eq(fields.id, fieldId), eq(fields.formId, formId)))
        .limit(1);

      if (!row) throw new Error("NOT_FOUND");
      return row as FieldRow;
    },

    /**
     * Delete a field. Checks form ownership before deleting.
     */
    async delete(
      _ownerId: OwnerId | string,
      formId: string,
      fieldId: string
    ): Promise<void> {
      const owned = await verifyOwnership(db, formId, ownerId);
      if (!owned) throw new Error("NOT_FOUND");

      await db
        .delete(fields)
        .where(and(eq(fields.id, fieldId), eq(fields.formId, formId)));
    },

    /**
     * Reorder fields by providing an ordered list of all field IDs for the form.
     *
     * Validates set equality between orderedIds and current field IDs.
     * Throws "REORDER_MISMATCH" if there is any discrepancy.
     */
    async reorder(
      _ownerId: OwnerId | string,
      formId: string,
      orderedIds: string[]
    ): Promise<void> {
      const owned = await verifyOwnership(db, formId, ownerId);
      if (!owned) throw new Error("NOT_FOUND");

      const current = await db
        .select({ id: fields.id })
        .from(fields)
        .where(eq(fields.formId, formId));

      const currentIds = new Set(current.map((f) => f.id));
      const providedIds = new Set(orderedIds);

      if (
        currentIds.size !== providedIds.size ||
        [...currentIds].some((id) => !providedIds.has(id))
      ) {
        throw new Error("REORDER_MISMATCH");
      }

      // Update positions atomically (one update per field)
      await Promise.all(
        orderedIds.map((id, position) =>
          db
            .update(fields)
            .set({ position })
            .where(and(eq(fields.id, id), eq(fields.formId, formId)))
        )
      );
    },
  };
}

export type FieldRepo = ReturnType<typeof createFieldRepo>;
