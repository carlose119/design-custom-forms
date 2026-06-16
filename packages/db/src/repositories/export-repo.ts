import { eq, desc, inArray } from "drizzle-orm";
import type { DbClient } from "../client";
import { responses } from "../schema/responses";
import { responseData } from "../schema/response-data";

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ExportDataRow {
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
}

/**
 * ExportRow — one response with all its field values, using snapshot labels.
 *
 * INVARIANT (INV-2 / C4): fieldLabel and fieldPosition come from
 * response_data snapshots, NEVER from the live fields table. A field that was
 * renamed or deleted after submission still appears with its original label.
 */
export interface ExportRow {
  submittedAt: Date;
  data: ExportDataRow[];
}

// ── Repository factory ────────────────────────────────────────────────────────

/**
 * createExportRepo — read-only repository for XLSX export data.
 *
 * getAllForExport fetches ALL responses for a form in two queries:
 *   Q1: response headers ordered by submitted_at DESC
 *   Q2: all response_data rows for those response IDs
 *
 * Data rows are grouped per response in application code.
 *
 * NFR-2: target < 5s for 10,000 responses.
 * The two-query pattern avoids a massive cross-join and keeps memory bounded.
 * For very large forms, replace Q1+Q2 with a cursor/stream in a future iteration.
 */
export function createExportRepo(db: DbClient) {
  return {
    /**
     * getAllForExport — fetch all responses with their data for export.
     *
     * Returns rows sorted by submittedAt DESC (newest first).
     * Each row's data is sorted by fieldPosition ASC.
     *
     * Uses response_data.field_label snapshots — NEVER joins the live fields table.
     *
     * @param formId  The form to export responses for
     */
    async getAllForExport(formId: string): Promise<ExportRow[]> {
      // ── Q1: Fetch all response headers for this form, newest first ────────
      const headerRows = await db
        .select({
          id: responses.id,
          formId: responses.formId,
          submittedAt: responses.submittedAt,
        })
        .from(responses)
        .where(eq(responses.formId, formId))
        .orderBy(desc(responses.submittedAt));

      if (headerRows.length === 0) return [];

      // ── Q2: Fetch all response_data rows for those IDs ────────────────────
      // INV-2: Select only snapshot columns — NO join to live fields table.
      const responseIds = headerRows.map((r: { id: string }) => r.id);

      const dataRows = await db
        .select({
          responseId: responseData.responseId,
          fieldLabel: responseData.fieldLabel,
          fieldPosition: responseData.fieldPosition,
          value: responseData.value,
        })
        .from(responseData)
        .where(inArray(responseData.responseId, responseIds));

      // ── Group data rows by responseId ─────────────────────────────────────
      const dataByResponseId = new Map<
        string,
        Array<{ fieldLabel: string; fieldPosition: number; value: string | null }>
      >();

      for (const row of dataRows as Array<{
        responseId: string;
        fieldLabel: string;
        fieldPosition: number;
        value: string | null;
      }>) {
        const list = dataByResponseId.get(row.responseId) ?? [];
        list.push({
          fieldLabel: row.fieldLabel,
          fieldPosition: row.fieldPosition,
          value: row.value,
        });
        dataByResponseId.set(row.responseId, list);
      }

      // ── Build export rows ─────────────────────────────────────────────────
      return (
        headerRows as Array<{ id: string; formId: string; submittedAt: Date }>
      ).map((header) => {
        const data = (dataByResponseId.get(header.id) ?? []).sort(
          (a, b) => a.fieldPosition - b.fieldPosition
        );
        return {
          submittedAt: header.submittedAt,
          data,
        };
      });
    },
  };
}

export type ExportRepo = ReturnType<typeof createExportRepo>;
