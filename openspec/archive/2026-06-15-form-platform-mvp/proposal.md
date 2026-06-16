# Proposal — form-platform-mvp

**Change:** `form-platform-mvp` | **Project:** design-custom-forms | **Date:** 2026-06-15 | **Phase:** Proposal
**Source PRD:** `PRD.md` (v1.0) | **Target release:** MVP (v1.0)

---

## 1. Intent

### What we are building

A zero-friction SaaS platform that lets non-technical creators design custom forms, publish them to a public shareable URL, collect anonymous responses, monitor them in a private dashboard, and export them to `.xlsx`. The MVP delivers the full happy path end to end: register → build → publish → respondent fills → creator reviews → export.

### Why now

The market gap is concrete: Google Forms lacks brand customization and Typeform is expensive. The product bet is that *speed and simplicity win the activation moment* — registration under 60 seconds, first form published under 5 minutes. Everything in this MVP exists to protect that activation funnel and to prove real adoption (responses arriving, exports being used).

### What success looks like

A registered creator can publish a working form in under 5 minutes, a respondent can complete it from a phone with no account, and the creator can see and export the responses — with absolute guarantee that no creator ever sees another creator's data. Success is measured against the PRD KPIs (see Section 8).

---

## 2. Scope

### In scope (MVP — US-01 through US-22)

| Epic | Stories | Capability |
|------|---------|-----------|
| 1. Authentication & Registration | US-01, US-02, US-03, US-04 | Email/password register + confirmation, JWT login (15 min access + 7 day refresh), password recovery (1 h single-use link), secure logout |
| 2. Form Builder | US-05, US-06, US-07, US-08, US-09, US-10 | Form CRUD (title + optional description), 6 field types (`text`, `email`, `number`, `textarea`, `radio`, `checkbox`), drag & drop reorder, required/optional flag, delete with confirmation, faithful preview |
| 3. Publishing & Distribution | US-11, US-12, US-13, US-14 | Publish → unique slug URL (`/f/{slug}`), one-click copy link, publish/unpublish toggle with closed-form message, anonymous public access |
| 4. Respondent Experience | US-15, US-16, US-17 | Mobile-first responsive render (iOS Safari + Android Chrome), post-submit visual confirmation, client-side inline validation |
| 5. Response Dashboard | US-18, US-19, US-20 | Real-time paginated response list (20/page, newest first), individual response detail, per-form response counter |
| 6. Data Export | US-21, US-22 | On-demand `.xlsx` with dynamic columns, `submitted_at` column, one row per response, browser download |

Cross-cutting in scope: rate limiting on auth (5/15 min per IP), bcrypt cost ≥ 12, security headers (HSTS, CSP, X-Frame-Options), XSS input sanitization, server-side required-field validation, WCAG 2.1 AA on form fields, strict per-user data isolation at the application layer.

### Out of scope (explicitly deferred)

- OAuth / Google login, brand customization (logo, colors), email notifications on new response — **v1.1**
- Conditional field logic, response limit per form, conversion analytics — **v1.2**
- Paid plans, custom domains, third-party webhooks — **v2.0**
- File-upload field type, payment fields, multi-page forms, team/multi-seat accounts, form templates, response editing/deletion by creator, CSV export, WebSocket real-time (polling is acceptable for MVP).

---

## 3. Approach

### Architecture: modular monolith in a Turborepo monorepo

Per the PRD decision, we build a modular monolith deployed as a monorepo. This minimizes operational overhead at MVP stage while keeping module boundaries clean enough to extract services later.

```
/
├── apps/
│   ├── web/          # Next.js 15 — dashboard (SPA/RSC) + public forms (SSR/ISR)
│   └── api/          # Hono — REST API + WebSocket/polling endpoint
├── packages/
│   ├── db/           # Drizzle schema + migrations + ownership-scoped query helpers
│   ├── ui/           # Shared shadcn/ui components
│   └── types/        # Shared TS interfaces (Form, Field, Response, ResponseData)
├── turbo.json
└── package.json
```

### Locked stack (decided in PRD §6)

