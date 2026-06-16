import { test, expect } from "@playwright/test";

/**
 * Public Form E2E — tests for /f/[slug] page.
 *
 * All API calls are intercepted and mocked so tests run without a real backend.
 * TDD: these tests were written BEFORE the implementation (RED phase).
 */

// ── Fixtures ─────────────────────────────────────────────────────────────────

const MOCK_FORM_ID = "00000000-0000-0000-0000-000000000100";
const MOCK_FIELD_TEXT_ID = "00000000-0000-0000-0000-000000000101";
const MOCK_FIELD_EMAIL_ID = "00000000-0000-0000-0000-000000000102";
const MOCK_FIELD_RADIO_ID = "00000000-0000-0000-0000-000000000103";
const MOCK_FIELD_CHECKBOX_ID = "00000000-0000-0000-0000-000000000104";

const PUBLISHED_FORM = {
  id: MOCK_FORM_ID,
  title: "E2E Contact Form",
  description: "Please fill out this form",
  slug: "e2e-contact-form",
  status: "published",
  closedMessage: null,
};

const FORM_FIELDS = [
  {
    id: MOCK_FIELD_TEXT_ID,
    formId: MOCK_FORM_ID,
    type: "text",
    label: "Full Name",
    required: true,
    options: null,
    position: 0,
  },
  {
    id: MOCK_FIELD_EMAIL_ID,
    formId: MOCK_FORM_ID,
    type: "email",
    label: "Email Address",
    required: true,
    options: null,
    position: 1,
  },
  {
    id: MOCK_FIELD_RADIO_ID,
    formId: MOCK_FORM_ID,
    type: "radio",
    label: "Preferred Contact",
    required: false,
    options: ["Email", "Phone", "In Person"],
    position: 2,
  },
  {
    id: MOCK_FIELD_CHECKBOX_ID,
    formId: MOCK_FORM_ID,
    type: "checkbox",
    label: "Interests",
    required: false,
    options: ["Sports", "Music", "Tech"],
    position: 3,
  },
];

const CLOSED_FORM = {
  id: MOCK_FORM_ID,
  title: "Closed Survey",
  slug: "closed-survey",
  status: "closed",
  closedMessage: "Thank you for your interest. This form is no longer accepting responses.",
};

const API_BASE = "http://localhost:3001";

// ── Tests ─────────────────────────────────────────────────────────────────────

test.describe("Published form — happy path", () => {
  test.beforeEach(async ({ page }) => {
    // Mock: GET /public/forms/e2e-contact-form
    await page.route(`${API_BASE}/public/forms/e2e-contact-form`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: PUBLISHED_FORM, fields: FORM_FIELDS }),
      });
    });

    // Mock: POST /public/forms/e2e-contact-form/submit
    await page.route(`${API_BASE}/public/forms/e2e-contact-form/submit`, async (route) => {
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ responseId: "new-response-id" }),
      });
    });
  });

  test("renders all fields for a published form", async ({ page }) => {
    await page.goto("/f/e2e-contact-form");

    // Form title should appear
    await expect(page.getByRole("heading", { name: "E2E Contact Form" })).toBeVisible();

    // All field labels should be visible
    await expect(page.getByText("Full Name")).toBeVisible();
    await expect(page.getByText("Email Address")).toBeVisible();
    await expect(page.getByText("Preferred Contact")).toBeVisible();
    await expect(page.getByText("Interests")).toBeVisible();

    // Submit button should be visible
    await expect(page.getByRole("button", { name: /submit/i })).toBeVisible();
  });

  test("submits form and shows success message", async ({ page }) => {
    await page.goto("/f/e2e-contact-form");

    // Fill required text field
    await page.getByLabel("Full Name").fill("Alice Test");

    // Fill required email field
    await page.getByLabel("Email Address").fill("alice@example.com");

    // Submit
    await page.getByRole("button", { name: /submit/i }).click();

    // Success message should appear
    await expect(page.getByText(/thank you/i)).toBeVisible();

    // Submit button should no longer be visible (replaced by success message)
    await expect(page.getByRole("button", { name: /submit/i })).not.toBeVisible();
  });

  test("shows inline error for empty required field", async ({ page }) => {
    await page.goto("/f/e2e-contact-form");

    // Click submit without filling anything
    await page.getByRole("button", { name: /submit/i }).click();

    // Should show validation errors for required fields
    await expect(page.getByText(/required/i)).toBeVisible();

    // Success message should NOT appear
    await expect(page.getByText(/thank you/i)).not.toBeVisible();
  });
});

test.describe("Closed form", () => {
  test.beforeEach(async ({ page }) => {
    // Mock: GET /public/forms/closed-survey → returns closed status
    await page.route(`${API_BASE}/public/forms/closed-survey`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "closed",
          closedMessage: CLOSED_FORM.closedMessage,
          title: CLOSED_FORM.title,
        }),
      });
    });
  });

  test("shows closed message when form is closed", async ({ page }) => {
    await page.goto("/f/closed-survey");

    // Closed message should be visible
    await expect(
      page.getByText(/no longer accepting responses/i)
    ).toBeVisible();

    // Submit button must NOT be present
    await expect(page.getByRole("button", { name: /submit/i })).not.toBeVisible();
  });
});

test.describe("Mobile viewport (NFR-6)", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("form renders without horizontal scroll on mobile", async ({ page }) => {
    await page.route(`${API_BASE}/public/forms/e2e-contact-form`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ form: PUBLISHED_FORM, fields: FORM_FIELDS }),
      });
    });

    await page.goto("/f/e2e-contact-form");

    // Page width should match viewport — no horizontal overflow
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 5); // 5px tolerance
  });
});
