import { describe, it, expect, vi, beforeEach } from "vitest";
import { createApp } from "../src/app.js";
import type { Hono } from "hono";

// ── Types ──────────────────────────────────────────────────────────────────────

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
  type: "text" | "email" | "number" | "textarea" | "radio" | "checkbox";
  label: string;
  required: boolean;
  options: string[] | null;
  position: number;
  createdAt: Date;
};

type MockResponse = {
  id: string;
  formId: string;
  submittedAt: Date;
};

type MockResponseData = {
  id: string;
  responseId: string;
  fieldId: string;
  fieldLabel: string;
  fieldPosition: number;
  value: string | null;
};

// ── Mock helpers ───────────────────────────────────────────────────────────────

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

function makeMockLucia() {
  return {
    createSession: vi.fn(async () => ({ id: "session-id" })),
    createSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "mock-cookie-value",
      attributes: { httpOnly: true, sameSite: "lax" as const, path: "/" },
    })),
    invalidateSession: vi.fn(async () => {}),
    validateSession: vi.fn(async () => ({
      session: null,
      user: null,
    })),
    sessionCookieName: "auth_session",
    createBlankSessionCookie: vi.fn(() => ({
      name: "auth_session",
      value: "",
      attributes: { httpOnly: true, maxAge: 0, path: "/" },
    })),
  };
}

// ── In-memory stores ───────────────────────────────────────────────────────────

let formStore: Map<string, MockForm>;
let fieldStore: Map<string, MockField[]>;
let responseStore: MockResponse[];
let responseDataStore: MockResponseData[];

function makePublicRepo() {
  return {
    /** Fetch a form by slug — no auth required. */
    getFormBySlug: vi.fn(async (slug: string) => {
      for (const form of formStore.values()) {
        if (form.slug === slug) return form;
      }
      return null;
    }),
    /** Fetch all fields for a form (public, no auth). */
    getFieldsByFormId: vi.fn(async (formId: string) => {
      return (fieldStore.get(formId) ?? []).sort((a, b) => a.position - b.position);
    }),
  };
}

