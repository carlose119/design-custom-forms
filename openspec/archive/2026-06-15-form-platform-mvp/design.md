# Technical Design — form-platform-mvp

**Change:** `form-platform-mvp` | **Project:** design-custom-forms | **Date:** 2026-06-15 | **Phase:** Design
**Reads:** `proposal.md`, `PRD.md` (v1.0) | **Locked stack:** PRD §6 | **Invariants:** proposal §5 (C1–C5)

> This document defines the HOW at the architectural level: structure, boundaries, data flow, and the decisions (with rejected alternatives) that bind the spec, tasks, and apply phases. It does not enumerate implementation tasks.

---

## Quick path (how the system fits together)

1. **Two apps, one repo.** `apps/web` (Next.js 15) renders the dashboard (RSC/SPA) and the public form (SSR). `apps/api` (Hono) owns all REST endpoints and the database.
2. **Three shared packages.** `packages/db` is the ONLY module that talks to MariaDB and is the ONLY place ownership-scoped queries live. `packages/types` holds the Zod schemas and TS interfaces shared by web + api. `packages/ui` holds shadcn/ui components.
3. **Every owned-resource read/write goes through a `withOwner(userId)` repository helper** in `packages/db`. The API layer never writes raw SQL against `forms`/`fields`/`responses`/`response_data`. This is the single most important invariant (C1/C2).
4. **The public path is unauthenticated and slug-keyed.** `GET /public/forms/:slug` and `POST /public/forms/:slug/submit` are the only endpoints reachable without a session. Internal IDs and `user_id` never cross this boundary.
5. **Responses are read by polling** a Redis-backed counter for the freshness signal, then fetching the paginated list only when the counter advances.

---

## 1. Monorepo structure (detailed)

