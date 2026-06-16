# Spec — form-platform-mvp

**Change:** `form-platform-mvp` | **Project:** design-custom-forms | **Date:** 2026-06-15 | **Phase:** Spec
**Source proposal:** `openspec/changes/form-platform-mvp/proposal.md`
**Source PRD:** `PRD.md` (v1.0)

---

## Quick orientation

This document describes WHAT must be true after `form-platform-mvp` is implemented. It does not prescribe HOW to implement it — that is the design phase's responsibility.

Readers: use this spec to verify that any proposed implementation satisfies every scenario below before marking a user story done.

---

## Cross-cutting invariants

These constraints are **non-negotiable**. They apply to every epic and every scenario. Any implementation that violates one of them is incorrect by definition, regardless of whether the feature otherwise works.

| ID | Invariant | Scope |
|----|-----------|-------|
| **INV-1** | Every Drizzle query that reads or mutates `forms`, `fields`, `responses`, or `response_data` MUST include `WHERE forms.user_id = :userId` (or an equivalent join condition through `forms`). The database engine (MariaDB) has no Row-Level Security. Ownership is enforced exclusively at the application layer. | All epics |
| **INV-2** | A creator must never see, list, count, export, or mutate another creator's forms, fields, responses, or response_data — including through indirect paths (counters, export files, error messages, response detail). | All epics |
| **INV-3** | `response_data.field_label` must store the field's `label` value **at the moment of submission**. Exports and response detail read exclusively from this snapshot. They must never read `fields.label` for historical data. | Epic 4, 5, 6 |
| **INV-4** | Tests (Vitest unit/integration + Playwright E2E) are written alongside each feature. No feature is "done" until at least one passing test covers its acceptance criteria. Business-logic coverage target: ≥ 70%. | All epics |
| **INV-5** | Server-side validation of required fields is mandatory for every form submission. Client-side validation is additive and must not be relied upon as the sole gate. | Epic 4 |

---

## Epic 1 — Authentication & Registration (US-01 to US-04)

### US-01 — Creator registers with email and password

**Given** a visitor navigates to the registration page
**When** they submit a valid email, a password meeting complexity rules (min 8 chars, at least 1 number), and the same password as confirmation
**Then** a new user record is created, the password is stored as a bcrypt hash (cost factor ≥ 12), a confirmation email is dispatched, and the UI shows a success message prompting the user to verify their email.

**Given** a visitor submits a registration form with an email that already exists in the system
**Then** the system returns a 409 Conflict response and the UI displays "This email is already registered" without revealing whether the password was correct.

**Given** a visitor submits a password shorter than 8 characters or without at least one number
**Then** the system rejects the form with an inline validation error before the record is created.

### US-02 — Creator logs in

**Given** a registered creator submits their email and password
**When** the credentials are valid
**Then** the system issues a JWT access token (TTL 15 minutes) and a refresh token (TTL 7 days), stores a server-side session record, and redirects the creator to the dashboard.

**Given** a registered creator submits an incorrect password
**Then** the system returns a 401 Unauthorized response and the UI shows "Invalid credentials". The failed attempt is counted toward the rate-limit quota.

**Given** a creator has exceeded 5 login attempts within a 15-minute window from the same IP
**Then** all subsequent attempts from that IP are rejected with 429 Too Many Requests until the window expires, regardless of whether credentials are correct.

**Clarification — email confirmation gate:** Email confirmation IS a hard gate for login (confirmed by product owner during implementation; design.md §D6 is authoritative). A creator must confirm their email before logging in; unconfirmed accounts receive HTTP 403 EMAIL_NOT_CONFIRMED.

### US-03 — Password recovery via email

**Given** a creator submits a valid registered email on the password recovery page
**Then** a single-use password-reset link is sent to that email. The link is valid for exactly 1 hour from the time of generation.

**Given** a creator clicks a valid, unexpired reset link and submits a new password meeting complexity rules
**Then** the password is updated (bcrypt cost ≥ 12), the reset link is immediately invalidated (cannot be reused), all existing sessions for the user are invalidated, and the creator is redirected to the login page.

**Given** a creator clicks an expired or already-used reset link
**Then** the system returns an error page with the message "This link has expired or has already been used" and offers a link to request a new reset email.