function makeResponseRepo() {
  return {
    submit: vi.fn(
      async (
        formId: string,
        fieldSnapshots: Array<{ fieldId: string; fieldLabel: string; fieldPosition: number }>,
        answers: Array<{ fieldId: string; value: string }>
      ) => {
        const id = `response-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const response: MockResponse = { id, formId, submittedAt: new Date() };
        responseStore.push(response);

        for (const snapshot of fieldSnapshots) {
          const answer = answers.find((a) => a.fieldId === snapshot.fieldId);
          responseDataStore.push({
            id: `rd-${Math.random().toString(36).slice(2, 8)}`,
            responseId: id,
            fieldId: snapshot.fieldId,
            fieldLabel: snapshot.fieldLabel,
            fieldPosition: snapshot.fieldPosition,
            value: answer?.value ?? null,
          });
        }

        return { id };
      }
    ),
    listByForm: vi.fn(async () => ({ data: [], total: 0 })),
    countByForm: vi.fn(async () => 0),
    getById: vi.fn(async () => null),
  };
}

// ── App factory ────────────────────────────────────────────────────────────────

let app: Hono;
let publicRepo: ReturnType<typeof makePublicRepo>;
let responseRepo: ReturnType<typeof makeResponseRepo>;

beforeEach(() => {
  formStore = new Map();
  fieldStore = new Map();
  responseStore = [];
  responseDataStore = [];
  publicRepo = makePublicRepo();
  responseRepo = makeResponseRepo();

  app = createApp({
    authRepo: makeMockAuthRepo() as any,
    mailer: makeMockMailer(),
    lucia: makeMockLucia() as any,
    publicRepo: publicRepo as any,
    responseRepo: responseRepo as any,
  });
});

// ── Helper: seed forms ─────────────────────────────────────────────────────────

function seedForm(overrides: Partial<MockForm> = {}): MockForm {
  const form: MockForm = {
    id: "form-pub-1",
    userId: "owner-1",
    title: "My Public Form",
    description: null,
    slug: "my-public-form",
    status: "published",
    closedMessage: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
  formStore.set(form.id, form);
  return form;
}

function seedFields(formId: string, fields: Partial<MockField>[] = []): MockField[] {
  const result: MockField[] = fields.map((f, i) => ({
    id: `field-${i + 1}`,
    formId,
    type: "text" as const,
    label: `Field ${i + 1}`,
    required: false,
    options: null,
    position: i,
    createdAt: new Date(),
    ...f,
  }));
  fieldStore.set(formId, result);
  return result;
}

// ── GET /public/forms/:slug ────────────────────────────────────────────────────

describe("GET /public/forms/:slug", () => {
  it("returns 200 with form + fields when form is published", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Name", type: "text", required: true, position: 0 },
      { id: "f2", label: "Email", type: "email", required: true, position: 1 },
    ]);

    const res = await app.request("/public/forms/my-public-form");
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.form.slug).toBe("my-public-form");
    expect(body.form.status).toBe("published");
    expect(body.fields).toHaveLength(2);
  });

  it("returns 200 with status:closed and closedMessage when form is closed", async () => {
    seedForm({
      status: "closed",
      closedMessage: "This form is no longer accepting responses.",
    });

    const res = await app.request("/public/forms/my-public-form");
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.status).toBe("closed");
    expect(body.closedMessage).toBe("This form is no longer accepting responses.");
    // Should NOT include form + fields in the closed payload
    expect(body.fields).toBeUndefined();
  });

  it("returns 200 with default closedMessage when form is closed and message is null", async () => {
    seedForm({ status: "closed", closedMessage: null });

    const res = await app.request("/public/forms/my-public-form");
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.status).toBe("closed");
    expect(body.closedMessage).toBeTruthy();
  });

  it("returns 404 when form does not exist", async () => {
    const res = await app.request("/public/forms/nonexistent-slug");
    expect(res.status).toBe(404);
  });

  it("returns 404 when form exists but is in draft status", async () => {
    seedForm({ status: "draft", slug: "my-public-form" });

    const res = await app.request("/public/forms/my-public-form");
    expect(res.status).toBe(404);
  });
});

// ── POST /public/forms/:slug/submit ───────────────────────────────────────────

describe("POST /public/forms/:slug/submit", () => {
  it("returns 201 with responseId on valid submission", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Name", type: "text", required: true, position: 0 },
      { id: "f2", label: "Email", type: "email", required: false, position: 1 },
    ]);

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [
          { fieldId: "f1", value: "Alice" },
          { fieldId: "f2", value: "alice@example.com" },
        ],
      }),
    });

    expect(res.status).toBe(201);
    const body = (await res.json()) as any;
    expect(body.responseId).toBeTruthy();
  });

  it("stores field_label and field_position snapshots at submit time (INV-2)", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Original Label", type: "text", required: false, position: 0 },
    ]);

    await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [{ fieldId: "f1", value: "test value" }],
      }),
    });

    // Verify responseRepo.submit was called with the correct snapshot
    expect(responseRepo.submit).toHaveBeenCalledOnce();
    const [_formId, snapshots, _answers] = (responseRepo.submit as any).mock.calls[0];
    const snapshot = snapshots.find((s: any) => s.fieldId === "f1");
    expect(snapshot).toBeDefined();
    expect(snapshot.fieldLabel).toBe("Original Label");
    expect(snapshot.fieldPosition).toBe(0);
  });

  it("returns 422 when a required field is missing", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Name", type: "text", required: true, position: 0 },
    ]);

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [{ fieldId: "f1", value: "" }],
      }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 422 when an email field has an invalid email format", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Email", type: "email", required: true, position: 0 },
    ]);

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [{ fieldId: "f1", value: "not-an-email" }],
      }),
    });

    expect(res.status).toBe(422);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("VALIDATION");
  });

  it("returns 422 when a number field has a non-numeric value", async () => {
    const form = seedForm();
    seedFields(form.id, [
      { id: "f1", label: "Age", type: "number", required: true, position: 0 },
    ]);

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [{ fieldId: "f1", value: "not-a-number" }],
      }),
    });

    expect(res.status).toBe(422);
  });

  it("returns 409 when form is closed", async () => {
    seedForm({ status: "closed" });

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responses: [] }),
    });

    expect(res.status).toBe(409);
    const body = (await res.json()) as any;
    expect(body.error.code).toBe("FORM_CLOSED");
  });

  it("returns 404 when form does not exist", async () => {
    const res = await app.request("/public/forms/nonexistent/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responses: [] }),
    });

    expect(res.status).toBe(404);
  });

  it("returns 404 when form is in draft status", async () => {
    seedForm({ status: "draft" });

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ responses: [] }),
    });

    expect(res.status).toBe(404);
  });

  it("serializes checkbox array values as JSON string in response_data", async () => {
    const form = seedForm();
    seedFields(form.id, [
      {
        id: "f1",
        label: "Interests",
        type: "checkbox",
        required: true,
        position: 0,
        options: ["Sports", "Music", "Tech"],
      },
    ]);

    const res = await app.request("/public/forms/my-public-form/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        responses: [{ fieldId: "f1", value: ["Sports", "Music"] }],
      }),
    });

    expect(res.status).toBe(201);
    const [_formId, _snapshots, answers] = (responseRepo.submit as any).mock.calls[0];
    const answer = answers.find((a: any) => a.fieldId === "f1");
    // Arrays must be serialized as JSON string for storage
    expect(typeof answer.value).toBe("string");
    expect(JSON.parse(answer.value)).toEqual(["Sports", "Music"]);
  });
});
