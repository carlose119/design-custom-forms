import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";

// ── Mock types ─────────────────────────────────────────────────────────────────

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

type MockResponseRow = {
  id: string;
  formId: string;
  submittedAt: Date;
};

type MockResponseDataRow = {
  id: string;
  responseId: string;
  fieldId: string;
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
};

// ── Shared mock helpers ────────────────────────────────────────────────────────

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
      update: vi.fn(),
      delete: vi.fn(),
      publish: vi.fn(),
      close: vi.fn(),
    },
    fields: {
      listByForm: vi.fn(async (_ownerId2: string, formId: string) => {
        const form = formStore.get(formId);
        if (!form || form.userId !== ownerId) return [];
        return (fieldStore.get(formId) ?? []).sort((a, b) => a.position - b.position);
      }),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      reorder: vi.fn(),
    },
  }));
}

/**
 * Build mock response repo for testing responses routes.
 * Stores data in-memory, enforces ownership via formStore.
 */
function makeMockResponseRepo(
  ownerId: string,
  formStore: Map<string, MockForm>,
  responseStore: Map<string, MockResponseRow[]>,
  dataStore: Map<string, MockResponseDataRow[]>
) {
  return {
    submit: vi.fn(async () => ({ id: "new-response-id" })),

    listByForm: vi.fn(async (formId: string, page: number, limit: number) => {
      const form = formStore.get(formId);
      if (!form || form.userId !== ownerId) {
        return { data: [], total: 0 };
      }
      const all = (responseStore.get(formId) ?? []).sort(
        (a, b) => b.submittedAt.getTime() - a.submittedAt.getTime()
      );
      const offset = (page - 1) * limit;
      const data = all.slice(offset, offset + limit);
      return { data, total: all.length };
    }),

    countByForm: vi.fn(async (formId: string) => {
      const form = formStore.get(formId);
      if (!form || form.userId !== ownerId) return 0;
      return (responseStore.get(formId) ?? []).length;
    }),

    getById: vi.fn(async (responseId: string) => {
      // Find which form has this response
      for (const [formId, rows] of responseStore) {
        const form = formStore.get(formId);
        if (!form || form.userId !== ownerId) continue;
        const row = rows.find((r) => r.id === responseId);
        if (row) {
          const data = (dataStore.get(responseId) ?? []).sort(
            (a, b) => a.fieldPosition - b.fieldPosition
          );
          return { ...row, data };
        }
      }
      return null;
    }),
  };
}

// ── App factory ────────────────────────────────────────────────────────────────

const OWNER_ID = "owner-1";
const OTHER_OWNER_ID = "owner-2";

let app: Hono;
let formStore: Map<string, MockForm>;
let fieldStore: Map<string, MockField[]>;
let responseStore: Map<string, MockResponseRow[]>;
let dataStore: Map<string, MockResponseDataRow[]>;

function makeApp(ownerId = OWNER_ID) {
  const mockWithOwner = makeMockWithOwner(ownerId, formStore, fieldStore);
  const mockResponseRepo = makeMockResponseRepo(ownerId, formStore, responseStore, dataStore);

  return createApp({
    authRepo: makeMockAuthRepo() as any,
    mailer: makeMockMailer(),
    lucia: makeMockLucia(ownerId) as any,
    withOwner: mockWithOwner as any,
    responseRepo: mockResponseRepo as any,
  });
}

function authHeader() {
  return { Cookie: "auth_session=mock-cookie-value" };
}

