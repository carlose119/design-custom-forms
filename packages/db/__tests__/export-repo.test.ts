/**
 * Tests for export-repo.ts (Slice 7 — XLSX Export)
 *
 * Verifies that getAllForExport:
 *   1. Returns rows sorted by submitted_at DESC
 *   2. Uses response_data.field_label / field_position snapshots, NOT the live fields table
 *   3. Groups data rows per response correctly
 *
 * NFR-2: < 5 s for 10,000 responses (streaming approach) — NOT tested in CI, too slow.
 */

import { describe, it, expect, vi } from "vitest";
import { createExportRepo } from "../src/repositories/export-repo.js";

// ── Types ────────────────────────────────────────────────────────────────────────

type StoredResponse = {
  id: string;
  formId: string;
  submittedAt: Date;
};

type StoredResponseData = {
  id: string;
  responseId: string;
  fieldId: string;
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
};

// ── Mock DB ──────────────────────────────────────────────────────────────────────
//
// getAllForExport issues two queries:
//   Q1: SELECT id, formId, submittedAt FROM responses WHERE formId = ? ORDER BY submitted_at DESC
//   Q2: SELECT responseId, fieldLabel, fieldPosition, value FROM response_data WHERE responseId IN (...)
//
// We mock db.select() to return the in-memory stores.