**Given** a visitor submits an email that does not exist in the system on the password recovery page
**Then** the UI displays the same success message as for a valid email ("If that address exists, you will receive an email"). The system does not reveal whether the address is registered.

### US-04 — Secure logout

**Given** a logged-in creator clicks "Log out"
**Then** the server-side session record is invalidated, the access token and refresh token are revoked, local client state (cookies, local storage) is cleared, and the user is redirected to the login page.

**Given** a request arrives with a revoked refresh token
**Then** the system rejects it with 401 Unauthorized and does not issue a new access token.

---

## Epic 2 — Form Builder (US-05 to US-10)

### US-05 — Create a form

**Given** a logged-in creator is on the dashboard
**When** they submit a "New form" action with a valid title (non-empty, ≤ 255 characters) and an optional description
**Then** a form record is created with `status = 'draft'`, owned by the authenticated creator (`user_id` = their ID), and the creator is taken to the form editor for the new form.

**Given** a logged-in creator submits a "New form" action with an empty title
**Then** the system rejects the action with a validation error and no form record is created.

### US-06 — Add fields (6 types)

**Given** a creator is in the form editor
**When** they add a field of any of the supported types: `text`, `email`, `number`, `textarea`, `radio`, `checkbox`
**Then** the field is persisted immediately with the chosen type, a label, a required flag, and (for `radio`/`checkbox`) the provided options stored as JSON in `fields.options`. The field appears in the live editor preview in the correct position.

**Given** a creator adds a `radio` or `checkbox` field
**Then** the field must have at least one option defined before it can be saved. The UI prevents saving a radio/checkbox field with zero options.

### US-07 — Reorder fields via drag & drop

**Given** a creator drags a field to a new position in the editor
**When** they drop it
**Then** the `position` values of affected fields are updated and persisted. The visual order in the editor matches the new `position` order. On page reload, the order is preserved.

### US-08 — Required / optional flag

**Given** a creator marks a field as required
**Then** the field's `required` column is set to `true`, the editor shows a visual indicator (asterisk or equivalent), and the public form renders a required indicator on that field.

**Given** a respondent submits a form with a required field left empty
**Then** the submission is rejected server-side (independent of client-side validation) with an error identifying the specific missing field.

### US-09 — Delete field with confirmation

**Given** a creator clicks "Delete" on a field
**Then** a confirmation modal appears before any data is changed.

**Given** the creator confirms the deletion
**Then** the field record is removed and the editor updates to reflect the removal.

**Given** the creator cancels the deletion
**Then** no data is changed and the editor remains in its previous state.

### US-10 — Preview form

**Given** a creator clicks "Preview" in the form editor
**Then** a faithful rendering of the public form is shown, using the current saved state of the form's fields (types, labels, required flags, options). The preview renders without requiring the form to be published. The creator is not able to submit a response through the preview.

---

## Epic 3 — Publishing & Distribution (US-11 to US-14)

### US-11 — Publish form and get unique URL

**Given** a creator clicks "Publish" on a draft form that has at least one field
**Then** the form's `status` is set to `'published'`, a unique slug is generated and stored in `forms.slug`, and the public URL `{domain}/f/{slug}` is displayed to the creator.

**Given** two creators (or two concurrent requests) attempt to publish with a slug that collides
**Then** the system detects the collision via the DB-level `UNIQUE` constraint on `forms.slug`, generates a new slug, and retries. The operation succeeds for both; each ends up with a distinct slug.

**Given** a creator attempts to publish a form with no fields
**Then** the publish action is rejected with the message "Add at least one field before publishing." No slug is generated, status remains `'draft'`.

### US-12 — Copy public link

**Given** a creator is on the dashboard or editor of a published form
**When** they click "Copy link"
**Then** the full public URL is copied to the clipboard and a confirmation toast ("Link copied!") is shown for at least 2 seconds.

### US-13 — Unpublish / toggle active-inactive

**Given** a creator toggles a published form to inactive ("Unpublish" or equivalent)
**Then** the form's `status` is set to `'closed'`, and any respondent navigating to the public URL sees a configurable closed-form message instead of the form fields.

**Closed-form message:** The spec defines a required platform-default message ("This form is no longer accepting responses."). Whether creators can customize this message is deferred to v1.1 (Open Question from proposal §7 — resolved here as: default message only for MVP, no per-form customization).