```
/
├── apps/
│   ├── web/                      # Next.js 15 (App Router + RSC)
│   │   ├── app/
│   │   │   ├── (dashboard)/      # authenticated route group
│   │   │   │   ├── layout.tsx    # session guard, shell
│   │   │   │   ├── forms/
│   │   │   │   │   ├── page.tsx              # form list + counters (US-20)
│   │   │   │   │   ├── new/page.tsx          # create form (US-05)
│   │   │   │   │   └── [formId]/
│   │   │   │   │       ├── edit/page.tsx     # builder: fields, reorder (US-06–10)
│   │   │   │   │       ├── responses/page.tsx        # list + polling (US-18, US-20)
│   │   │   │   │       └── responses/[responseId]/page.tsx  # detail (US-19)
│   │   │   ├── (auth)/           # login, register, reset routes (US-01–04)
│   │   │   ├── f/[slug]/page.tsx # PUBLIC form render — SSR, no auth (US-14–17)
│   │   │   ├── api/              # only thin BFF proxies / route handlers if needed
│   │   │   └── layout.tsx        # root: security headers consumer, providers
│   │   ├── components/           # web-only composed components (builder, response table)
│   │   ├── lib/
│   │   │   ├── api-client.ts     # typed fetch wrapper → apps/api
│   │   │   ├── session.ts        # reads Lucia session cookie server-side
│   │   │   └── polling.ts        # response-list polling hook
│   │   ├── next.config.ts        # security headers (CSP, HSTS, X-Frame-Options)
│   │   └── package.json
│   │
│   └── api/                      # Hono (Node.js 22)
│       ├── src/
│       │   ├── index.ts          # app bootstrap, middleware chain, route mount
│       │   ├── middleware/
│       │   │   ├── auth.ts        # session validation → sets c.var.userId
│       │   │   ├── rate-limit.ts  # Redis token bucket for auth routes (C5)
│       │   │   ├── error.ts       # maps thrown AppError → error envelope
│       │   │   └── security.ts    # security headers on API responses
│       │   ├── routes/
│       │   │   ├── auth.ts        # register, login, logout, reset (US-01–04)
│       │   │   ├── forms.ts       # CRUD + publish/close (US-05–13)
│       │   │   ├── public.ts      # slug render + submit, NO auth (US-14–17)
│       │   │   ├── responses.ts   # list + detail (US-18–20)
│       │   │   └── export.ts      # xlsx streaming (US-21–22)
│       │   ├── services/          # business logic; calls packages/db repos
│       │   │   ├── auth-service.ts
│       │   │   ├── form-service.ts
│       │   │   ├── slug-service.ts        # unique slug + collision retry
│       │   │   ├── submission-service.ts  # validates + writes label snapshot (C4)
│       │   │   └── export-service.ts      # ExcelJS streaming
│       │   ├── lib/
│       │   │   ├── redis.ts
│       │   │   ├── mailer.ts      # email provider adapter (see §4)
│       │   │   └── errors.ts      # AppError + error codes
│       │   └── env.ts             # validated env (zod)
│       └── package.json
│
├── packages/
│   ├── db/                       # Drizzle ORM — SOLE database boundary
│   │   ├── src/
│   │   │   ├── schema/
│   │   │   │   ├── users.ts
│   │   │   │   ├── forms.ts
│   │   │   │   ├── fields.ts
│   │   │   │   ├── responses.ts
│   │   │   │   ├── response-data.ts
│   │   │   │   ├── auth-tokens.ts   # email-confirm + reset tokens (see §4)
│   │   │   │   └── sessions.ts      # Lucia session table
│   │   │   ├── repositories/        # ownership-scoped query helpers (C1)
│   │   │   │   ├── owner.ts          # withOwner(userId) primitive
│   │   │   │   ├── form-repo.ts
│   │   │   │   ├── field-repo.ts
│   │   │   │   ├── response-repo.ts
│   │   │   │   └── public-repo.ts    # slug-keyed, NON-owner reads (intentional)
│   │   │   ├── client.ts            # drizzle connection (mysql2 pool)
│   │   │   └── index.ts             # exports repos ONLY (not raw db handle)
│   │   ├── drizzle/                 # generated migrations (drizzle-kit)
│   │   ├── drizzle.config.ts
│   │   └── package.json
│   │
│   ├── ui/                        # shadcn/ui shared components
│   │   ├── src/
│   │   │   ├── components/         # button, input, select, dialog, toast, table…
│   │   │   ├── form-field/         # renderers per field type (text/email/.../checkbox)
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── types/                     # Shared contracts (zod = source of truth)
│       ├── src/
│       │   ├── field.ts            # FieldType enum, FieldSchema, options shape
│       │   ├── form.ts             # FormSchema, FormStatus
│       │   ├── response.ts         # ResponseSchema, ResponseData
│       │   ├── auth.ts             # RegisterSchema, LoginSchema, ResetSchema
│       │   ├── api.ts              # ErrorEnvelope, Paginated<T>
│       │   ├── submission.ts       # buildSubmissionSchema(fields) → dynamic zod
│       │   └── index.ts
│       └── package.json
│
├── turbo.json                     # pipeline: build, lint, test, db:migrate
├── package.json                   # workspaces, shared scripts
├── tsconfig.base.json
└── pnpm-workspace.yaml
```

### Package dependency rules (enforced boundaries)

| From → To | Allowed? | Rationale |
|-----------|----------|-----------|
| `apps/api` → `packages/db` | ✅ | Only path to the database |
| `apps/api` → `packages/types` | ✅ | Validation + contracts |
| `apps/web` → `packages/types` | ✅ | Shared client/server validation |
| `apps/web` → `packages/ui` | ✅ | Components |
| `apps/web` → `packages/db` | ❌ | Web NEVER touches the DB directly; goes through `apps/api` |
| `apps/api` → raw `mysql2` | ❌ | All DB access through `packages/db` repositories |
| Any consumer → `packages/db` raw `db` handle | ❌ | `packages/db/index.ts` exports repositories only |

> The `apps/web` → `packages/db` ban and the "repositories only" export are what make C1 enforceable: there is structurally no place to write an unscoped query outside the audited repository layer.

---

