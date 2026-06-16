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

/**
 * Build a minimal Lucia mock with a configurable session → userId mapping.
 * By default validates as ownerId "owner-1".
 */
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

/** Build a withOwner mock that stores forms and fields in-memory. */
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
      create: vi.fn(
        async (_ownerId2: string, data: { title: string; description?: string }) => {
          const id = `form-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const form: MockForm = {
            id,
            userId: ownerId,
            title: data.title,
            description: data.description ?? null,
            slug: null,
            status: "draft",
            closedMessage: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          formStore.set(id, form);
          return form;
        }
      ),
      update: vi.fn(
        async (_ownerId2: string, id: string, data: Partial<MockForm>) => {
          const form = formStore.get(id);
          if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
          const updated = { ...form, ...data, updatedAt: new Date() };
          formStore.set(id, updated);
          return updated;
        }
      ),
      delete: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        formStore.delete(id);
        fieldStore.delete(id);
      }),
      publish: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        const published = {
          ...form,
          status: "published" as const,
          slug: form.slug ?? `form-${id.slice(-4)}`,
          updatedAt: new Date(),
        };
        formStore.set(id, published);
        return published;
      }),
      close: vi.fn(async (_ownerId2: string, id: string) => {
        const form = formStore.get(id);
        if (!form || form.userId !== ownerId) throw new Error("NOT_FOUND");
        const closed = { ...form, status: "closed" as const, updatedAt: new Date() };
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
        const filtered = fields.filter((f) => f.id !== fieldId);
        fieldStore.set(formId, filtered);
      }),
      reorder: vi.fn(
        async (_ownerId2: string, formId: string, orderedIds: string[]) => {
          const fields = fieldStore.get(formId) ?? [];
          // Validate all IDs match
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

let app: Hono;
let formStore: Map<string, MockForm>;
let fieldStore: Map<string, MockField[]>;

const OWNER_ID = "owner-1";
const OTHER_OWNER_ID = "owner-2";

function makeApp(ownerId = OWNER_ID) {
  const mockWithOwner = makeMockWithOwner(ownerId, formStore, fieldStore);
  return createApp({
    authRepo: makeMockAuthRepo() as any,
    mailer: makeMockMailer(),
    lucia: makeMockLucia(ownerId) as any,
    withOwner: mockWithOwner as any,
  });
}

function authHeader() {
  // The cookie value doesn't matter — mock Lucia validates any session
  return { Cookie: "auth_session=mock-cookie-value" };
}

beforeEach(() => {
  formStore = new Map();
  fieldStore = new Map();
  app = makeApp();
});

// ── GET /forms (list) ─────────────────────────────────────────────────────────

describe("GET /forms", () => {
  it("returns empty array when no forms exist", async () => {
    const res = await app.request("/forms", { headers: authHeader() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.forms).toEqual([]);
  });

  it("returns only forms belonging to the authenticated user", async () => {
    // Seed form for owner-1
    formStore.set("form-1", {
      id: "form-1",
      userId: OWNER_ID,
      title: "My Form",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // Seed form for owner-2 (should NOT appear)
    formStore.set("form-2", {
      id: "form-2",
      userId: OTHER_OWNER_ID,
      title: "Other Form",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms", { headers: authHeader() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.forms).toHaveLength(1);
    expect(body.forms[0].id).toBe("form-1");
  });

  it("returns 401 when not authenticated", async () => {
    const res = await app.request("/forms");
    expect(res.status).toBe(401);
  });
});

// ── POST /forms (create) ──────────────────────────────────────────────────────

describe("POST /forms", () => {
  it("creates a form with title and returns 201", async () => {
    const res = await app.request("/forms", {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: "New Form" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.form).toMatchObject({ title: "New Form", status: "draft" });
  });

  it("creates a form with title and optional description", async () => {
    const res = await app.request("/forms", {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Contact Us", description: "Fill it out" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.form.description).toBe("Fill it out");
  });

  it("returns 400 when title is missing", async () => {
    const res = await app.request("/forms", {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ description: "No title" }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 400 when title is empty string", async () => {
    const res = await app.request("/forms", {
      method: "POST",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: "" }),
    });
    expect(res.status).toBe(400);
  });
});

// ── GET /forms/:id ────────────────────────────────────────────────────────────

describe("GET /forms/:id", () => {
  it("returns the form when it belongs to the user", async () => {
    formStore.set("form-mine", {
      id: "form-mine",
      userId: OWNER_ID,
      title: "Mine",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-mine", { headers: authHeader() });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.form.id).toBe("form-mine");
  });

  it("returns 404 when the form belongs to another user", async () => {
    formStore.set("form-other", {
      id: "form-other",
      userId: OTHER_OWNER_ID,
      title: "Not mine",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-other", { headers: authHeader() });
    expect(res.status).toBe(404);
  });

  it("returns 404 when the form does not exist", async () => {
    const res = await app.request("/forms/nonexistent", { headers: authHeader() });
    expect(res.status).toBe(404);
  });
});

// ── PUT /forms/:id (update) ───────────────────────────────────────────────────

describe("PUT /forms/:id", () => {
  it("updates the form title", async () => {
    formStore.set("form-u", {
      id: "form-u",
      userId: OWNER_ID,
      title: "Old Title",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-u", {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: "New Title" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.form.title).toBe("New Title");
  });

  it("returns 404 when the form belongs to another user", async () => {
    formStore.set("form-other-u", {
      id: "form-other-u",
      userId: OTHER_OWNER_ID,
      title: "Not mine",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-other-u", {
      method: "PUT",
      headers: { ...authHeader(), "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Hijacked" }),
    });
    expect(res.status).toBe(404);
  });
});

// ── DELETE /forms/:id ─────────────────────────────────────────────────────────

describe("DELETE /forms/:id", () => {
  it("deletes the form and returns 204", async () => {
    formStore.set("form-d", {
      id: "form-d",
      userId: OWNER_ID,
      title: "To delete",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-d", {
      method: "DELETE",
      headers: authHeader(),
    });
    expect(res.status).toBe(204);
    expect(formStore.has("form-d")).toBe(false);
  });

  it("returns 404 when the form belongs to another user", async () => {
    formStore.set("form-other-d", {
      id: "form-other-d",
      userId: OTHER_OWNER_ID,
      title: "Not mine",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-other-d", {
      method: "DELETE",
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });
});

// ── POST /forms/:id/publish ───────────────────────────────────────────────────

describe("POST /forms/:id/publish", () => {
  it("publishes a form with fields and generates a slug", async () => {
    formStore.set("form-p", {
      id: "form-p",
      userId: OWNER_ID,
      title: "My Survey",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // Add at least one field
    fieldStore.set("form-p", [
      {
        id: "field-1",
        formId: "form-p",
        type: "text",
        label: "Name",
        required: true,
        options: null,
        position: 0,
        createdAt: new Date(),
      },
    ]);

    const res = await app.request("/forms/form-p/publish", {
      method: "POST",
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.form.status).toBe("published");
    expect(body.form.slug).toBeTruthy();
  });

  it("returns 422 when trying to publish a form with no fields", async () => {
    formStore.set("form-empty", {
      id: "form-empty",
      userId: OWNER_ID,
      title: "Empty Form",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    // No fields added

    const res = await app.request("/forms/form-empty/publish", {
      method: "POST",
      headers: authHeader(),
    });
    expect(res.status).toBe(422);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("NO_FIELDS");
  });

  it("returns 404 when the form belongs to another user", async () => {
    formStore.set("form-other-p", {
      id: "form-other-p",
      userId: OTHER_OWNER_ID,
      title: "Not mine",
      description: null,
      slug: null,
      status: "draft",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-other-p/publish", {
      method: "POST",
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });
});

// ── POST /forms/:id/close ─────────────────────────────────────────────────────

describe("POST /forms/:id/close", () => {
  it("closes a published form", async () => {
    formStore.set("form-c", {
      id: "form-c",
      userId: OWNER_ID,
      title: "Closeable",
      description: null,
      slug: "closeable-form",
      status: "published",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-c/close", {
      method: "POST",
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.form.status).toBe("closed");
  });

  it("returns 404 when the form belongs to another user", async () => {
    formStore.set("form-other-c", {
      id: "form-other-c",
      userId: OTHER_OWNER_ID,
      title: "Not mine",
      description: null,
      slug: null,
      status: "published",
      closedMessage: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await app.request("/forms/form-other-c/close", {
      method: "POST",
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });
});
