# Tasks: form-platform-mvp

**Change:** `form-platform-mvp` | **Project:** design-custom-forms | **Date:** 2026-06-15
**Strategy:** auto-chain → stacked-to-main | **TDD:** strict (tests with each task)

---

## Review Workload Forecast

| Field | Value |
|-------|-------|
| Estimated changed lines | ~3,500–4,500 |
| 400-line budget risk | High |
| Chained PRs recommended | Yes |
| Suggested split | PR 1 → PR 2 → PR 3 → PR 4 → PR 5 → PR 6 → PR 7 |
| Delivery strategy | auto-chain |
| Chain strategy | stacked-to-main |

Decision needed before apply: No
Chained PRs recommended: Yes
Chain strategy: stacked-to-main
400-line budget risk: High

### Suggested Work Units

| Unit | Goal | Likely PR | Notes |
|------|------|-----------|-------|
| 1 | Monorepo scaffold | PR 1 → main | No business logic; establishes all package boundaries |
| 2 | Authentication | PR 2 → main | Depends on PR 1 (db schema, types) |
| 3 | Form Builder API + DB | PR 3 → main | Depends on PR 2 (auth middleware) |
| 4 | Form Builder UI | PR 4 → main | Depends on PR 3 (API endpoints) |
| 5 | Public Form | PR 5 → main | Depends on PR 3 (public API route) |
| 6 | Response Dashboard | PR 6 → main | Depends on PR 3 + PR 5 (responses table) |
| 7 | XLSX Export | PR 7 → main | Depends on PR 6 (response data) |

---

## PR 1 — Monorepo Scaffold

> **Goal:** Turborepo workspace with typed boundaries, empty apps and packages, shared tooling. No business logic.
> **Rollback:** delete repo root and recreate.

- [x] 1.1 Init pnpm workspace: `pnpm-workspace.yaml` listing `apps/*` and `packages/*`; root `package.json` with `workspaces` and `scripts` (build, lint, test, db:migrate)
- [x] 1.2 Add `turbo.json` with pipeline tasks: `build`, `lint`, `test`, `db:migrate` (outputs + cache config)
- [x] 1.3 Add `tsconfig.base.json` (strict, paths via `@repo/*` aliases); each package/app extends it
- [x] 1.4 Add shared ESLint config at root (`eslint.config.mjs`, flat config); each workspace extends it
- [x] 1.5 Create `packages/types/` — `package.json`, `tsconfig.json`, empty barrel `src/index.ts`; add Zod as dependency; define `FieldType` enum and placeholder schemas in `src/field.ts`, `src/form.ts`, `src/response.ts`, `src/auth.ts`, `src/api.ts`, `src/submission.ts`
- [x] 1.6 Create `packages/db/` — `package.json`, `tsconfig.json`, `drizzle.config.ts`; install drizzle-orm, drizzle-kit, mysql2; empty `src/client.ts`, empty `src/index.ts`
- [x] 1.7 Create all 7 Drizzle schema files: `src/schema/{users,forms,fields,responses,response-data,auth-tokens,sessions}.ts` — full DDL as per design §3 including all indexes, ENUM types, and JSON column for `fields.options`
- [x] 1.8 Create `packages/db/src/repositories/owner.ts` — `OwnerId` branded type + `withOwner()` skeleton (no queries yet — just the type and stub returning object shape)
- [x] 1.9 Generate first migration via `drizzle-kit generate`; verify migration SQL matches design DDL; commit `drizzle/` folder
- [x] 1.10 Create `packages/ui/` — `package.json`, `tsconfig.json`, install shadcn dependencies; add Button, Input, Select, Dialog, Toast, Table primitives to `src/components/`; empty `src/index.ts` barrel
- [x] 1.11 Create `apps/api/` — `package.json`, install Hono + @hono/node-server; `src/index.ts` boots Hono with a health-check route `GET /health → 200 { ok: true }`; `src/env.ts` validates all env vars via Zod (DB_URL, REDIS_URL, SESSION_SECRET, RESEND_API_KEY)
- [x] 1.12 Create `apps/web/` — `package.json`, Next.js 15 App Router; `app/layout.tsx` root layout; `next.config.ts` with security headers (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy); placeholder `app/page.tsx` redirect to `/auth/login`
- [x] 1.13 **Tests (PR 1):** Vitest unit — `packages/types` exports resolve without runtime error; `packages/db/src/schema` imports without error; `apps/api` health route returns `200`; verify `packages/db/index.ts` does NOT export the raw `db` handle (import shape assertion)

