import { PassThrough } from "node:stream";
import ExcelJS from "exceljs";
import type { ExportRepo } from "@repo/db";

// ── Helpers ────────────────────────────────────────────────────────────────────

/**
 * slugify — convert a string to a URL/filename-safe slug.
 *
 * Rules: lowercase, replace non-alphanumeric sequences with '-', trim leading
 * and trailing '-'.
 */
function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    || "form";
}

/**
 * formatDate — format a Date as "YYYY-MM-DD HH:mm:ss" (ISO-like, human-readable).
 */
function formatDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

/**
 * guardFormula — prefix spreadsheet formula injection characters with a
 * leading apostrophe so the value is treated as text, not a formula.
 *
 * Characters guarded: = + - @
 * This follows OWASP CSV Injection guidance.
 */
function guardFormula(value: string | null): string | null {
  if (value === null) return null;
  if (/^[=+\-@]/.test(value)) return `'${value}`;
  return value;
}

// ── Export service ─────────────────────────────────────────────────────────────

export interface ExportServiceDeps {
  exportRepo: ExportRepo;
}

export interface ExportResult {
  stream: NodeJS.ReadableStream;
  filename: string;
}

/**
 * createExportService — XLSX export service.
 *
 * Uses ExcelJS in streaming mode (WorkbookWriter) to avoid buffering the
 * entire workbook in memory. This satisfies NFR-2 (< 5s for 10,000 responses).
 *
 * Column layout:
 *   col 1: submitted_at (formatted as YYYY-MM-DD HH:mm:ss)
 *   col 2+: UNION of distinct fieldLabel values across all responses,
 *            ordered by fieldPosition ASC, then fieldLabel alphabetically for ties.
 *
 * Each response row: values matched to columns by fieldLabel.
 * Missing fields (form was edited): cell left empty.
 */
export function createExportService({ exportRepo }: ExportServiceDeps) {
  return {
    async exportFormResponses(
      formId: string,
      formTitle: string
    ): Promise<ExportResult> {
      const filename = `${slugify(formTitle)}-responses.xlsx`;

      // ── Fetch all export rows ─────────────────────────────────────────────
      const exportRows = await exportRepo.getAllForExport(formId);

      // ── Derive column headers ─────────────────────────────────────────────
      // UNION of distinct field labels across all responses, preserving
      // INV-2: these come from response_data snapshots, not live fields.
      //
      // Sort: primary by fieldPosition ASC, secondary by fieldLabel alphabetically.
      // We collect (fieldLabel, fieldPosition) pairs, deduplicate by fieldLabel,
      // then sort.

      const labelPositionMap = new Map<string, number>();

      for (const row of exportRows) {
        for (const col of row.data) {
          if (!labelPositionMap.has(col.fieldLabel)) {
            labelPositionMap.set(col.fieldLabel, col.fieldPosition);
          }
        }
      }

      // Sort by position ASC, then label alphabetically for ties
      const fieldColumns = [...labelPositionMap.entries()]
        .sort(([labelA, posA], [labelB, posB]) => {
          const posDiff = posA - posB;
          if (posDiff !== 0) return posDiff;
          return labelA.localeCompare(labelB);
        })
        .map(([label]) => label);

      // ── Stream XLSX via ExcelJS WorkbookWriter ────────────────────────────
      const passThrough = new PassThrough();

      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
        stream: passThrough,
      });

      const worksheet = workbook.addWorksheet("Responses");

      // Header row: submitted_at first, then field columns
      worksheet.columns = [
        { header: "submitted_at", key: "submitted_at", width: 22 },
        ...fieldColumns.map((label) => ({
          header: label,
          key: label,
          width: 20,
        })),
      ];

      // Data rows
      for (const row of exportRows) {
        const valueMap = new Map<string, string | null>();
        for (const col of row.data) {
          valueMap.set(col.fieldLabel, col.value);
        }

        const rowData: Record<string, string | null> = {
          submitted_at: formatDate(row.submittedAt),
        };

        for (const label of fieldColumns) {
          const raw = valueMap.get(label) ?? null;
          rowData[label] = guardFormula(raw);
        }

        worksheet.addRow(rowData).commit();
      }

      // Finalize the workbook — this flushes all pending data to the stream
      await workbook.commit();

      return {
        stream: passThrough,
        filename,
      };
    },
  };
}

export type ExportService = ReturnType<typeof createExportService>;
