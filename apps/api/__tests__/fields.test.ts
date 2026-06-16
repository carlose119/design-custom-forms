import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";

// ── Mock helpers ──────────────────────────────────────────────────────────────

type MockForm = {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  slug: string | null;
  status: "draft" | "published" | "closed";
  closedMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type MockField = {
  id: string;
  formId: string;
  type: string;
  label: string;
  required: boolean;
  options: string[] | null;
  position: number;
  createdAt: Date;
};

function makeMockAuthRepo() {
  return {
    findUserByEmail: vi.fn(async () => undefined),
    createUser: vi.fn(async () => ({ id: "user-1" })),
    createToken: vi.fn(async () => ({ rawToken: "tok" })),
    findUserById: vi.fn(async () => undefined),
    markTokenUsed: vi.fn(async () => {}),
    confirmEmail: vi.fn(async () => {}),
    updatePassword: vi.fn(async () => {}),
    deleteAllSessions: vi.fn(async () => {}),
    findToken: vi.fn(async () => undefined),
  };
}

function makeMockMailer() {
  return {
    sendConfirmation: vi.fn(async () => {}),
    sendReset: vi.fn(async () => {}),
  };
}

function makeMockLucia(ownerId = "owner-1") {
  return {
    createSession: vi.fn(async () => ({ id: "session-id" })),
    createSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "mock-cookie-value",
      attributes: { httpOnly: true, sameSite: "lax" as const, path: "/" },
    })),
    invalidateSession: vi.fn(async () => {}),
    validateSession: vi.fn(async () => ({
      session: { id: "session-id" },
      user: { id: ownerId },
    })),
    sessionCookieName: "auth_session",
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: { httpOnly: true, maxAge: 0, path: "/" },
    })),
  };
}

