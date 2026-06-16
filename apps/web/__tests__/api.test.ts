/**
 * Unit tests for apps/web/lib/api.ts
 * TDD RED phase — written before implementation.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// We test the module by mocking globalThis.fetch
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Import after stubbing so module picks up the mock
const { apiFetch, getForms, createForm, deleteForm, publishForm, closeForm, getFields, createField, updateField, deleteField, reorderFields } =
  await import("../lib/api.js");

function mockResponse(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

beforeEach(() => {
  vi.clearAllMocks();
  // Set env
  process.env["NEXT_PUBLIC_API_URL"] = "http://localhost:3001";
});

describe("apiFetch", () => {
  it("calls fetch with correct base URL and includes credentials", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { forms: [] }));
    await apiFetch("/forms");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms",
      expect.objectContaining({ credentials: "include" })
    );
  });

  it("returns parsed JSON body on success", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { forms: [{ id: "1" }] }));
    const result = await apiFetch<{ forms: { id: string }[] }>("/forms");
    expect(result.forms).toHaveLength(1);
    expect(result.forms[0]?.id).toBe("1");
  });

  it("throws on non-2xx with parsed error body", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(404, { error: { code: "NOT_FOUND", message: "Not found" } })
    );
    await expect(apiFetch("/forms/bad-id")).rejects.toThrow();
  });

  it("throws with status code in error on non-2xx", async () => {
    mockFetch.mockResolvedValueOnce(
      mockResponse(401, { error: { code: "UNAUTHENTICATED", message: "Unauthorized" } })
    );
    try {
      await apiFetch("/forms");
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect((err as any).status).toBe(401);
    }
  });
});

describe("getForms", () => {
  it("calls GET /forms", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { forms: [] }));
    await getForms("mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms",
      expect.objectContaining({ method: "GET" })
    );
  });
});

describe("createForm", () => {
  it("calls POST /forms with correct body", async () => {
    const form = { id: "1", title: "Test", status: "draft" };
    mockFetch.mockResolvedValueOnce(mockResponse(201, { form }));
    const result = await createForm({ title: "Test" }, "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ title: "Test" }),
      })
    );
    expect(result.form.title).toBe("Test");
  });
});

describe("deleteForm", () => {
  it("calls DELETE /forms/:id", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 204, json: async () => null, text: async () => "" } as unknown as Response);
    await deleteForm("form-1", "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("publishForm", () => {
  it("calls POST /forms/:id/publish", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { form: { id: "1", status: "published" } }));
    await publishForm("form-1", "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/publish",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("closeForm", () => {
  it("calls POST /forms/:id/close", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { form: { id: "1", status: "closed" } }));
    await closeForm("form-1", "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/close",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("getFields", () => {
  it("calls GET /forms/:formId/fields", async () => {
    mockFetch.mockResolvedValueOnce(mockResponse(200, { fields: [] }));
    await getFields("form-1", "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/fields",
      expect.objectContaining({ method: "GET" })
    );
  });
});

describe("createField", () => {
  it("calls POST /forms/:formId/fields", async () => {
    const field = { id: "f1", type: "text", label: "Name", required: false };
    mockFetch.mockResolvedValueOnce(mockResponse(201, { field }));
    await createField("form-1", { type: "text", label: "Name" }, "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/fields",
      expect.objectContaining({ method: "POST" })
    );
  });
});

describe("updateField", () => {
  it("calls PUT /forms/:formId/fields/:fieldId", async () => {
    const field = { id: "f1", label: "Updated" };
    mockFetch.mockResolvedValueOnce(mockResponse(200, { field }));
    await updateField("form-1", "f1", { label: "Updated" }, "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/fields/f1",
      expect.objectContaining({ method: "PUT" })
    );
  });
});

describe("deleteField", () => {
  it("calls DELETE /forms/:formId/fields/:fieldId", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 204, json: async () => null, text: async () => "" } as unknown as Response);
    await deleteField("form-1", "f1", "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/fields/f1",
      expect.objectContaining({ method: "DELETE" })
    );
  });
});

describe("reorderFields", () => {
  it("calls PUT /forms/:formId/fields/reorder with orderedIds", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, status: 204, json: async () => null, text: async () => "" } as unknown as Response);
    await reorderFields("form-1", ["f2", "f1"], "mock-session");
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/forms/form-1/fields/reorder",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ orderedIds: ["f2", "f1"] }),
      })
    );
  });
});