- **Frontend:** Next.js 15 (App Router + RSC). Dashboard as SPA; public form SSR/ISR for SEO + LCP < 2 s on 3G.
- **UI:** shadcn/ui + Tailwind, `@dnd-kit/core` for reorder.
- **Backend:** Node 22 + Hono, fully typed.
- **ORM:** Drizzle (type-safe, readable SQL, `drizzle-kit` migrations).
- **DB:** MariaDB 10.11+ (JSON column for field `options`).
- **Auth:** Lucia Auth v3 (self-hosted sessions/tokens).
- **Cache/real-time:** Redis (Upstash) — rate limiting, response counters, pub/sub.
- **Export:** ExcelJS streaming (10K+ rows without memory exhaustion).
- **Testing:** Vitest (unit/integration) + Playwright (E2E).
- **CI/CD:** GitHub Actions. Hosting: Vercel (web) + Railway/Render (api).

### Data model (PRD §6.4 — authoritative)

Five tables: `users`, `forms`, `fields`, `responses`, `response_data`. Notable design decisions carried forward as invariants:
- `forms.user_id` FK with `ON DELETE CASCADE` — the ownership anchor for every isolation check.
- `fields.options` as JSON — choices for `radio`/`checkbox`.
- `response_data.field_label` stored as a **snapshot** at submission time — see Constraint C4.

### Delivery sequencing (suggested, refined in tasks phase)

Foundation (monorepo, db package, auth) → Form Builder → Publishing → Respondent → Dashboard → Export. Epics 5 and 6 depend on Epic 4 producing responses; Epic 3/4 depend on Epic 2's schema.

---

## 4. Epics Breakdown

1. **Authentication & Registration (US-01–04)** — Account lifecycle and session security. Foundation for every owner-scoped operation. Includes rate limiting and bcrypt ≥ 12. Establishes the `userId` that all isolation checks depend on.

2. **Form Builder (US-05–10)** — The core creation surface. Form CRUD + 6 field types + reorder + required flag + delete confirmation + preview. Defines the `forms`/`fields` schema and the `options` JSON shape.

3. **Publishing & Distribution (US-11–14)** — Slug generation (guaranteed unique), publish/unpublish lifecycle (`draft`/`published`/`closed`), copy-link UX, and the anonymous public-access boundary. The slug is the only public identifier; `user_id` and internal IDs never leak to respondents.

4. **Respondent Experience (US-15–17)** — Public, unauthenticated render path. Mobile-first, client-side validation, post-submit confirmation. Writes `responses` + `response_data` (with label snapshot). Server-side validation is mandatory regardless of client validation.

5. **Response Dashboard (US-18–20)** — Owner-scoped read surface. Paginated list (20/page, `submitted_at` DESC), per-response detail, counter. Real-time via polling (Redis-backed counter) for MVP; WebSocket deferred.

6. **Data Export (US-21–22)** — On-demand `.xlsx` via ExcelJS streaming. Dynamic columns from field structure, `submitted_at` first column, one row per response. Uses the `field_label` snapshot so historical exports stay faithful even after field edits.

---

## 5. Key Constraints (non-negotiable invariants)

These are binding for spec, design, tasks, and apply. Any implementation that violates them is incorrect by definition.

- **C1 — Application-layer data isolation (MariaDB has no Row-Level Security).** Every query that returns or mutates user-owned data MUST be scoped by ownership: `WHERE forms.user_id = :userId` (or an equivalent join condition through `forms`). This is a cross-cutting invariant enforced via Drizzle query builders. **Never** rely on the database engine to filter by ownership. Recommendation: centralize ownership-scoped queries in `packages/db` helpers so the `userId` predicate cannot be forgotten, and assert it in tests.

- **C2 — Strict data isolation is a product guarantee.** A creator must **never** see, list, count, export, or modify another creator's forms, fields, responses, or response data. This includes indirect leaks: response detail, counters, export files, and any error message must not expose cross-tenant data. Negative-path tests (creator B cannot access creator A's resources) are required.

- **C3 — Strict TDD mode is active (Vitest + Playwright).** Tests are written **before or alongside** implementation, not after. Business logic (isolation, validation, slug uniqueness, export shaping, label snapshot) must have tests written first. Coverage target ≥ 70% on business logic per PRD NFR. Public-form fill + export flows covered by Playwright E2E.