function makeMockWithOwner(
  ownerId: string,
  formStore: Map<string, MockForm>,
  fieldStore: Map<string, MockField[]>
) {
  return vi.fn((_db: unknown, _ownerId: string) => ({
    forms: {
      list: vi.fn(async () =>
        [...formStore.values()].filter((f) => f.userId === ownerId)
      ),
      byId: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        return form && form.userId === ownerId ? form : null;
      }),
      create: vi.fn(async (_ownerId2: string, data: { title: string }) => {
        const id = `form-${Date.now()}`;
        const form: MockForm = {
          id,
          userId: ownerId,
          title: data.title,
          description: null,
          slug: null,
          status: "draft",
          closedMessage: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        formStore.set(id, form);
        return form;
      }),
      update: vi.fn(async (_ownerId2: string, id: string, data: Partial<MockForm>) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        const updated = { ...form, ...data };
        formStore.set(id, updated);
        return updated;
      }),
      delete: vi.fn(async (_ownerId2: string, id: string) => {
        formStore.delete(id);
        fieldStore.delete(id);
      }),
      publish: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        const published = { ...form, status: "published" as const, slug: `slug-${id}` };
        formStore.set(id, published);
        return published;
      }),
      close: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        const closed = { ...form, status: "closed" as const };
        formStore.set(id, closed);
        return closed;
      }),
    },
    fields: {
      listByForm: vi.fn(async (_ownerId2: string, formId: string) => {
        const form = formStore.get(formId);
        if (!form || form.userId !== ownerId) return [];
        return (fieldStore.get(formId) ?? []).sort((a, b) => a.position - b.position);
      }),
      create: vi.fn(
        async (
          _ownerId2: string,
          formId: string,
          data: Omit<MockField, "id" | "formId" | "createdAt">
        ) => {
          // Validate form ownership first
          const form = formStore.get(formId);
          if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");

          const id = `field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const field: MockField = {
            id,
            formId,
            ...data,
            createdAt: new Date(),
          };
          const existing = fieldStore.get(formId) ?? [];
          existing.push(field);
          fieldStore.set(formId, existing);
          return field;
        }
      ),
      update: vi.fn(
        async (
          _ownerId2: string,
          formId: string,
          fieldId: string,
          data: Partial<MockField>
        ) => {
          const fields = fieldStore.get(formId) ?? [];
          const idx = fields.findIndex((f) => f.id === fieldId);
          if (idx === -1) throw new Error("NOT_FOUND");
          fields[idx] = { ...fields[idx], ...data };
          fieldStore.set(formId, fields);
          return fields[idx];
        }
      ),
      delete: vi.fn(async (_ownerId2: string, formId: string, fieldId: string) => {
        const fields = fieldStore.get(formId) ?? [];
        fieldStore.set(formId, fields.filter((f) => f.id !== fieldId));
      }),
      reorder: vi.fn(
        async (_ownerId2: string, formId: string, orderedIds: string[]) => {
          const fields = fieldStore.get(formId) ?? [];
          const currentIds = new Set(fields.map((f) => f.id));
          const providedIds = new Set(orderedIds);
          if (
            currentIds.size !== providedIds.size ||
            [...currentIds].some((id) => !providedIds.has(id))
          ) {
            throw new Error("REORDER_MISMATCH");
          }
          orderedIds.forEach((id, position) => {
            const field = fields.find((f) => f.id === id);
            if (field) field.position = position;
          });
          fieldStore.set(formId, fields);
        }
      ),
    },
  }));
}

// ── Shared state ──────────────────────────────────────────────────────────────

const OWNER_ID = "owner-1";

let app: Hono;
let formStore: Map<string, MockForm>;
let fieldStore: Map<string, MockField[]>;

function makeApp() {
  const mockWithOwner = makeMockWithOwner(OWNER_ID, formStore, fieldStore);
  return createApp({
    authRepo: makeMockAuthRepo() as any,
    mailer: makeMockMailer(),
    lucia: makeMockLucia(OWNER_ID) as any,
    withOwner: mockWithOwner as any,
  });
}

function authHeader() {
  return { Cookie: "auth_session=mock-cookie-value" };
}

function seedForm(id = "form-1") {
  formStore.set(id, {
    id,
    userId: OWNER_ID,
    title: "Test Form",
    description: null,
    slug: null,
    status: "draft",
    closedMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  fieldStore.set(id, []);
  return id;
}

beforeEach(() => {
  formStore = new Map();
  fieldStore = new Map();
  app = makeApp();
});

// ── POST /forms/:formId/fields (create) ───────────────────────────────────────

describe("POST /forms/:formId/fields", () => {
  const FIELD_TYPES = ["text", "email", "number", "textarea", "radio", "checkbox"] as const;

  for (const type of FIELD_TYPES) {
    it(`creates a ${type} field`, async () => {
      const formId = seedForm();
      const body: Record<string, unknown> = { type, label: `${type} field`, required: false };
      if (type === "radio" || type === "checkbox") {
        body.options = ["Option A", "Option B"];
      }

      const res = await app.request(`/forms/${formId}/fields`, {
        method: "POST",
        headers: { ...authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(res.status).toBe(201);
      const json = (await res.json()) as any;
      expect(json.field.type).toBe(type);
      expect(json.field.formId).toBe(formId);
    });
  }

  it("returns 400 when type is invalid", async () => {
    const formId = seedForm();
    const res = await app.request(`/forms/${formId}/fields`, {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ type: "date", label: "When?" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when label is missing", async () => {
    const formId = seedForm();
    const res = await app.request(`/forms/${formId}/fields`, {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ type: "text" }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 404 when form does not exist or belongs to another user", async () => {
    const res = await app.request("/forms/nonexistent/fields", {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ type: "text", label: "Name" }),
    });
    expect(res.status).toBe(404);
  });
});

// ── PUT /forms/:formId/fields/:fieldId (update) ───────────────────────────────

describe("PUT /forms/:formId/fields/:fieldId", () => {
  it("updates the field label", async () => {
    const formId = seedForm();
    const field: MockField = {
      id: "field-abc",
      formId,
      type: "text",
      label: "Old Label",
      required: false,
      options: null,
      position: 0,
      createdAt: new Date(),
    };
    fieldStore.set(formId, [field]);

    const res = await app.request(`/forms/${formId}/fields/field-abc`, {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ label: "New Label" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.field.label).toBe("New Label");
  });

  it("returns 404 when fieldId does not exist", async () => {
    const formId = seedForm();
    const res = await app.request(`/forms/${formId}/fields/nonexistent`, {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ label: "New" }),
    });
    expect(res.status).toBe(404);
  });
});

// ── DELETE /forms/:formId/fields/:fieldId ─────────────────────────────────────

describe("DELETE /forms/:formId/fields/:fieldId", () => {
  it("deletes the field and returns 204", async () => {
    const formId = seedForm();
    const field: MockField = {
      id: "field-del",
      formId,
      type: "text",
      label: "Delete me",
      required: false,
      options: null,
      position: 0,
      createdAt: new Date(),
    };
    fieldStore.set(formId, [field]);

    const res = await app.request(`/forms/${formId}/fields/field-del`, {
      method: "DELETE",
      headers: authHeader(),
    });
    expect(res.status).toBe(204);
    expect(fieldStore.get(formId)).toHaveLength(0);
  });
});

// ── PUT /forms/:formId/fields/reorder ─────────────────────────────────────────

describe("PUT /forms/:formId/fields/reorder", () => {
  it("reorders fields and returns 204 on happy path", async () => {
    const formId = seedForm();
    const fields: MockField[] = [
      { id: "f1", formId, type: "text", label: "A", required: false, options: null, position: 0, createdAt: new Date() },
      { id: "f2", formId, type: "text", label: "B", required: false, options: null, position: 1, createdAt: new Date() },
      { id: "f3", formId, type: "text", label: "C", required: false, options: null, position: 2, createdAt: new Date() },
    ];
    fieldStore.set(formId, fields);

    const res = await app.request(`/forms/${formId}/fields/reorder`, {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: ["f3", "f1", "f2"] }),
    });
    expect(res.status).toBe(204);

    // Verify new order
    const sorted = (fieldStore.get(formId) ?? []).sort((a, b) => a.position - b.position);
    expect(sorted.map((f) => f.id)).toEqual(["f3", "f1", "f2"]);
  });

  it("returns 400 when orderedIds has extra IDs (not in form)", async () => {
    const formId = seedForm();
    const fields: MockField[] = [
      { id: "f1", formId, type: "text", label: "A", required: false, options: null, position: 0, createdAt: new Date() },
    ];
    fieldStore.set(formId, fields);

    const res = await app.request(`/forms/${formId}/fields/reorder`, {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: ["f1", "f-extra"] }),
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when orderedIds is missing some IDs", async () => {
    const formId = seedForm();
    const fields: MockField[] = [
      { id: "f1", formId, type: "text", label: "A", required: false, options: null, position: 0, createdAt: new Date() },
      { id: "f2", formId, type: "text", label: "B", required: false, options: null, position: 1, createdAt: new Date() },
    ];
    fieldStore.set(formId, fields);

    const res = await app.request(`/forms/${formId}/fields/reorder`, {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: ["f1"] }),
    });
    expect(res.status).toBe(400);
  });
});

// ── GET /forms/:formId/fields (list) ─────────────────────────────────────────

describe("GET /forms/:formId/fields", () => {
  it("returns fields ordered by position", async () => {
    const formId = seedForm();
    const fields: MockField[] = [
      { id: "f2", formId, type: "text", label: "B", required: false, options: null, position: 1, createdAt: new Date() },
      { id: "f1", formId, type: "text", label: "A", required: false, options: null, position: 0, createdAt: new Date() },
    ];
    fieldStore.set(formId, fields);

    const res = await app.request(`/forms/${formId}/fields`, { headers: authHeader() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.fields[0].id).toBe("f1");
    expect(body.fields[1].id).toBe("f2");
  });

  it("returns 401 when not authenticated", async () => {
    const formId = seedForm();
    const res = await app.request(`/forms/${formId}/fields`);
    expect(res.status).toBe(401);
  });
});