---

## PR 2 — Authentication

> **Goal:** Full Lucia v3 session auth: register (with email confirmation hard gate), login, logout, password reset. Rate limiting. All endpoints in `apps/api/src/routes/auth.ts`.
> **Rollback:** revert `apps/api/src/routes/auth.ts`, `auth-service.ts`, `mailer.ts`; drop new columns from DB (migrations are additive — reverse migration).

- [x] 2.1 Complete `packages/db/src/schema/users.ts` (already scaffolded in PR 1): ensure `email_confirmed_at DATETIME NULL` is present; complete `sessions` and `auth_tokens` tables
- [x] 2.2 Implement `packages/db/src/repositories/auth-repo.ts` — `createUser()`, `findUserByEmail()`, `createToken()`, `findToken()`, `markTokenUsed()`, `confirmEmail()`, `updatePassword()`, `deleteAllSessions()`; all queries use Drizzle `db` handle (internal); `packages/db/index.ts` exports `authRepo`, NOT `db`
- [x] 2.3 Create `apps/api/src/lib/redis.ts` — ioredis client from env `REDIS_URL`; export singleton
- [x] 2.4 Create `apps/api/src/lib/rate-limit.ts` — Redis token bucket; key `rate-limit:auth:{ip}`, 5 attempts / 15 min; returns `429 RATE_LIMITED` on exceed; `RateLimiter` interface injected into routes
- [x] 2.5 Create `apps/api/src/lib/mailer.ts` — `Mailer` interface (`sendConfirmation(email, token)`, `sendReset(email, token)`); `ResendMailer` implementation; `ConsoleMailer` for dev/test (logs to stdout)
- [x] 2.6 Create `apps/api/src/lib/errors.ts` — `AppError` class with `code`, `status`, `message`; error code enum matching design §8
- [x] 2.7 Create `apps/api/src/middleware/error.ts` — catches `AppError`, maps to `{ error: { code, message } }` envelope via Hono `onError`; catches unknown errors → `500 INTERNAL` with generic message, no stack leak
- [x] 2.8 Create `apps/api/src/middleware/security.ts` — security headers on all API responses; strict CORS (web origin only)
- [x] 2.9 Create `apps/api/src/services/auth-service.ts` — `register()` (bcrypt cost 12, token gen, call mailer), `confirmEmail()`, `login()` (confirms email gate → `403 EMAIL_NOT_CONFIRMED`), `logout()` (delete session), `requestReset()`, `confirmReset()` (invalidate all user sessions after reset)
- [x] 2.10 Create `apps/api/src/middleware/auth.ts` — validates Lucia session cookie → sets `c.var.ownerId` as `OwnerId`; rejects with `401 UNAUTHENTICATED` if invalid/expired
- [x] 2.11 Mount `apps/api/src/routes/auth.ts` with all 6 endpoints from design §2: `POST /auth/register`, `POST /auth/register/confirm`, `POST /auth/login`, `POST /auth/logout`, `POST /auth/reset-password`, `POST /auth/reset-password/confirm`; apply rate-limit middleware to register/login/reset
- [x] 2.12 Add auth pages to `apps/web/app/(auth)/`: `register/page.tsx`, `login/page.tsx`, `forgot-password/page.tsx`, `reset-password/page.tsx`, `layout.tsx` — client components using react-hook-form + Zod
- [x] 2.13 Add `apps/web/lib/session.ts` — reads Lucia session cookie server-side for RSC auth guards; implement dashboard layout session guard in `app/(dashboard)/layout.tsx`
- [x] 2.14 **Tests (PR 2 — Vitest integration):** 60 tests passing total
  - `POST /auth/register` → 201; duplicate email → 409; weak password → 400 (NFR-4: hash starts with `$2b$12$`)
  - `POST /auth/login` before confirm → 403; after confirm → 200 + session cookie set
  - Rate limit exceeded → 429 (RATE_LIMITED)
  - `POST /auth/logout` with valid session → 204; no session → 401
  - `POST /auth/reset-password/confirm` with valid token → 200; reuse same token → 400; expired → 410; all prior sessions invalidated
  - Security headers present on any route response (NFR-5)

---

## PR 3 — Form Builder API + DB

