import { describe, it, expect, vi, beforeEach } from "vitest";
import { createResponseRepo } from "../src/repositories/response-repo.js";

// ── Types ──────────────────────────────────────────────────────────────────────

type InsertedResponse = {
  id: string;
  formId: string;
};

type InsertedResponseData = {
  responseId: string;
  fieldId: string;
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
};

// ── Mock DB ────────────────────────────────────────────────────────────────────

/**
 * Build a mock Drizzle client that intercepts insert() calls.
 *
 * The response-repo uses two table schemas (responses, responseData).
 * We identify which table is being inserted into by inspecting the shape
 * of the values object (responses have formId but no fieldLabel;
 * responseData rows have fieldLabel).
 */
function buildMockDb() {
  const insertedResponses: InsertedResponse[] = [];
  const insertedResponseData: InsertedResponseData[] = [];

  const mockInsert = vi.fn((_table: any) => ({
    values: vi.fn((vals: any) => {
      const rows = Array.isArray(vals) ? vals : [vals];
      for (const row of rows) {
        if ("fieldLabel" in row) {
          insertedResponseData.push(row as InsertedResponseData);
        } else {
          insertedResponses.push(row as InsertedResponse);
        }
      }
      return Promise.resolve();
    }),
  }));

  const mockTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => {
    // Execute the callback with the same mock db (simulates a transaction)
    return cb(db);
  });

  // Minimal select mock: returns empty array for all queries (used by Slice 6 real methods)
  const makeSelectChain = (_fields?: any) => {
    const chain: any = {
      from: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => chain,
      offset: () => chain,
      innerJoin: () => chain,
      then: (resolve: (v: any) => void) => resolve([]),
    };
    return chain;
  };

  const mockSelect = vi.fn(makeSelectChain);

  const db: any = {
    insert: mockInsert,
    transaction: mockTransaction,
    select: mockSelect,
  };

  return { db, insertedResponses, insertedResponseData, mockInsert, mockTransaction, mockSelect };
}

// ── Tests ──────────────────────────────────────────────────────────────────────

describe("createResponseRepo", () => {
  let db: any;
  let insertedResponses: InsertedResponse[];
  let insertedResponseData: InsertedResponseData[];
  let mockTransaction: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const mocks = buildMockDb();
    db = mocks.db;
    insertedResponses = mocks.insertedResponses;
    insertedResponseData = mocks.insertedResponseData;
    mockTransaction = mocks.mockTransaction;
  });

  describe("submit()", () => {
    it("returns an id string", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [
        { fieldId: "f1", fieldLabel: "Full Name", fieldPosition: 0 },
      ];
      const answers = [{ fieldId: "f1", value: "Alice" }];

      const result = await repo.submit("form-1", snapshots, answers);
      expect(typeof result.id).toBe("string");
      expect(result.id.length).toBeGreaterThan(0);
    });

    it("inserts a responses row with the correct formId", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [{ fieldId: "f1", fieldLabel: "Name", fieldPosition: 0 }];
      const answers = [{ fieldId: "f1", value: "Bob" }];

      await repo.submit("form-abc", snapshots, answers);

      expect(insertedResponses).toHaveLength(1);
      expect(insertedResponses[0]!.formId).toBe("form-abc");
    });

    it("inserts response_data rows for each field snapshot", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [
        { fieldId: "f1", fieldLabel: "Your Name", fieldPosition: 0 },
        { fieldId: "f2", fieldLabel: "Email Address", fieldPosition: 1 },
      ];
      const answers = [
        { fieldId: "f1", value: "Alice" },
        { fieldId: "f2", value: "alice@example.com" },
      ];

      await repo.submit("form-b", snapshots, answers);

      expect(insertedResponseData).toHaveLength(2);
    });

    it("stores the field_label snapshot (INV-2) — not the live label", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [
        {
          fieldId: "f1",
          fieldLabel: "Snapshot Label at Submit Time",
          fieldPosition: 2,
        },
      ];
      const answers = [{ fieldId: "f1", value: "some answer" }];

      const result = await repo.submit("form-snap", snapshots, answers);

      const dataRow = insertedResponseData.find((r) => r.fieldId === "f1");
      expect(dataRow).toBeDefined();
      expect(dataRow!.fieldLabel).toBe("Snapshot Label at Submit Time");
      expect(dataRow!.fieldPosition).toBe(2);
      // The responseId in data must match what was returned
      expect(dataRow!.responseId).toBe(result.id);
    });

    it("stores the answer value in the response_data row", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [{ fieldId: "f1", fieldLabel: "Name", fieldPosition: 0 }];
      const answers = [{ fieldId: "f1", value: "Bob" }];

      await repo.submit("form-val", snapshots, answers);

      const dataRow = insertedResponseData.find((r) => r.fieldId === "f1");
      expect(dataRow!.value).toBe("Bob");
    });

    it("stores null value for fields with no answer provided", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [
        { fieldId: "f1", fieldLabel: "Optional", fieldPosition: 0 },
        { fieldId: "f2", fieldLabel: "Required", fieldPosition: 1 },
      ];
      // Only provide answer for f2
      const answers = [{ fieldId: "f2", value: "provided" }];

      await repo.submit("form-null", snapshots, answers);

      const f1Row = insertedResponseData.find((r) => r.fieldId === "f1");
      expect(f1Row).toBeDefined();
      expect(f1Row!.value).toBeNull();
    });

    it("runs inside a transaction", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [{ fieldId: "f1", fieldLabel: "Field", fieldPosition: 0 }];
      const answers = [{ fieldId: "f1", value: "val" }];

      await repo.submit("form-tx", snapshots, answers);

      expect(mockTransaction).toHaveBeenCalledOnce();
    });

    it("uses the same responseId for response_data that is returned", async () => {
      const repo = createResponseRepo(db);
      const snapshots = [
        { fieldId: "f1", fieldLabel: "A", fieldPosition: 0 },
        { fieldId: "f2", fieldLabel: "B", fieldPosition: 1 },
      ];
      const answers = [
        { fieldId: "f1", value: "x" },
        { fieldId: "f2", value: "y" },
      ];

      const result = await repo.submit("form-id-check", snapshots, answers);

      for (const row of insertedResponseData) {
        expect(row.responseId).toBe(result.id);
      }
    });
  });

  describe("listByForm() stub", () => {
    it("returns empty paginated result (stub for Slice 6)", async () => {
      const repo = createResponseRepo(db);
      const result = await repo.listByForm("form-1", 1, 10);
      expect(result).toHaveProperty("data");
      expect(result).toHaveProperty("total");
      expect(Array.isArray(result.data)).toBe(true);
      expect(result.total).toBe(0);
    });
  });

  describe("countByForm() stub", () => {
    it("returns 0 (stub for Slice 6)", async () => {
      const repo = createResponseRepo(db);
      const count = await repo.countByForm("form-1");
      expect(count).toBe(0);
    });
  });

  describe("getById() stub", () => {
    it("returns null (stub for Slice 6)", async () => {
      const repo = createResponseRepo(db);
      const result = await repo.getById("response-1");
      expect(result).toBeNull();
    });
  });
});