## 2. API design (REST)

**Base conventions**
- JSON request/response. Auth via Lucia session cookie (httpOnly) — see §4 decision.
- All authenticated endpoints resolve `userId` from the session in `middleware/auth.ts`; handlers never trust a `userId` from the request body.
- Errors use the standard envelope `{ "error": { "code", "message" } }` (§8).
- Pagination: `?page=1&pageSize=20`, response `{ data: T[], page, pageSize, total }`.

### Auth (`routes/auth.ts`)

| Method | Path | Auth | Request body | Success response | Errors |
|--------|------|------|--------------|------------------|--------|
| POST | `/auth/register` | none | `{ email, password }` | `201 { userId }` (confirmation email sent) | `400` VALIDATION, `409` EMAIL_TAKEN, `429` RATE_LIMITED |
| POST | `/auth/register/confirm` | none | `{ token }` | `200 { confirmed: true }` | `400` INVALID_TOKEN, `410` TOKEN_EXPIRED |
| POST | `/auth/login` | none | `{ email, password }` | `200 { user }` + sets session cookie | `400` VALIDATION, `401` INVALID_CREDENTIALS, `403` EMAIL_NOT_CONFIRMED, `429` RATE_LIMITED |
| POST | `/auth/logout` | session | — | `204` + clears cookie | `401` UNAUTHENTICATED |
| POST | `/auth/reset-password` | none | `{ email }` | `202` (always — no user enumeration) | `429` RATE_LIMITED |
| POST | `/auth/reset-password/confirm` | none | `{ token, password }` | `200 { reset: true }` | `400` INVALID_TOKEN/VALIDATION, `410` TOKEN_EXPIRED |

> Endpoint adjustment vs. brief: `POST /auth/register/confirm` is added to satisfy US-01's confirmation email; the brief listed reset confirm but not register confirm. Both follow the same single-use token pattern (§4).

### Forms (`routes/forms.ts`) — all owner-scoped (C1/C2)

| Method | Path | Auth | Request body | Success response | Errors |
|--------|------|------|--------------|------------------|--------|
| GET | `/forms` | session | — | `200 { data: FormSummary[] }` (includes `responseCount`, US-20) | `401` |
| POST | `/forms` | session | `{ title, description? }` | `201 { form }` (status `draft`) | `400` VALIDATION, `401` |
| GET | `/forms/:id` | session | — | `200 { form, fields }` | `401`, `404` NOT_FOUND (also returned when not owner — no leak) |
| PUT | `/forms/:id` | session | `{ title?, description?, fields: Field[] }` | `200 { form, fields }` (full field set incl. order, US-07/08) | `400`, `401`, `404` |
| DELETE | `/forms/:id` | session | — | `204` (cascade fields/responses) | `401`, `404` |
| POST | `/forms/:id/publish` | session | — | `200 { form }` (status `published`, slug assigned, US-11) | `401`, `404`, `409` NO_FIELDS |
| POST | `/forms/:id/close` | session | `{ closedMessage? }` | `200 { form }` (status `closed`, US-13) | `401`, `404` |

> Field create/reorder/delete (US-06–09) are handled through `PUT /forms/:id` with the full ordered field array, not per-field endpoints. Rationale: the builder edits a form holistically and saves atomically; this keeps reorder + delete + add in one transaction and avoids partial-state bugs. Single-write atomicity also makes the in-session reversible soft-delete (US-09) a pure client concern until save.

### Public (`routes/public.ts`) — NO auth, slug-keyed

| Method | Path | Auth | Request body | Success response | Errors |
|--------|------|------|--------------|------------------|--------|
| GET | `/public/forms/:slug` | none | — | `200 { form: PublicForm, fields }` (no `user_id`, no internal IDs beyond field ids needed to submit) | `404` NOT_FOUND, `410` FORM_CLOSED (returns `{ closedMessage }`) |
| POST | `/public/forms/:slug/submit` | none | `{ values: { [fieldId]: value } }` | `201 { submitted: true }` | `400` VALIDATION, `404`, `410` FORM_CLOSED, `429` RATE_LIMITED (anti-spam) |

