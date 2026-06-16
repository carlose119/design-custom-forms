import { randomUUID } from "node:crypto";
import { eq, desc, asc, count as drizzleCount } from "drizzle-orm";
import type { DbClient } from "../client";
import { responses } from "../schema/responses";
import { responseData } from "../schema/response-data";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface FieldSnapshot {
  fieldId: string;
  /** Snapshot of label at submit time (INV-2 — never from live fields) */
  fieldLabel: string;
  /** Snapshot of position at submit time (used for export column ordering) */
  fieldPosition: number;
}

export interface Answer {
  fieldId: string;
  /** String value; arrays (checkbox) are pre-serialized as JSON string by the caller */
  value: string;
}

export interface ResponseRow {
  id: string;
  formId: string;
  submittedAt: Date;
}

export interface ResponseDataRow {
  id: string;
  responseId: string;
  fieldId: string;
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
}

export interface ResponseWithData extends ResponseRow {
  data: ResponseDataRow[];
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createResponseRepo — response storage and retrieval.
 *
 * submit() is the critical path for Slice 5 (Public Form). It stores both
 * the response header row and all per-field response_data rows inside a
 * single database transaction. The field_label and field_position values
 * MUST be the snapshot values passed in — never read from live `fields`.
 *
 * listByForm(), countByForm(), and getById() are stubs for Slice 6.
 */
export function createResponseRepo(db: DbClient) {
  return {
    /**
     * submit — insert a response + all response_data rows atomically.
     *
     * Generates the response UUID in application code so the ID is available
     * immediately for use in the response_data foreign key, without needing
     * to re-query the DB after insert.
     *
     * @param formId        The form being responded to
     * @param snapshots     Field metadata read at submit time (label + position)
     * @param answers       User-provided values keyed by fieldId
     * @returns             { id } of the newly created response
     */
    async submit(
      formId: string,
      snapshots: FieldSnapshot[],
      answers: Answer[]
    ): Promise<{ id: string }> {
      const responseId = randomUUID();

      return db.transaction(async (tx) => {
        // ── 1. Insert response header row ────────────────────────────────────
        await tx.insert(responses).values({ id: responseId, formId });

        // ── 2. Insert response_data rows (one per field snapshot) ────────────
        if (snapshots.length > 0) {
          const dataRows = snapshots.map((snapshot) => {
            const answer = answers.find((a) => a.fieldId === snapshot.fieldId);
            return {
              responseId,
              fieldId: snapshot.fieldId,
              fieldLabel: snapshot.fieldLabel,       // INV-2: snapshot, not live
              fieldPosition: snapshot.fieldPosition, // INV-2: snapshot, not live
              value: answer?.value ?? null,
            };
          });

          await tx.insert(responseData).values(dataRows);
        }

        return { id: responseId };
      });
    },

    /**
     * listByForm — paginated response list for a form.
     *
     * Returns rows ordered by submitted_at DESC (newest first).
     * Page is 1-based. Total is the full count (for pagination UI).
     */
    async listByForm(
      formId: string,
      page: number,
      limit: number
    ): Promise<{ data: ResponseRow[]; total: number }> {
      const offset = (page - 1) * limit;

      // Parallel: fetch page data + total count
      const [rows, countResult] = await Promise.all([
        db
          .select()
          .from(responses)
          .where(eq(responses.formId, formId))
          .orderBy(desc(responses.submittedAt))
          .limit(limit)
          .offset(offset),
        db
          .select({ count: drizzleCount() })
          .from(responses)
          .where(eq(responses.formId, formId)),
      ]);

      const total = Number(countResult[0]?.count ?? 0);
      const data = (rows as ResponseRow[]).map((r) => ({
        id: r.id,
        formId: r.formId,
        submittedAt: r.submittedAt,
      }));

      return { data, total };
    },

    /**
     * countByForm — total submission count for a form.
     *
     * Used for the response count badge on form cards.
     */
    async countByForm(formId: string): Promise<number> {
      const [result] = await db
        .select({ count: drizzleCount() })
        .from(responses)
        .where(eq(responses.formId, formId));
      return Number(result?.count ?? 0);
    },

    /**
     * getById — fetch a single response with its data rows.
     *
     * Returns ResponseWithData including all response_data rows
     * sorted by field_position ASC (for display + export ordering).
     * Returns null if the response does not exist.
     */
    async getById(responseId: string): Promise<ResponseWithData | null> {
      // Fetch the response header row
      const [row] = await db
        .select()
        .from(responses)
        .where(eq(responses.id, responseId))
        .limit(1);

      if (!row) return null;

      // Fetch all response_data rows, sorted by field_position ASC
      const dataRows = await db
        .select({
          fieldLabel: responseData.fieldLabel,
          fieldPosition: responseData.fieldPosition,
          value: responseData.value,
        })
        .from(responseData)
        .where(eq(responseData.responseId, responseId))
        .orderBy(asc(responseData.fieldPosition));

      const typedRow = row as ResponseRow;
      return {
        id: typedRow.id,
        formId: typedRow.formId,
        submittedAt: typedRow.submittedAt,
        data: dataRows as ResponseDataRow[],
      };
    },
  };
}

export type ResponseRepo = ReturnType<typeof createResponseRepo>;