**Given** a creator toggles a closed form back to published
**Then** the form's `status` is set back to `'published'` and respondents can submit again immediately.

### US-14 — Anonymous public access

**Given** a respondent navigates to `{domain}/f/{slug}` with no authentication
**Then** the form is rendered without requiring login, without exposing the creator's identity, internal form ID, or `user_id`.

---

## Epic 4 — Respondent Experience (US-15 to US-17)

### US-15 — Mobile-responsive form

**Given** a respondent accesses the public form URL on a mobile device with a viewport width ≥ 375 px (iOS Safari or Android Chrome)
**Then** all form fields, labels, buttons, and validation messages are visible and functional without horizontal scrolling. The layout is single-column and touch-target sizes meet a minimum of 44 × 44 px.

### US-16 — Submit confirmation

**Given** a respondent successfully submits a form
**Then** a success message is displayed in place of the form. The page does not redirect to an external URL. The respondent does not need an account to receive the confirmation.

### US-17 — Client-side and server-side validation

**Given** a respondent submits a form with a required field left empty (client side)
**Then** the submission is blocked before the network request is made, and an inline error message appears below the specific field.

**Given** a respondent bypasses client-side validation and sends a POST request with a missing required field
**Then** the server returns a 422 Unprocessable Entity response with a structured error identifying the missing field. No `responses` or `response_data` record is created.

**Given** a respondent submits a field of type `email` with a value that is not a valid email format
**Then** both client-side and server-side validation reject the value with an appropriate error message.

**Given** a respondent submits a valid completed form
**Then** a `responses` record is created with the current timestamp, and a `response_data` record is created for each field where `field_label` is set to the **current `fields.label` value at submission time** (INV-3). The form displays the success confirmation (US-16).

---

## Epic 5 — Response Dashboard (US-18 to US-20)

### US-18 — Real-time response list

**Given** a creator navigates to the responses view for one of their forms
**Then** a paginated list of responses is shown, 20 per page, ordered by `submitted_at` DESC. The list includes at minimum: submission date/time, and a unique identifier or row number for each response.

**Given** a new response is submitted while the creator has the response list open
**Then** the list updates within the configured polling interval (MVP maximum: 30 seconds) without requiring a full page reload.

**Given** a creator attempts to access the responses view for a form they do not own
**Then** the system returns a 403 Forbidden response and the UI does not reveal whether the form exists (INV-1, INV-2).

### US-19 — Individual response detail

**Given** a creator clicks on a response in the list
**Then** the detail view shows all fields and their submitted values, using the `field_label` snapshot (INV-3), not the current live label. The view also shows the `submitted_at` timestamp.

**Given** the creator owned the form that received the response (verified via INV-1)
**Then** the view loads successfully. For any response belonging to a different creator, 403 Forbidden is returned.

### US-20 — Per-form response counter

**Given** a creator is on the dashboard
**Then** each form card displays the total count of responses received. The count is sourced from a Redis-backed counter (updated on every successful submission) to avoid a full `COUNT(*)` query on each page load.

**Given** a new response is submitted
**Then** the counter increments within the same polling interval defined for US-18 (≤ 30 seconds).

---

## Epic 6 — Data Export (US-21 to US-22)

### US-21 — Export to XLSX

**Given** a creator clicks "Export" on a form they own
**Then** an `.xlsx` file is generated and downloaded by the browser. The file is named `{form-title}-responses.xlsx`.

**Given** the file is generated
**Then** it contains one row per response, with one column per field. Column headers are the **snapshot labels** from `response_data.field_label` (INV-3), not the current `fields.label`. If a field was deleted after submission, the snapshot label still appears as a column header.

**Given** the form has zero responses at export time
**Then** the file is generated with headers only (no data rows) and downloaded successfully. No error is thrown.

### US-22 — `submitted_at` column in export

**Given** an `.xlsx` export is generated for any form
**Then** `submitted_at` is always the first column. Values are formatted in ISO 8601 or a human-readable equivalent (e.g., `YYYY-MM-DD HH:mm:ss`). Every row has a non-null `submitted_at` value.

---

## Non-functional requirements (testable)