> The public render returns only what the renderer needs: form title/description, `closedMessage` when closed, and the field list (id, type, label, required, options). It never returns `user_id`, timestamps, or counts.

### Responses (`routes/responses.ts`) — owner-scoped

| Method | Path | Auth | Query/body | Success response | Errors |
|--------|------|------|------------|------------------|--------|
| GET | `/forms/:id/responses` | session | `?page&pageSize=20` | `200 { data: ResponseSummary[], page, pageSize, total }` (DESC by `submitted_at`, US-18) | `401`, `404` |
| GET | `/forms/:id/responses/count` | session | — | `200 { count }` (served from Redis counter; polling freshness signal, §5) | `401`, `404` |
| GET | `/forms/:id/responses/:responseId` | session | — | `200 { response, data: ResponseDataItem[] }` (snapshot labels, US-19, C4) | `401`, `404` |

### Export (`routes/export.ts`) — owner-scoped

| Method | Path | Auth | Response | Errors |
|--------|------|------|----------|--------|
| GET | `/forms/:id/export` | session | `200` streaming `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, `Content-Disposition: attachment; filename="{slug-title}-responses.xlsx"` | `401`, `404` |

---

## 3. MariaDB schema (complete DDL)

The five PRD tables are authoritative. Two operational tables are added for auth (`sessions` for Lucia, `auth_tokens` for confirm/reset). Indexes are added per the brief plus the columns the hot queries filter/sort on.

```sql
-- ── users ───────────────────────────────────────────────
CREATE TABLE users (
  id            CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email_confirmed_at DATETIME NULL,            -- US-01 confirmation gate (§4)
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ── sessions (Lucia v3) ─────────────────────────────────
CREATE TABLE sessions (
  id         VARCHAR(255) NOT NULL PRIMARY KEY,   -- Lucia session id
  user_id    CHAR(36)     NOT NULL,
  expires_at DATETIME     NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_sessions_user_id (user_id)
);

-- ── auth_tokens (email confirm + password reset) ────────
CREATE TABLE auth_tokens (
  id         CHAR(36) NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  user_id    CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL,                    -- sha256(raw token), never store raw
  purpose    ENUM('email_confirm','password_reset') NOT NULL,
  expires_at DATETIME NOT NULL,                    -- 1 h TTL (C5)
  used_at    DATETIME NULL,                         -- single-use (C5)
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_auth_tokens_hash (token_hash),
  INDEX idx_auth_tokens_user_purpose (user_id, purpose)
);

-- ── forms ───────────────────────────────────────────────
CREATE TABLE forms (
  id             CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  user_id        CHAR(36)     NOT NULL,             -- ownership anchor (C1/C2)
  title          VARCHAR(255) NOT NULL,
  description    TEXT,
  slug           VARCHAR(100) NOT NULL UNIQUE,      -- public id; UNIQUE handles race (Risk 4)
  status         ENUM('draft','published','closed') NOT NULL DEFAULT 'draft',
  closed_message VARCHAR(500) NULL,                 -- US-13 configurable message
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_forms_user_id (user_id),               -- brief: forms.user_id
  INDEX idx_forms_slug (slug)                       -- brief: forms.slug (UNIQUE already indexes; explicit per brief)
);

-- ── fields ──────────────────────────────────────────────
CREATE TABLE fields (
  id         CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  form_id    CHAR(36)     NOT NULL,
  type       ENUM('text','email','number','textarea','radio','checkbox') NOT NULL,
  label      VARCHAR(255) NOT NULL,
  required   BOOLEAN      NOT NULL DEFAULT FALSE,
  options    JSON,                                  -- radio/checkbox choices
  position   INT          NOT NULL DEFAULT 0,       -- US-07 order
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE,
  INDEX idx_fields_form_id (form_id)               -- brief: fields.form_id
);

-- ── responses ───────────────────────────────────────────
CREATE TABLE responses (
  id           CHAR(36)  NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  form_id      CHAR(36)  NOT NULL,
  submitted_at DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE,
  INDEX idx_responses_form_id (form_id),                       -- brief: responses.form_id
  INDEX idx_responses_form_id_submitted_at (form_id, submitted_at)  -- list sort (US-18)
);

-- ── response_data ───────────────────────────────────────
CREATE TABLE response_data (
  id          CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  response_id CHAR(36)     NOT NULL,
  field_id    CHAR(36)     NOT NULL,
  field_label VARCHAR(255) NOT NULL,                -- SNAPSHOT at submit time (C4)
  value       TEXT,
  FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE,
  INDEX idx_response_data_response_id (response_id) -- brief: response_data.response_id
);
```

> `field_id` in `response_data` is intentionally NOT a hard FK to `fields` — a creator may delete a field after submissions exist, and the historical response must survive (C4). The label snapshot, not the live field, is the source of truth for detail and export.

### Drizzle ownership-scoped query helpers (C1 at the type level)

The repository layer is the only exported surface of `packages/db`. The `withOwner` primitive guarantees the `forms.user_id` predicate is always present.

```ts
// packages/db/src/repositories/owner.ts
// Branded type so a userId cannot be accidentally swapped for any string.
export type OwnerId = string & { readonly __brand: 'OwnerId' };

// Owned tables can only be queried through a scope created from an OwnerId.
export function withOwner(userId: OwnerId) {
  return {
    // Every owned read joins/filters through forms.user_id.
    forms: {
      list: () => db.select(...).from(forms).where(eq(forms.userId, userId)),
      byId: (id: string) =>
        db.select(...).from(forms).where(and(eq(forms.id, id), eq(forms.userId, userId))),
    },
    fields: {
      byForm: (formId: string) =>
        db.select(...).from(fields)
          .innerJoin(forms, eq(fields.formId, forms.id))
          .where(and(eq(fields.formId, formId), eq(forms.userId, userId))),
    },
    responses: {
      list: (formId: string, page: Page) =>
        db.select(...).from(responses)
          .innerJoin(forms, eq(responses.formId, forms.id))
          .where(and(eq(responses.formId, formId), eq(forms.userId, userId)))
          .orderBy(desc(responses.submittedAt)) ... ,
      detail: (formId: string, responseId: string) => /* same join, returns response_data */,
    },
  };
}
```

Rules that make this enforceable:
- `packages/db/index.ts` exports `withOwner`, `publicRepo`, and `authRepo` — never the raw `db` handle.
- `OwnerId` is produced only by `middleware/auth.ts` from a validated session; request bodies cannot mint one.
- `publicRepo` (slug-keyed, deliberately non-owner) is the single audited exception, used only by `routes/public.ts`.
- Tests assert the negative path: `withOwner(B).forms.byId(formOwnedByA)` returns empty (C2).

---

## 4. Authentication design

### Decision: session-based (Lucia v3, httpOnly cookie) — NOT JWT

| Criterion | Session cookie (chosen) | JWT + refresh (PRD §6 / US-02 mention) |
|-----------|-------------------------|----------------------------------------|
| Logout / revocation (US-04: "invalidate token on server") | Delete the session row — instant, server-authoritative | Access tokens are valid until expiry; needs a denylist → reintroduces server state anyway |
| Lucia v3 native model | Lucia v3 is session-first; this is its happy path | Bolting JWT onto Lucia fights the library |
| Architecture is a modular monolith with a DB | Session table is trivial; no horizontal-scale problem at MVP (sessions in MariaDB/Redis) | JWT's stateless edge benefit is unneeded here |
| US-04 acceptance ("invalidate token on server") | Satisfied directly | Only satisfiable with extra revocation infra |

**Rationale.** US-02 mentions "JWT with refresh token," but US-04 demands server-side invalidation on logout, which a pure JWT cannot deliver without a server-side denylist — at which point we have rebuilt sessions with more moving parts. Lucia v3's session model satisfies US-02's intent (persistent 7-day session) AND US-04's hard requirement with one mechanism. Sessions live in the `sessions` table (`expires_at` = 7 days, sliding renewal). This is the explicit divergence from the PRD wording, justified by the acceptance criteria.

> If a future version needs stateless edge auth, the `sessions` table can back a short-lived signed token without changing the data isolation model.

### Password & rate limiting (C5)
- **Hashing:** bcrypt, cost factor 12. `password_hash VARCHAR(255)`.
- **Rate limit:** Redis token bucket, 5 attempts / 15 min per IP, key `rate-limit:auth:{ip}`. Applied to `/auth/login`, `/auth/register`, `/auth/reset-password`, and public submit (separate key `rate-limit:submit:{ip}`). `middleware/rate-limit.ts`, fails closed on the limited route with `429 RATE_LIMITED`.

### Email confirmation flow (US-01)
- On register: generate a 32-byte random token, store `sha256(token)` in `auth_tokens` (purpose `email_confirm`, `expires_at = now + 1h`), email the raw token as a link to `apps/web` confirm page → `POST /auth/register/confirm`.
- Confirm: look up by `token_hash`, reject if `used_at IS NOT NULL` or expired, set `users.email_confirmed_at`, set `used_at` (single-use).

**Decision (open question resolved): email confirmation IS a hard gate for login.** `POST /auth/login` returns `403 EMAIL_NOT_CONFIRMED` if `email_confirmed_at IS NULL`. Rationale: prevents unverified-email accounts from polluting the activation funnel and is the safer default; US-01 explicitly requires a confirmation email and the cost of gating is one extra screen. Re-send-confirmation is a thin addition to the same token flow.

### Password reset flow (US-03) — same token pattern
- `POST /auth/reset-password`: always returns `202` regardless of whether the email exists (no user enumeration). If the user exists and is confirmed, issue an `auth_tokens` row (purpose `password_reset`, 1h TTL) and email the link.
- `POST /auth/reset-password/confirm`: validate token (single-use, unexpired), rehash new password (bcrypt 12), set `used_at`, and invalidate all existing sessions for that user (defense for shared devices).

### Email provider (open question resolved)
- **Adapter pattern:** `apps/api/src/lib/mailer.ts` exposes a `Mailer` interface (`sendConfirmation`, `sendReset`). MVP default implementation is **Resend** (simple API, generous free tier, good DX); a `ConsoleMailer` is used in dev/test. Provider choice is isolated behind the interface so it is a one-file swap and never leaks into services. Tests use a fake `Mailer` and assert the token, not real delivery.

---

## 5. Real-time responses design

### Decision: short polling, Redis-backed counter as the freshness signal

| Approach | Verdict |
|----------|---------|
| **Short polling (chosen)** | Simplest, stateless, HTTP/1.1 friendly, fits the modular monolith and the explicit MVP allowance ("polling is acceptable", proposal scope). |
| SSE | One-way fits, but adds long-lived connections to a stateless backend on Railway/Render with no MVP payoff. |
| WebSocket | Bidirectional power unused; explicitly deferred in proposal scope. |

**Mechanism.**
- On every successful submit, `submission-service` does `INCR form:{formId}:response_count` in Redis (and the row is written to MariaDB in the same request). Redis is the fast freshness signal; MariaDB is the source of truth (counter is reconciled from `COUNT(*)` on cache miss / cold start).
- Dashboard polls `GET /forms/:id/responses/count` every **10 seconds** (open question resolved: 10 s balances "near real time" perception against DB/Redis load at MVP scale; configurable via env `RESPONSE_POLL_INTERVAL_MS`).
- The expensive list query `GET /forms/:id/responses` is fetched **only when the counter increases** (or on page/pagination change), not on every poll tick. The counter endpoint is O(1) Redis; the list endpoint hits MariaDB only when there is genuinely new data.
- US-20 form-card counters read the same Redis counter in `GET /forms`.

> This keeps "real time" cheap (Risk 5): the high-frequency call is a Redis GET; the DB-touching list call fires only on actual change.

---

## 6. XLSX export design

- **Library:** ExcelJS in **streaming mode** (`stream.xlsx.WorkbookWriter`) to hold the 10K-row / 5 s NFR without exhausting memory (Risk 6).
- **Column order:** `submitted_at` first (US-22), then one column per field in `position` order.
- **Label source:** columns and cell mapping read from `response_data.field_label` (the snapshot, C4), NOT the live `fields` table. Because a response may have been submitted under an older field set, the export header is the **union of distinct `field_label` values across the form's responses, ordered by the field `position` at submit time** (carried via a `position` snapshot or resolved through the field id when still present). A field deleted after some submissions still appears for the rows that have it; rows lacking it get an empty cell.
- **Filename:** `{slugified(form.title)}-responses.xlsx` via `Content-Disposition: attachment`.
- **Transport:** Hono streaming response — pipe the ExcelJS writer to the HTTP body; never buffer the whole workbook in memory.
- **Ownership:** the export query runs through `withOwner(userId).responses` — a creator can only export their own form (C2). Load-test with ~10K synthetic responses (Risk 6 mitigation).

> Snapshot-vs-live is the load-bearing rule: a Playwright/Vitest test must edit a field label after a submission and assert the export still shows the original label (C4 / Risk 2).

---

## 7. Public form rendering

- **Render:** Next.js **SSR** for `/f/[slug]` (`page.tsx` is an async server component). **No ISR** — form `status` can flip `published`→`closed` at any moment, so each request fetches live via `GET /public/forms/:slug`. Stale ISR could show a closed form as open or vice versa.
- **Performance (Risk 3):** the public route ships minimal client JS — only the interactive field components and the submit handler are client components; the page shell, labels, and layout are server-rendered for LCP < 2 s on 3G. No dashboard code is imported into this route (separate route group keeps bundles split).
- **Client validation:** `react-hook-form` + `zod`, schema produced by `buildSubmissionSchema(fields)` in `packages/types` (required flags, type rules: email format, number coercion, radio single / checkbox multi). Inline per-field errors (US-17).
- **Server validation (mandatory, C5):** `POST /public/forms/:slug/submit` re-runs the SAME `buildSubmissionSchema(fields)` server-side. Client validation is UX only; the server is authoritative and rejects with `400 VALIDATION` regardless of client state. Closed/unpublished forms reject with `410`.
- **Submission write (C4):** `submission-service` loads the live fields, validates, then writes `responses` + `response_data` capturing `field_label` snapshot per value, inside one transaction, then `INCR` the Redis counter.
- **Confirmation (US-16):** server returns `201 { submitted: true }`; the client shows an inline success state with no external redirect.

---

## 8. Cross-cutting concerns

### Data isolation invariant (C1/C2) — mandatory pattern
- All owned-resource access goes through `withOwner(userId)` (§3). The API layer is forbidden from importing the raw Drizzle handle; `packages/db` does not export it.
- `userId` originates ONLY from the validated session (`middleware/auth.ts` → `c.var.userId` typed as `OwnerId`), never from request input.
- Not-found and not-owned both return `404` — never `403` distinguishing existence — so ownership is not probeable.
- **Required negative-path tests:** for every owned endpoint, a test where creator B targets creator A's resource must return `404`/empty (C2). This is a definition-of-done gate, not optional.

### Error handling — standard envelope
- Shape (in `packages/types/api.ts`): `{ "error": { "code": string, "message": string } }`.
- `code` is a stable machine-readable enum (`VALIDATION`, `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `EMAIL_NOT_CONFIRMED`, `EMAIL_TAKEN`, `NOT_FOUND`, `FORM_CLOSED`, `NO_FIELDS`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `RATE_LIMITED`, `INTERNAL`).
- `message` is human-readable and MUST NOT leak cross-tenant data, stack traces, or whether an email exists.
- Services throw typed `AppError(code, status, message)`; `middleware/error.ts` is the single translation point to the envelope. Uncaught errors → `500 INTERNAL` with a generic message.