function seedForm(id: string, userId: string = OWNER_ID): MockForm {
  const form: MockForm = {
    id,
    userId,
    title: `Form ${id}`,
    description: null,
    slug: null,
    status: "published",
    closedMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  formStore.set(id, form);
  return form;
}

function seedResponse(formId: string, responseId: string, submittedAt?: Date): MockResponseRow {
  const row: MockResponseRow = {
    id: responseId,
    formId,
    submittedAt: submittedAt ?? new Date(),
  };
  const existing = responseStore.get(formId) ?? [];
  existing.push(row);
  responseStore.set(formId, existing);
  return row;
}

function seedResponseData(responseId: string, data: MockResponseDataRow[]) {
  dataStore.set(responseId, data);
}

beforeEach(() => {
  formStore = new Map();
  fieldStore = new Map();
  responseStore = new Map();
  dataStore = new Map();
  app = makeApp();
});

// ── GET /forms/:formId/responses ───────────────────────────────────────────────

describe("GET /forms/:formId/responses", () => {
  it("returns 401 when not authenticated", async () => {
    const res = await app.request("/forms/form-1/responses");
    expect(res.status).toBe(401);
  });

  it("returns 404 when form belongs to another user", async () => {
    seedForm("form-other", OTHER_OWNER_ID);

    const res = await app.request("/forms/form-other/responses", {
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });

  it("returns 404 when form does not exist", async () => {
    const res = await app.request("/forms/nonexistent/responses", {
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });

  it("returns 200 with paginated response list for owned form", async () => {
    seedForm("form-1");
    const now = new Date();
    seedResponse("form-1", "resp-1", new Date(now.getTime() - 2000));
    seedResponse("form-1", "resp-2", new Date(now.getTime() - 1000));

    const res = await app.request("/forms/form-1/responses", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toHaveProperty("data");
    expect(body).toHaveProperty("total");
    expect(body).toHaveProperty("page");
    expect(body).toHaveProperty("limit");
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("returns responses ordered by submittedAt DESC", async () => {
    seedForm("form-1");
    const now = new Date();
    seedResponse("form-1", "resp-old", new Date(now.getTime() - 5000));
    seedResponse("form-1", "resp-new", new Date(now.getTime() - 1000));

    const res = await app.request("/forms/form-1/responses", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    // newest first
    expect(body.data[0].id).toBe("resp-new");
    expect(body.data[1].id).toBe("resp-old");
  });

  it("supports page and limit query params", async () => {
    seedForm("form-1");
    const now = new Date();
    for (let i = 0; i < 5; i++) {
      seedResponse("form-1", `resp-${i}`, new Date(now.getTime() - i * 1000));
    }

    const res = await app.request("/forms/form-1/responses?page=1&limit=2", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.data).toHaveLength(2);
    expect(body.page).toBe(1);
    expect(body.limit).toBe(2);
  });

  it("defaults to page=1 and limit=20", async () => {
    seedForm("form-1");

    const res = await app.request("/forms/form-1/responses", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.page).toBe(1);
    expect(body.limit).toBe(20);
  });
});

// ── GET /forms/:formId/responses/:responseId ───────────────────────────────────

describe("GET /forms/:formId/responses/:responseId", () => {
  it("returns 401 when not authenticated", async () => {
    const res = await app.request("/forms/form-1/responses/resp-1");
    expect(res.status).toBe(401);
  });

  it("returns 404 when form belongs to another user", async () => {
    seedForm("form-other", OTHER_OWNER_ID);
    seedResponse("form-other", "resp-1");

    const res = await app.request("/forms/form-other/responses/resp-1", {
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });

  it("returns 404 when response does not exist", async () => {
    seedForm("form-1");

    const res = await app.request("/forms/form-1/responses/nonexistent", {
      headers: authHeader(),
    });
    expect(res.status).toBe(404);
  });

  it("returns 200 with full response data for owned form", async () => {
    seedForm("form-1");
    seedResponse("form-1", "resp-1");
    seedResponseData("resp-1", [
      { id: "d1", responseId: "resp-1", fieldId: "f1", fieldLabel: "Name", fieldPosition: 0, value: "Alice" },
      { id: "d2", responseId: "resp-1", fieldId: "f2", fieldLabel: "Email", fieldPosition: 1, value: "alice@example.com" },
    ]);

    const res = await app.request("/forms/form-1/responses/resp-1", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body).toHaveProperty("response");
    expect(body.response.id).toBe("resp-1");
    expect(Array.isArray(body.response.data)).toBe(true);
  });

  it("returns data sorted by fieldPosition ASC", async () => {
    seedForm("form-1");
    seedResponse("form-1", "resp-sorted");
    seedResponseData("resp-sorted", [
      { id: "d3", responseId: "resp-sorted", fieldId: "f3", fieldLabel: "Third", fieldPosition: 2, value: "c" },
      { id: "d1", responseId: "resp-sorted", fieldId: "f1", fieldLabel: "First", fieldPosition: 0, value: "a" },
      { id: "d2", responseId: "resp-sorted", fieldId: "f2", fieldLabel: "Second", fieldPosition: 1, value: "b" },
    ]);

    const res = await app.request("/forms/form-1/responses/resp-sorted", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    const positions = body.response.data.map((d: any) => d.fieldPosition);
    expect(positions).toEqual([0, 1, 2]);
  });
});

// ── GET /forms (list) — responseCount field ────────────────────────────────────

describe("GET /forms — responseCount", () => {
  it("includes responseCount for each form in the list", async () => {
    seedForm("form-with-responses");
    seedResponse("form-with-responses", "resp-1");
    seedResponse("form-with-responses", "resp-2");
    seedResponse("form-with-responses", "resp-3");

    const res = await app.request("/forms", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.forms).toHaveLength(1);
    expect(body.forms[0]).toHaveProperty("responseCount");
    expect(typeof body.forms[0].responseCount).toBe("number");
  });

  it("includes responseCount of 0 for forms with no responses", async () => {
    seedForm("form-no-responses");

    const res = await app.request("/forms", {
      headers: authHeader(),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.forms[0].responseCount).toBe(0);
  });
});