- **C4 — `field_label` snapshot in `response_data`.** At submission time, the field's current `label` MUST be persisted into `response_data.field_label`. Exports and response detail read the snapshot label, NOT the live `fields.label`. This guarantees export integrity when a creator later edits or deletes a field. Tests must prove that editing a field label after submission does not alter historical responses or their export.

- **C5 — Security & privacy baseline (PRD §5).** bcrypt cost ≥ 12; auth rate limiting 5/15 min per IP; HTTPS-only; HSTS, CSP, X-Frame-Options headers; XSS input sanitization; password-reset links single-use, 1 h TTL; access token 15 min, refresh token 7 days; server-side validation of required fields independent of client validation.

---

## 6. Risks

1. **Isolation leak (highest severity).** Because MariaDB cannot enforce RLS, a single forgotten `WHERE user_id = ?` is a cross-tenant data breach. *Mitigation:* centralize all owner-scoped access in `packages/db` query helpers, forbid ad-hoc queries on owned tables in the API layer, and require negative-path isolation tests (C2) before any owned-resource endpoint is considered done.

2. **Export integrity under schema evolution.** If exports read live field labels instead of the snapshot, edited/deleted fields corrupt historical exports. *Mitigation:* enforce C4 with a dedicated test that edits a label post-submission and asserts the export still shows the original label; export reads exclusively from `response_data`.

3. **Activation-funnel performance.** The < 5 min first-publish and < 2 s LCP on 3G targets are core to the business case. A heavy public-form bundle or slow slug render breaks the differentiator. *Mitigation:* SSR/ISR the public form, keep its JS minimal, measure LCP in Playwright/Lighthouse against the budget, treat the public path as performance-critical.

4. **Slug uniqueness under concurrency.** Two near-simultaneous publishes could collide on slug generation. *Mitigation:* enforce DB-level `UNIQUE` on `forms.slug` (already in schema), generate with collision-retry, and test the race.

5. **Real-time expectation vs. polling cost.** "Real time" (US-18) via naive polling can hammer the DB at scale. *Mitigation:* serve the response counter and freshness signal from a Redis-backed counter; reserve WebSocket for a later version; bound polling interval.

6. **XLSX generation at the 10K-row / 5 s NFR ceiling.** Non-streaming generation risks memory and latency failures. *Mitigation:* use ExcelJS streaming writer; load-test export with ~10K synthetic responses.

---

## 7. Open Questions (for review before spec)

These do not block the proposal but should be resolved during spec/design:

- Email delivery provider for confirmation + reset emails (not named in PRD). Affects US-01/US-03.
- Whether email confirmation is a hard gate for login (US-01 says confirmation email; US-02 does not state confirmation is required to log in).
- Closed-form message: default copy vs. fully creator-configurable (US-13 says "configurable").
- Polling interval / freshness SLA for "real time" dashboard (US-18).

---

## 8. Success Criteria (tied to PRD KPIs)

The MVP is successful when:

- **Activation:** a registered user can publish their first form in **< 5 min**, supporting the PRD activation-rate KPI (publish within 24 h) and the ≥ 15% visit→registration target.
- **Respondent completion:** a respondent completes and submits a form from mobile with visual confirmation in **< 2 min**, public form LCP **< 2 s on 3G**.
- **Adoption signal:** responses are reliably stored and counted per form (response-volume KPI), visible in the dashboard in near real time.
- **Export usage:** creators can export a form to `.xlsx` (export-usage-rate KPI) with `submitted_at` and snapshot labels, **< 5 s for up to 10K responses**.
- **Isolation guarantee:** automated tests prove no creator can access another creator's data across every owned-resource path (C1/C2).
- **Quality gate:** ≥ 70% test coverage on business logic; auth, isolation, validation, slug uniqueness, and export-snapshot behaviors covered by tests; CI pipeline (lint → test → build → deploy) green.

---

## Next Recommended Phases

`sdd-spec` and `sdd-design` can run in parallel (both read this proposal).