### Security headers (C5)
- **`apps/web/next.config.ts`** `headers()`: `Strict-Transport-Security` (HSTS, includeSubDomains, preload), `Content-Security-Policy` (default-src self; restrict script/style; no inline except hashed), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **`apps/api/src/middleware/security.ts`**: same baseline on API responses plus strict CORS (allow only the known web origin), no wildcard. Session cookie flags: `httpOnly`, `secure`, `sameSite=lax`.
- **XSS:** all respondent input is stored as text and rendered escaped (React escapes by default); the export writes values as cell text, never formulas (guard against CSV/formula injection by prefixing risky leading chars).

---

## Decisions log (ADR-style)

| # | Decision | Alternatives rejected | Why |
|---|----------|----------------------|-----|
| D1 | Session-based auth via Lucia v3 (httpOnly cookie) | JWT + refresh (PRD wording) | US-04 needs server-side logout invalidation; JWT needs a denylist = sessions with extra parts. Lucia is session-first. |
| D2 | Field edits via single `PUT /forms/:id` with full ordered field array | Per-field CRUD endpoints | Atomic save of add/reorder/delete in one transaction; in-session soft-delete (US-09) stays client-side until save. |
| D3 | Short polling, 10 s, Redis counter as freshness signal; list fetched only on counter change | SSE, WebSocket | Simplest, stateless, MVP-allowed; keeps the high-frequency call O(1) on Redis (Risk 5). |
| D4 | Export reads `response_data.field_label` snapshot, ExcelJS streaming | Read live `fields`; buffer whole workbook | C4 export integrity; streaming meets 10K/5 s NFR (Risk 6). |
| D5 | Public form SSR, no ISR | ISR/SSG | Form status can flip live; stale cache would misrepresent open/closed state. |
| D6 | Email confirmation is a hard login gate | Soft (allow login pre-confirm) | Cleaner activation funnel, safer default; US-01 mandates confirmation email. |
| D7 | Email via `Mailer` adapter, Resend default + Console in dev/test | Hardcode a provider | Provider isolated to one file; tests assert tokens, not delivery. |
| D8 | `packages/db` exports repositories only; `withOwner(OwnerId)` is the sole owned-data path | Allow raw `db` in api; ad-hoc queries | Structural enforcement of C1/C2 — no place to write an unscoped query. |
| D9 | `response_data.field_id` is a soft reference (no hard FK) | Hard FK to `fields` | Field deletion must not destroy historical responses (C4). |