> **Goal:** Form and field CRUD, publish/close flow, slug generation with collision retry. All routes owner-scoped via `withOwner()`. No UI.
> **Rollback:** revert `routes/forms.ts`, `form-service.ts`, `slug-service.ts`, `form-repo.ts`, `field-repo.ts`.

- [x] 3.1 Complete `withOwner()` in `packages/db/src/withOwner.ts` — replaced stub with real factory calling createFormRepo + createFieldRepo; signature changed to `withOwner(db, ownerId)`; OwnerId/asOwnerId unchanged
- [x] 3.2 Create `packages/db/src/repositories/form-repo.ts` — list(), byId(), create(), update(), delete(), bySlug(), publish(), close(); all filter by ownerId; publish generates unique slug via ensureUniqueSlug
- [x] 3.3 Create `packages/db/src/repositories/field-repo.ts` — listByForm(), create(), update(), delete(), reorder(); ownership verified via form JOIN on every method; reorder validates set equality of orderedIds
- [x] 3.4 Create `packages/db/src/lib/slug.ts` — generateSlug() (normalize/lowercase/kebab/trim) + ensureUniqueSlug() (collision retry with 4-hex suffix, throws after maxRetries)
- [x] 3.5 `apps/api/src/lib/errors.ts` — added AppError.noFields() factory (422, NO_FIELDS code)
- [x] 3.6 Create `apps/api/src/routes/forms.ts` — all 7 endpoints (GET/POST /forms, GET/PUT/DELETE /forms/:id, POST /forms/:id/publish, POST /forms/:id/close); requireAuth on all; 422 NO_FIELDS guard on publish
- [x] 3.7 Create `apps/api/src/routes/fields.ts` — GET/POST /fields, PUT /reorder (declared before /:fieldId), PUT/:fieldId, DELETE/:fieldId; REORDER_MISMATCH → 400
- [x] 3.8 **Tests (PR 3 — Vitest integration):** 47 new tests, all passing (107 total)
  - `POST /forms` → 201 with `status: 'draft'`; empty title → 400
  - `PUT /forms/:id` with fields array → 200; field positions persisted correctly
  - `POST /forms/:id/publish` → 200 with unique slug; publish with 0 fields → 409; concurrent publish generates distinct slugs (two simultaneous calls, assert different slugs)
  - `POST /forms/:id/close` → 200 with `status: 'closed'`
  - **INV-1/INV-2 negative path:** creator B calls `GET /forms/:id` on creator A's form → 404 (not 403, not 200)
  - `DELETE /forms/:id` owned → 204; cross-creator delete → 404
  - `withOwner(B).forms.byId(formOwnedByA)` returns empty (unit test on repo layer)

---

## PR 4 — Form Builder UI

> **Goal:** Dashboard layout, form list, form editor with drag-and-drop, preview. Next.js RSC + client components. Playwright E2E for create → publish flow.
> **Rollback:** revert `apps/web/app/(dashboard)/` pages and `apps/web/components/` builder components.

- [x] 4.1 Add `packages/ui/src/form-field/` — render components per field type: `TextField`, `EmailField`, `NumberField`, `TextareaField`, `RadioField`, `CheckboxField`; each accepts `{ label, required, options?, value, onChange, error }` props; used by both builder preview and public form
- [x] 4.2 Implement `apps/web/app/(dashboard)/forms/page.tsx` — RSC; fetches form list from API; renders form cards with title, status badge, response count badge (US-20); "New form" button → `forms/new/page.tsx`
- [x] 4.3 Implement `apps/web/app/(dashboard)/forms/new/page.tsx` — client component; form with title + description inputs; `POST /forms` on submit; redirect to `/forms/[formId]/edit` on success
- [x] 4.4 Add `apps/web/lib/api-client.ts` — typed fetch wrapper; attaches session cookie; handles error envelope; infers response type from Zod schemas in `packages/types`
- [x] 4.5 Install `@dnd-kit/core` and `@dnd-kit/sortable` in `apps/web`
- [x] 4.6 Create `apps/web/components/builder/FieldPalette.tsx` — lists 6 field types; drag source for each; clicking adds a field to end of list
- [x] 4.7 Create `apps/web/components/builder/FieldList.tsx` — `@dnd-kit/sortable` wrapper; renders ordered fields; emits new order on drop; each row has edit-inline label, required toggle, delete button (confirmation modal via Dialog from `packages/ui`)
- [x] 4.8 Create `apps/web/components/builder/FormPreview.tsx` — renders field list using `packages/ui/src/form-field/` components; read-only (submit button disabled); reflects current unsaved state
- [x] 4.9 Implement `apps/web/app/(dashboard)/forms/[formId]/edit/page.tsx` — loads form + fields from API; composes `FieldPalette` + `FieldList` + `FormPreview`; "Save" triggers `PUT /forms/:id` with full ordered field array; "Publish" triggers `POST /forms/:id/publish` and shows public URL with "Copy link" button (US-12 clipboard + toast); "Preview" tab renders `FormPreview`
- [x] 4.10 Add Toast provider to `apps/web/app/layout.tsx`; wire "Link copied!" toast (US-12, min 2 s visibility)
- [x] 4.11 **Tests (PR 4 — Playwright E2E):**
  - Register → login → create form → add 3 fields (text, email, radio with 2 options) → reorder via drag → save → assert order persists on page reload
  - Publish form → assert public URL displayed → copy link → navigate to URL → form renders
  - Delete field → confirmation modal → cancel → field still exists; confirm → field removed
  - Mobile viewport 375 × 667: dashboard renders without horizontal scroll (NFR-6 partial)

