# Technical Documentation — Design Custom Forms

This document describes the system **as currently implemented in code**. For product intent and rationale, see [PRD.md](../PRD.md) and the archived SDD artifacts at `openspec/archive/2026-06-15-form-platform-mvp/`.

## 1. Architecture overview

Monorepo (npm workspaces + Turborepo) with two deployable apps and three shared packages:

- **`apps/api`** — Hono HTTP API, TypeScript, run on Node via `@hono/node-server`. Built around a dependency-injected `createApp(deps?: AppDeps)` factory: route groups mount conditionally based on which dependencies are supplied. Tests construct `AppDeps` with mocks; `apps/api/src/index.ts` wires real instances in production via `buildAppDeps()` (`apps/api/src/lib/deps.ts`).
- **`apps/web`** — Next.js 15 App Router, React 19. Server components fetch data via a typed API client (`lib/api.ts`); client components handle forms (`react-hook-form` + Zod) and the drag-and-drop field builder (`@dnd-kit`).
- **`packages/db`** — Drizzle ORM schema (MySQL/MariaDB dialect), migrations (`drizzle-kit`), and repository factories. Repositories are the only code that touches the database; routes never query Drizzle directly.
- **`packages/types`** — Zod schemas and inferred TypeScript types shared between `apps/api` and `apps/web` (DTOs, error codes, dynamic submission-schema builder).
- **`packages/ui`** — Placeholder for a shared component library; currently empty.

Ownership enforcement is centralized: `packages/db/src/withOwner.ts` defines a branded `OwnerId` type and `asOwnerId()`, which is called in exactly one place — `apps/api/src/middleware/auth.ts`, after `requireAuth` validates the session. `withOwner(db, ownerId)` returns scoped `forms`/`fields` repositories so a route can never accidentally query another user's data by forgetting a `WHERE userId = ?` clause.

## 2. Data model

All tables use `char(36)` UUIDs as primary keys (generated via `UUID()` at the DB layer), except `sessions.id` (Lucia-issued string).

| Table | Key columns | Notes |
|---|---|---|
| `users` | `email` (unique), `passwordHash`, `emailConfirmedAt` | Email confirmation gates login. |
| `sessions` | `userId`, `expiresAt` | Lucia v3 session store, indexed on `userId`. |
| `auth_tokens` | `userId`, `tokenHash` (sha256, unique), `purpose` (`email_confirm` \| `password_reset`), `expiresAt`, `usedAt` | Raw tokens are never persisted, only their hash. |
| `forms` | `userId`, `title`, `slug` (unique), `status` (`draft`\|`published`\|`closed`), `closedMessage` | `userId` is the ownership anchor; indexed on `userId` and `slug`. |
| `fields` | `formId`, `type` (`text`\|`email`\|`number`\|`textarea`\|`radio`\|`checkbox`), `label`, `required`, `options` (json), `position` | Indexed on `formId`. |
| `responses` | `formId`, `submittedAt` | Composite index `(formId, submittedAt)` for paginated listing. |
| `response_data` | `responseId`, `fieldId` (**not** a hard FK), `fieldLabel`, `fieldPosition`, `value` | `fieldLabel`/`fieldPosition` are snapshots taken at submit time — deleting or editing a field must not corrupt historical responses. This is a deliberate invariant, not an oversight. |

### Why `response_data` snapshots label/position instead of joining `fields`

If a creator edits or deletes a field after responses exist, a live join would silently rewrite history (wrong label shown for an old answer) or break (deleted field → orphaned join). Submission time copies `fieldLabel`/`fieldPosition` into `response_data`, and exports/detail views read from the snapshot, never from `fields`. This is enforced by `packages/db/src/repositories/export-repo.ts` (`getAllForExport` never joins `fields`) and `response-repo.ts#submit`.

## 3. API reference

Base path is unprefixed except where noted; all responses use the envelope `{ error: { code, message } }` on failure (`apps/api/src/lib/errors.ts` / `middleware/error.ts`), mapped from `AppError`. Unhandled exceptions become a generic `500 INTERNAL` with no stack trace leaked.

### Health

| Method | Path | Auth |
|---|---|---|
| GET | `/health` | none |

### Auth (`/auth`) — rate-limited 5 req / 15 min / IP on register, login, reset-password

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | Creates user + session, sends confirmation email. |
| POST | `/auth/register/confirm` | Consumes an `email_confirm` token. |
| POST | `/auth/login` | 403 `EMAIL_NOT_CONFIRMED` if unconfirmed. |
| POST | `/auth/logout` | Invalidates session, clears cookie, 204. |
| POST | `/auth/reset-password` | Always 202 — never reveals whether the email exists. |
| POST | `/auth/reset-password/confirm` | Consumes a `password_reset` token, invalidates all sessions. |

### Forms (`/forms`) — requires session (`requireAuth`)

| Method | Path | Notes |
|---|---|---|
| GET | `/forms` | List forms owned by the caller, with `responseCount`. |
| POST | `/forms` | Create a draft form. |
| GET | `/forms/:id` | Form + its fields; 404 if not owned. |
| PUT | `/forms/:id` | Update title/description. |
| DELETE | `/forms/:id` | 204 on success. |
| POST | `/forms/:id/publish` | Generates `slug`, sets `status=published`; 422 `NO_FIELDS` if the form has zero fields. |
| POST | `/forms/:id/close` | Sets `status=closed`. |