function buildExportMockDb(
  responseStore: StoredResponse[],
  dataStore: StoredResponseData[]
) {
  let callCount = 0;

  const makeBuilder = () => {
    let _selectedFields: unknown = undefined;
    let _isDataQuery = false;
    let _isOrdered = false;

    const builder: any = {
      from: (_table: any) => {
        // Detect if this is a response_data query by selected fields
        if (
          _selectedFields &&
          typeof _selectedFields === "object" &&
          "fieldLabel" in (_selectedFields as object)
        ) {
          _isDataQuery = true;
        }
        return builder;
      },
      where: (..._args: any[]) => builder,
      orderBy: (..._args: any[]) => {
        _isOrdered = true;
        return builder;
      },
      then: (
        resolve: (val: unknown) => void,
        _reject: (err: unknown) => void
      ) => {
        if (_isDataQuery) {
          // Return all data rows — the repo will filter by responseId in application code
          const mapped = dataStore.map((d) => ({
            responseId: d.responseId,
            fieldLabel: d.fieldLabel,
            fieldPosition: d.fieldPosition,
            value: d.value,
          }));
          resolve(mapped);
        } else {
          // Response headers — return sorted by submittedAt DESC if ordered
          let results = [...responseStore];
          if (_isOrdered) {
            results = results.sort(
              (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()
            );
          }
          resolve(
            results.map((r) => ({
              id: r.id,
              formId: r.formId,
              submittedAt: r.submittedAt,
            }))
          );
        }
      },
    };

    // Capture selected fields before .from()
    const selectProxy = (fields?: unknown) => {
      _selectedFields = fields;
      callCount++;
      return builder;
    };

    return selectProxy;
  };

  const db: any = {
    select: makeBuilder(),
    insert: vi.fn(),
    transaction: vi.fn(),
  };

  return { db };
}

// ── Tests ────────────────────────────────────────────────────────────────────────

describe("createExportRepo — getAllForExport", () => {
  it("returns an empty array when the form has no responses", async () => {
    const { db } = buildExportMockDb([], []);
    const repo = createExportRepo(db);

    const rows = await repo.getAllForExport("form-empty");

    expect(Array.isArray(rows)).toBe(true);
    expect(rows).toHaveLength(0);
  });

  it("returns rows sorted by submittedAt DESC", async () => {
    const now = new Date();
    const responseStore: StoredResponse[] = [
      { id: "r1", formId: "form-1", submittedAt: new Date(now.getTime() - 5000) },
      { id: "r2", formId: "form-1", submittedAt: new Date(now.getTime() - 1000) },
      { id: "r3", formId: "form-1", submittedAt: new Date(now.getTime() - 3000) },
    ];
    const dataStore: StoredResponseData[] = [];

    const { db } = buildExportMockDb(responseStore, dataStore);
    const repo = createExportRepo(db);

    const rows = await repo.getAllForExport("form-1");

    expect(rows).toHaveLength(3);
    // Newest first
    expect(rows[0]!.submittedAt.getTime()).toBeGreaterThan(
      rows[1]!.submittedAt.getTime()
    );
    expect(rows[1]!.submittedAt.getTime()).toBeGreaterThan(
      rows[2]!.submittedAt.getTime()
    );
  });

  it("attaches data rows to each response (using snapshot field_label, not live fields)", async () => {
    const now = new Date();
    const responseStore: StoredResponse[] = [
      { id: "r1", formId: "form-1", submittedAt: now },
    ];
    // Simulate: field was renamed after submission. Export must use snapshot label.
    const dataStore: StoredResponseData[] = [
      {
        id: "d1",
        responseId: "r1",
        fieldId: "f1",
        fieldLabel: "Original Name",   // snapshot — not the current live label
        fieldPosition: 0,
        value: "Alice",
      },
      {
        id: "d2",
        responseId: "r1",
        fieldId: "f2",
        fieldLabel: "Original Email",  // snapshot
        fieldPosition: 1,
        value: "alice@example.com",
      },
    ];

    const { db } = buildExportMockDb(responseStore, dataStore);
    const repo = createExportRepo(db);

    const rows = await repo.getAllForExport("form-1");

    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row).toHaveProperty("submittedAt");
    expect(row).toHaveProperty("data");
    expect(Array.isArray(row.data)).toBe(true);
    expect(row.data).toHaveLength(2);

    // Data uses snapshot labels, NOT any live field lookup
    expect(row.data[0]!.fieldLabel).toBe("Original Name");
    expect(row.data[1]!.fieldLabel).toBe("Original Email");
  });

  it("data rows per response are sorted by fieldPosition ASC", async () => {
    const now = new Date();
    const responseStore: StoredResponse[] = [
      { id: "r1", formId: "form-1", submittedAt: now },
    ];
    const dataStore: StoredResponseData[] = [
      { id: "d3", responseId: "r1", fieldId: "f3", fieldLabel: "Third", fieldPosition: 2, value: "c" },
      { id: "d1", responseId: "r1", fieldId: "f1", fieldLabel: "First", fieldPosition: 0, value: "a" },
      { id: "d2", responseId: "r1", fieldId: "f2", fieldLabel: "Second", fieldPosition: 1, value: "b" },
    ];

    const { db } = buildExportMockDb(responseStore, dataStore);
    const repo = createExportRepo(db);

    const rows = await repo.getAllForExport("form-1");

    expect(rows).toHaveLength(1);
    const positions = rows[0]!.data.map((d) => d.fieldPosition);
    expect(positions).toEqual([0, 1, 2]);
  });

  it("handles multiple responses each with their own data", async () => {
    const now = new Date();
    const responseStore: StoredResponse[] = [
      { id: "r1", formId: "form-1", submittedAt: new Date(now.getTime() - 2000) },
      { id: "r2", formId: "form-1", submittedAt: new Date(now.getTime() - 1000) },
    ];
    const dataStore: StoredResponseData[] = [
      { id: "d1", responseId: "r1", fieldId: "f1", fieldLabel: "Name", fieldPosition: 0, value: "Alice" },
      { id: "d2", responseId: "r2", fieldId: "f1", fieldLabel: "Name", fieldPosition: 0, value: "Bob" },
    ];

    const { db } = buildExportMockDb(responseStore, dataStore);
    const repo = createExportRepo(db);

    const rows = await repo.getAllForExport("form-1");

    expect(rows).toHaveLength(2);
    // r2 is newer → comes first
    expect(rows[0]!.data[0]!.value).toBe("Bob");
    expect(rows[1]!.data[0]!.value).toBe("Alice");
  });
});