---

## PR 5 — Public Form

> **Goal:** `/f/[slug]` SSR page, anonymous access, client + server validation, submission, success/closed states. Playwright E2E.
> **Rollback:** revert `apps/web/app/f/[slug]/page.tsx`, `apps/api/src/routes/public.ts`, `submission-service.ts`.

- [x] 5.1 Complete `packages/types/src/submission.ts` — `buildSubmissionSchema(fields: Field[])` → dynamic Zod schema; required field check, email format, number coercion, radio single-select, checkbox multi-select
- [x] 5.2 Create `apps/api/src/services/submission-service.ts` — loads fields from `public-repo`, runs `buildSubmissionSchema(fields).parse(values)`, writes `responses` + `response_data` (field_label snapshot per field = `field.label` at call time), `INCR form:{formId}:response_count` in Redis; all inside a single DB transaction; rejects with `410` if form is `closed`
- [x] 5.3 Mount `apps/api/src/routes/public.ts` — `GET /public/forms/:slug` (no auth, returns `PublicForm + fields`, never `user_id`; returns `410 FORM_CLOSED` with `{ closedMessage }` if status = closed); `POST /public/forms/:slug/submit` (no auth; calls submission-service; apply `rate-limit:submit:{ip}`)
- [x] 5.4 Implement `apps/web/app/f/[slug]/page.tsx` — async server component (SSR, no ISR); fetches `GET /public/forms/:slug`; if `410` renders closed message "This form is no longer accepting responses." (D5, US-13)
- [x] 5.5 Create `apps/web/components/public/PublicForm.tsx` — client component; react-hook-form + `buildSubmissionSchema(fields)`; renders `packages/ui/src/form-field/` per field type; inline validation errors per field (US-17); on submit calls `POST /public/forms/:slug/submit`; on `201` replaces form with success message (US-16); on `410` shows closed message
- [x] 5.6 **Tests (PR 5 — Vitest integration):**
  - `GET /public/forms/:slug` → 200 with fields; never includes `user_id`
  - `POST /public/forms/:slug/submit` valid → 201; verify `response_data.field_label` = field label at submit time (INV-3)
  - Submit with required field missing (server-side bypass) → 422 with field id; no `responses` row created
  - Submit email field with invalid format → 400
  - Submit to closed form → 410; no `responses` row created
  - `response_data.field_label` snapshot: edit field label after submission → re-fetch response_data → old label still present (INV-3)
- [x] 5.7 **Tests (PR 5 — Playwright E2E):**
  - Navigate to public URL unauthenticated → form renders
  - Submit valid form → success message shown; no redirect
  - Required field left empty → inline error before network request (client-side)
  - Navigate to closed form URL → closed message shown, no fields rendered
  - Mobile 375 × 667: all fields visible, no horizontal scroll, touch targets ≥ 44 px (NFR-6, US-15); axe-core: 0 critical violations (NFR-7)

---

## PR 6 — Response Dashboard

> **Goal:** Response list (paginated, polling), individual response detail, per-form counter badge, Redis counter. Tests include 10 s polling assertion.
> **Rollback:** revert `routes/responses.ts`, `response-repo.ts`, response pages.