| ID | Requirement | How to verify |
|----|-------------|---------------|
| NFR-1 | Public form LCP < 2 s on simulated 3G | Playwright / Lighthouse audit against the production-equivalent build, throttled to "Slow 3G" (network: 50 kb/s down). Assert `lcp < 2000 ms`. |
| NFR-2 | XLSX generation < 5 s for 10,000 responses | Load test: seed 10,000 response records, trigger export, assert response received within 5 s. ExcelJS streaming must be used. |
| NFR-3 | Auth rate limiting: max 5 attempts / 15 min per IP | Integration test: send 6 login attempts with wrong credentials from the same IP within a 15-minute window. Assert that attempt 6 returns HTTP 429. |
| NFR-4 | bcrypt cost factor ≥ 12 | Unit test: inspect the stored hash for `$2b$12$` (or higher) prefix. |
| NFR-5 | Security headers on all responses | Integration test: send GET to any route and assert presence of `Strict-Transport-Security`, `Content-Security-Policy`, and `X-Frame-Options` headers. |
| NFR-6 | Mobile viewport ≥ 375 px functional | Playwright E2E: set viewport to 375 × 667, navigate to a public form, assert all fields render without horizontal scroll and inputs are reachable. |
| NFR-7 | WCAG 2.1 AA on form fields | Playwright + axe-core: run accessibility audit on the public form, assert zero critical violations. |

---

## Error states and edge cases

| Scenario | Expected behavior |
|----------|------------------|
| **Duplicate email on registration** | HTTP 409; message "This email is already registered"; no new record created; no hint about the existing password. |
| **Invalid / expired password reset link** | HTTP 400; message "This link has expired or has already been used"; offer a link to re-request. |
| **Submit on a closed form** | HTTP 409 or 410; the UI at the public URL shows the closed-form message (default: "This form is no longer accepting responses."). No `responses` record is created. |
| **Empty form publish attempt** | HTTP 422; message "Add at least one field before publishing."; `status` remains `'draft'`; no slug generated. |
| **Concurrent slug collision** | DB UNIQUE constraint fires; the application catches the constraint error, generates a new slug, and retries up to 5 times before returning a 500 error. |
| **XLSX export on form with 0 responses** | HTTP 200; valid `.xlsx` file with column headers derived from the current field structure; no data rows. No error thrown. |
| **Creator accessing another creator's resource** | HTTP 403 on any route for owned resources (forms, fields, responses, export). Error response must not reveal whether the resource exists. |
| **Access token expired** | HTTP 401; client must use the refresh token to obtain a new access token silently. If the refresh token is also expired, the user is redirected to login. |

---

## Acceptance checklist

A user story is "done" when all of the following are true:

- [ ] All Given/When/Then scenarios for that story pass as automated tests (Vitest and/or Playwright).
- [ ] INV-1 and INV-2 are satisfied: ownership predicate is present in every query for that story's endpoints, and a negative-path test (creator B cannot access creator A's resource) exists.
- [ ] INV-3 is satisfied for any endpoint that reads or writes response data.
- [ ] INV-4 is satisfied: test written alongside the implementation, not after.
- [ ] INV-5 is satisfied for any form-submission endpoint.
- [ ] Relevant NFRs (performance, security headers, rate limiting) are verified if the story touches those paths.
- [ ] Error states listed above for that story are handled and return the expected HTTP status and message.

---

## Open questions resolved by this spec

| Question (from proposal §7) | Resolution |
|-----------------------------|-----------|
| Email delivery provider | Deferred to design phase. The spec requires that a confirmation email and a reset email are sent; the transport implementation is a design decision. |
| Email confirmation as login gate | Hard gate (confirmed by product owner). Login returns 403 EMAIL_NOT_CONFIRMED until email is confirmed. See design.md §D6. |
| Closed-form message customization | Platform-default message only for MVP ("This form is no longer accepting responses."). Per-form customization deferred to v1.1. |
| Polling interval for "real time" | Maximum 30 seconds for MVP. Sub-30-second intervals are acceptable but not required. WebSocket real-time is deferred. |

---

## Next step

Once the design phase is complete, proceed to `sdd-tasks` to break this spec into implementation tasks.
Reference: `openspec/changes/form-platform-mvp/design.md` (to be created by sdd-design).