---

## Checklist (design acceptance)

- [ ] Monorepo structure with `apps/{web,api}` + `packages/{db,ui,types}` and enforced dependency rules.
- [ ] Every owned endpoint defined with auth, request, response, and error codes; not-owned returns `404`.
- [ ] Public endpoints (`/public/forms/:slug`, submit) are the only unauthenticated routes and never leak `user_id`.
- [ ] Schema includes all 5 PRD tables + `sessions` + `auth_tokens`, with all brief-required indexes.
- [ ] `withOwner(userId)` is the documented mandatory pattern; raw db handle not exported.
- [ ] Auth decision (session over JWT) justified against US-04; bcrypt 12; rate limit `rate-limit:auth:{ip}` 5/15min; token flows single-use 1h.
- [ ] Real-time approach chosen (polling 10 s + Redis counter) with list-on-change strategy.
- [ ] XLSX: streaming, `submitted_at` first, snapshot labels, slugified filename, streaming transport.
- [ ] Public render SSR (no ISR), client+server validation share one Zod schema in `packages/types`.
- [ ] Error envelope `{ error: { code, message } }` standardized; security headers on web + api.

## Next step

`sdd-tasks` — once the spec is also complete (both spec and design are dependencies of tasks). Tasks will sequence: foundation (monorepo + db + auth) → builder → publishing → respondent → dashboard → export, with negative-path isolation tests gating each owned-resource slice.
