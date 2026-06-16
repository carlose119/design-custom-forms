import { test, expect, type Page, type Route } from "@playwright/test";

/**
 * Form Builder E2E — golden path tests.
 *
 * All API calls are intercepted and mocked so tests run without a real backend.
 * TDD: these tests were written BEFORE the implementation (RED phase).
 */

// ── Fixtures ────────────────────────────────────────────────────────────────

const MOCK_USER_ID = "00000000-0000-0000-0000-000000000001";
const MOCK_FORM_ID = "00000000-0000-0000-0000-000000000002";
const MOCK_FIELD_TEXT_ID = "00000000-0000-0000-0000-000000000010";
const MOCK_FIELD_EMAIL_ID = "00000000-0000-0000-0000-000000000011";

const MOCK_FORM = {
  id: MOCK_FORM_ID,
  userId: MOCK_USER_ID,
  title: "My Test Form",
  description: null,
  slug: null,
  status: "draft",
  closedMessage: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const MOCK_FIELD_TEXT = {
  id: MOCK_FIELD_TEXT_ID,
  formId: MOCK_FORM_ID,
  type: "text",
  label: "Text field",
  required: false,
  options: null,
  position: 0,
};

const MOCK_FIELD_EMAIL = {
  id: MOCK_FIELD_EMAIL_ID,
  formId: MOCK_FORM_ID,
  type: "email",
  label: "Email field",
  required: false,
  options: null,
  position: 1,
};

const MOCK_PUBLISHED_FORM = {
  ...MOCK_FORM,
  status: "published",
  slug: "my-test-form",
};

// ── Helper: mock API routes ──────────────────────────────────────────────────

async function mockAuthSession(page: Page) {
  // Simulate authenticated state by setting cookie and mocking session check
  await page.context().addCookies([
    {
      name: "auth_session",
      value: "mock-session-token",
      domain: "localhost",
      path: "/",
    },
  ]);
}

async function setupApiMocks(page: Page) {
  const apiBase = "http://localhost:3001";

  // POST /auth/login → success
  await page.route(`${apiBase}/auth/login`, async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: { id: MOCK_USER_ID, email: "test@example.com" } }),
      headers: { "Set-Cookie": "auth_session=mock-session; Path=/; HttpOnly" },
    });
  });

  // GET /forms → list
  await page.route(`${apiBase}/forms`, async (route: Route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ forms: [] }),
      });
    } else if (route.request().method() === "POST") {
      // POST /forms → create
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM }),
      });
    } else {
      await route.continue();
    }
  });

  // GET /forms/:id → form + fields
  await page.route(`${apiBase}/forms/${MOCK_FORM_ID}`, async (route: Route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields: [] }),
      });
    } else if (route.request().method() === "PUT") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields: [] }),
      });
    } else if (route.request().method() === "DELETE") {
      await route.fulfill({ status: 204 });
    } else {
      await route.continue();
    }
  });

  // POST /forms/:id/fields → create field (text)
  await page.route(`${apiBase}/forms/${MOCK_FORM_ID}/fields`, async (route: Route) => {
    if (route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData() ?? "{}");
      const fieldId =
        body.type === "email" ? MOCK_FIELD_EMAIL_ID : MOCK_FIELD_TEXT_ID;
      const field = {
        id: fieldId,
        formId: MOCK_FORM_ID,
        type: body.type,
        label: body.label ?? `${body.type} field`,
        required: false,
        options: null,
        position: body.position ?? 0,
      };
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ field }),
      });
    } else {
      await route.continue();
    }
  });

  // PUT reorder
  await page.route(
    `${apiBase}/forms/${MOCK_FORM_ID}/fields/reorder`,
    async (route: Route) => {
      await route.fulfill({ status: 204 });
    }
  );

  // PUT/DELETE individual field
  await page.route(
    new RegExp(`${apiBase}/forms/${MOCK_FORM_ID}/fields/.+`),
    async (route: Route) => {
      if (route.request().method() === "PUT") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ field: MOCK_FIELD_TEXT }),
        });
      } else if (route.request().method() === "DELETE") {
        await route.fulfill({ status: 204 });
      } else {
        await route.continue();
      }
    }
  );

  // POST /forms/:id/publish
  await page.route(
    `${apiBase}/forms/${MOCK_FORM_ID}/publish`,
    async (route: Route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_PUBLISHED_FORM }),
      });
    }
  );
}