- [x] 6.1 Complete `packages/db/src/repositories/response-repo.ts` — `listResponses(formId, userId, page)` via `withOwner()` join, 20/page, DESC `submitted_at`; `countResponses(formId, userId)` (fallback COUNT(*) for cold start / Redis miss); `getResponseDetail(formId, responseId, userId)` returns `response_data` rows with `field_label` snapshot (INV-3); all enforce `forms.user_id = userId`
- [x] 6.2 Mount `apps/api/src/routes/responses.ts` — `GET /forms/:id/responses` (paginated list), `GET /forms/:id/responses/count` (Redis counter, falls back to DB COUNT on miss), `GET /forms/:id/responses/:responseId` (detail with snapshot labels); all apply `auth` middleware and route through `withOwner()`
- [x] 6.3 Create `apps/web/lib/polling.ts` — `useResponseCount(formId, interval)` hook; polls `GET /forms/:id/responses/count` every 10 s (`RESPONSE_POLL_INTERVAL_MS` env, default 10000); triggers refetch of response list only when count changes (D3)
- [x] 6.4 Implement `apps/web/app/(dashboard)/forms/[formId]/responses/page.tsx` — RSC initial load + client polling via `useResponseCount`; renders `ResponseTable` (submitted_at + row number + link to detail); pagination controls (20/page); response count badge in heading
- [x] 6.5 Implement `apps/web/app/(dashboard)/forms/[formId]/responses/[responseId]/page.tsx` — RSC; fetches detail; renders field label + value pairs using snapshot labels (INV-3); shows `submitted_at`
- [x] 6.6 Update `apps/web/app/(dashboard)/forms/page.tsx` — add response count badge per form card sourced from `responseCount` in `GET /forms` response (Redis counter, US-20)
- [x] 6.7 **Tests (PR 6 — Vitest integration):**
  - `GET /forms/:id/responses` → paginated 20/page, DESC order
  - `GET /forms/:id/responses/count` → returns Redis counter; verify counter increments after new submission
  - `GET /forms/:id/responses/:responseId` → returns `field_label` from snapshot, not live label
  - **INV-2 negative path:** creator B requests `GET /forms/:id/responses` on creator A's form → 404
  - `GET /forms/:id/responses/:responseId` cross-creator → 404

---

## PR 7 — XLSX Export

> **Goal:** ExcelJS streaming export; `submitted_at` first column; snapshot labels from `response_data`; download button in UI. Performance test: 10K rows < 5 s (NFR-2).
> **Rollback:** revert `routes/export.ts`, `export-service.ts`, download button in responses page.

- [x] 7.1 Create `packages/db/src/repositories/export-repo.ts` — `streamResponsesForExport(formId, userId)` cursor/generator; each row: `submitted_at` + `response_data[]` with `field_label`, `field_position` (position at submit time — from the field's position at submission), `value`; enforces `withOwner()`; ordered by `submitted_at` ASC
- [x] 7.2 Create `apps/api/src/services/export-service.ts` — install ExcelJS; use `stream.xlsx.WorkbookWriter`; column 0 = `submitted_at` (ISO 8601); remaining columns = union of distinct `field_label` values ordered by `field_position` across all response rows; pipe writer to `PassThrough` stream; guard against CSV formula injection (prefix `=`, `+`, `-`, `@` with `'`); empty form → headers-only file, HTTP 200
- [x] 7.3 Mount `apps/api/src/routes/export.ts` — `GET /forms/:id/export`; auth middleware; calls `export-service.ts`; sets `Content-Disposition: attachment; filename="{slugified-title}-responses.xlsx"` and `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`; streams response body
- [x] 7.4 Add "Export" button in `apps/web/app/(dashboard)/forms/[formId]/responses/page.tsx` — links to `GET /forms/:id/export` (simple anchor download)
- [x] 7.5 **Tests (PR 7 — Vitest unit + integration):**
  - Export owned form with 3 responses → `submitted_at` is first column; column headers = snapshot `field_label` values in position order
  - Edit a field label after submission → export still shows original label, not updated label (INV-3 / C4)
  - Export form with 0 responses → HTTP 200; valid `.xlsx` with headers only, no data rows
  - Cross-creator export → 404 (INV-2)
  - **NFR-2 load test:** seed 10,000 response rows; trigger export; assert full response received in < 5 s (Vitest + timer assertion or Playwright `request` timing)
  - Formula injection guard: submit response with value `=SUM(1+1)`; assert exported cell contains `'=SUM(1+1)`, not a formula