### Fields (`/forms/:formId/fields`) — requires session

| Method | Path | Notes |
|---|---|---|
| GET | `/forms/:formId/fields` | Ordered by `position`. |
| PUT | `/forms/:formId/fields/reorder` | Body `{ orderedIds: string[] }`; 400 `REORDER_MISMATCH` if the set of IDs doesn't match existing fields. Declared before `/:fieldId` to avoid route collision. |
| POST | `/forms/:formId/fields` | Create a field. |
| PUT | `/forms/:formId/fields/:fieldId` | Update a field. |
| DELETE | `/forms/:formId/fields/:fieldId` | Delete a field. |

### Public (`/public`) — no auth

| Method | Path | Notes |
|---|---|---|
| GET | `/public/forms/:slug` | Published → `{form, fields}` (200). Closed → `{status:"closed", title, closedMessage}` (200, no fields). Draft or missing → 404 (drafts are indistinguishable from non-existent forms). |
| POST | `/public/forms/:slug/submit` | Server-side validation (required fields, email format, numeric fields) → 422 `VALIDATION` on failure. Closed → 409 `FORM_CLOSED`. Stores a field label/position snapshot per [section 2](#2-data-model). |

### Responses (`/forms/:formId/responses`) — requires session, ownership checked first

| Method | Path | Notes |
|---|---|---|
| GET | `/forms/:formId/responses` | Paginated (`page` default 1, `limit` default 20, capped at 100). |
| GET | `/forms/:formId/responses/:responseId` | Single response, data sorted by `fieldPosition` ascending. |

### Export (`/forms/:formId/export`) — requires session

| Method | Path | Notes |
|---|---|---|
| GET | `/forms/:formId/export` | Streams an XLSX file (ExcelJS `WorkbookWriter`, buffered before responding) with `Content-Disposition: attachment`. |

## 4. Auth & session model

- **Lucia v3** with `@lucia-auth/adapter-drizzle` over the `sessions`/`users` tables. Session cookie name: `auth_session`, 7-day expiry, `httpOnly`, `sameSite=lax`, `secure` only when `NODE_ENV=production`.
- Passwords are hashed with **bcrypt** (cost factor 12) in `apps/api/src/services/auth-service.ts` — not Lucia's built-in scrypt.
- `requireAuth(lucia)` (`apps/api/src/middleware/auth.ts`) reads the cookie, calls `lucia.validateSession`, and is the **only** call site allowed to mint an `OwnerId` via `asOwnerId()`. Invalid/expired sessions get the cookie cleared and a 401 `UNAUTHENTICATED`.
- Email confirmation and password reset both go through `auth_tokens`: a random token is generated, only its sha256 hash is persisted, and it's single-use (`usedAt`) with an expiry.

## 5. Security model

`apps/api/src/middleware/security.ts` runs on every request:

- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`.
- CORS is an exact allow-list of one origin (`WEB_ORIGIN`, default `http://localhost:3000`) — no wildcard, headers only set when the request `Origin` matches exactly.

Rate limiting (`apps/api/src/lib/rate-limit.ts`) uses Redis `INCR`+`EXPIRE` keyed by `rate-limit:{namespace}:{ip}`, applied only to `/auth/register`, `/auth/login`, `/auth/reset-password` (5 requests / 15 min). It is not applied to form/field/response/export/public-submit routes.

## 6. Testing strategy

Every package uses **Vitest** (`vitest run`, own `vitest.config.ts` per package). `apps/web` additionally has **Playwright** e2e tests (`apps/web/e2e/`).

| Package | Test files |
|---|---|
| `apps/api` | 15 (`__tests__/*.test.ts` — auth, forms, fields, public, responses, export, rate-limit, security headers, middleware, errors, health, email) |
| `apps/web` | 2 unit (`api.test.ts`, `placeholder.test.ts`) + Playwright e2e suite |
| `packages/db` | 5 (schema, slug, response-repo, response-repo.list, export-repo) |
| `packages/types` | 1 |
| `packages/ui` | 1 |

API route tests build `AppDeps` from in-memory mock repositories (see `apps/api/__tests__/public.test.ts` for the pattern) rather than hitting a real database — only `packages/db`'s own tests exercise real Drizzle queries.

## 7. Known gaps

- **Zod version mismatch**: `apps/web` depends on `zod ^4`, while `apps/api` and `packages/types` depend on `zod ^3`. `packages/types`'s schemas (built with v3) are typed for consumption by v3; cross-package type compatibility with web's v4 has not been verified.
- **`packages/ui` is empty** — no shared components exist; `apps/web` styles everything locally with Tailwind.
- **`buildSubmissionSchema` in `packages/types` appears unused** — `apps/api`'s public submit route has its own hand-rolled validation instead of using the shared dynamic schema builder, despite the latter's doc comment stating it's meant to be shared between server and client validation.
- **`DATABASE_URL`** is declared in `apps/api/env.example` but never read by application code; only the discrete `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` vars are used (and only by `drizzle-kit`, not by the running API).
- **Env template naming**: `apps/api/env.example` and `apps/web/env.example` lack the conventional leading dot (`.env.example`).
- **No Node version pinned** anywhere (`engines` field, `.nvmrc`) — currently developed against Node 20.19.