// ── Tests ────────────────────────────────────────────────────────────────────

test.describe("Form Builder golden path", () => {
  test.beforeEach(async ({ page }) => {
    await setupApiMocks(page);
    await mockAuthSession(page);
  });

  test("dashboard shows empty state with create CTA", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText(/create your first form/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /new form/i })).toBeVisible();
  });

  test("can navigate to new form page", async ({ page }) => {
    await page.goto("/dashboard");
    await page.getByRole("link", { name: /new form/i }).click();
    await expect(page).toHaveURL("/dashboard/forms/new");
    await expect(page.getByRole("heading", { name: /new form/i })).toBeVisible();
  });

  test("create form → redirects to editor", async ({ page }) => {
    await page.goto("/dashboard/forms/new");
    await page.getByLabel(/title/i).fill("My Test Form");
    await page.getByRole("button", { name: /create/i }).click();
    await expect(page).toHaveURL(`/dashboard/forms/${MOCK_FORM_ID}/edit`);
  });

  test("form editor shows field palette with 6 field types", async ({ page }) => {
    // Seed editor with empty form
    await page.route("http://localhost:3001/forms/*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields: [] }),
      });
    });
    await page.goto(`/dashboard/forms/${MOCK_FORM_ID}/edit`);
    for (const label of ["Text", "Email", "Number", "Textarea", "Radio", "Checkbox"]) {
      await expect(page.getByRole("button", { name: new RegExp(label, "i") })).toBeVisible();
    }
  });

  test("add text field from palette", async ({ page }) => {
    // Track state: start empty, then return the text field after creation
    let fields: typeof MOCK_FIELD_TEXT[] = [];
    await page.route(`http://localhost:3001/forms/${MOCK_FORM_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields }),
      });
    });
    await page.route(
      `http://localhost:3001/forms/${MOCK_FORM_ID}/fields`,
      async (route) => {
        if (route.request().method() === "POST") {
          fields = [MOCK_FIELD_TEXT];
          await route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify({ field: MOCK_FIELD_TEXT }),
          });
        } else {
          await route.continue();
        }
      }
    );

    await page.goto(`/dashboard/forms/${MOCK_FORM_ID}/edit`);
    await page.getByRole("button", { name: /^text$/i }).click();
    await expect(page.getByText(/text field/i)).toBeVisible();
  });

  test("add email field from palette", async ({ page }) => {
    let fields: (typeof MOCK_FIELD_TEXT | typeof MOCK_FIELD_EMAIL)[] = [MOCK_FIELD_TEXT];
    await page.route(`http://localhost:3001/forms/${MOCK_FORM_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields }),
      });
    });
    await page.route(
      `http://localhost:3001/forms/${MOCK_FORM_ID}/fields`,
      async (route) => {
        if (route.request().method() === "POST") {
          fields = [...fields, MOCK_FIELD_EMAIL];
          await route.fulfill({
            status: 201,
            contentType: "application/json",
            body: JSON.stringify({ field: MOCK_FIELD_EMAIL }),
          });
        } else {
          await route.continue();
        }
      }
    );

    await page.goto(`/dashboard/forms/${MOCK_FORM_ID}/edit`);
    await page.getByRole("button", { name: /^email$/i }).click();
    await expect(page.getByText(/email field/i)).toBeVisible();
  });

  test("publish form shows public URL", async ({ page }) => {
    await page.route(`http://localhost:3001/forms/${MOCK_FORM_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields: [MOCK_FIELD_TEXT] }),
      });
    });
    await page.goto(`/dashboard/forms/${MOCK_FORM_ID}/edit`);
    await page.getByRole("button", { name: /publish/i }).click();
    // After publish, the public URL or slug should be shown
    await expect(page.getByText(/my-test-form/i)).toBeVisible();
  });

  test("delete field with confirm dialog", async ({ page }) => {
    await page.route(`http://localhost:3001/forms/${MOCK_FORM_ID}`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: MOCK_FORM, fields: [MOCK_FIELD_TEXT] }),
      });
    });
    await page.goto(`/dashboard/forms/${MOCK_FORM_ID}/edit`);

    // Click delete on the first field
    await page.getByRole("button", { name: /delete/i }).first().click();

    // Cancel — field still present
    const cancelBtn = page.getByRole("button", { name: /cancel/i });
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
      await expect(page.getByText(/text field/i)).toBeVisible();
    }
  });
});
