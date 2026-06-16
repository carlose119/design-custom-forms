# PRD — Dynamic Form Generator Platform

**Version:** 1.0 | **Date:** 2026-06-15 | **Status:** Draft

---

## 1. Executive Summary

### 1.1 Product Vision

A SaaS platform that allows anyone — without technical knowledge — to design custom forms, distribute them via a public URL, and manage responses from a private dashboard. The key differentiator is zero friction: registration in under 60 seconds, first form published in under 5 minutes.

### 1.2 Business Objectives

| # | Objective | Horizon |
|---|-----------|---------|
| 1 | Reach 1,000 active creators (at least 1 form published in the last 30 days) | 6 months post-launch |
| 2 | Visit → registration conversion rate ≥ 15% | At launch |
| 3 | Average time to first published form < 5 min | At launch |
| 4 | Monthly creator churn < 8% | 3 months post-launch |

### 1.3 Success Metrics (KPIs)

- **Activation rate:** % of registered users who publish at least one form within 24 hours
- **Response volume:** total responses received per form (indicates real adoption)
- **Export usage rate:** % of creators who export data at least once per month
- **DAU/MAU ratio:** engagement proxy for the dashboard

---

## 2. User Personas

### Persona A — The Creator

> *"I need to collect data from my clients without depending on IT or paying for enterprise tools."*

| Attribute | Detail |
|-----------|--------|
| **Fictional name** | Martina, 34 years old |
| **Role** | Marketing Coordinator / Entrepreneur / Independent Consultant |
| **Technical level** | Medium-low. Uses Google Sheets, Notion, but cannot code |
| **Primary motivation** | Create contact forms, satisfaction surveys or event registrations without friction |
| **Current frustrations** | Google Forms has no brand customization; Typeform is expensive |
| **Personal success metric** | See responses arriving in real time without manually exporting each time |

### Persona B — The Respondent

> *"I just want to fill this out quickly from my phone."*

| Attribute | Detail |
|-----------|--------|
| **Fictional name** | Lucas, 28 years old |
| **Role** | Client, event participant, job candidate |
| **Technical level** | Basic. Only uses mobile apps and browsers |
| **Primary motivation** | Complete the form without registering or installing anything |
| **Current frustrations** | Slow, non-responsive forms or forms that ask for unnecessary data |
| **Personal success metric** | Submit the form with visual confirmation in < 2 minutes |

---

## 3. User Stories

### Epic 1 — Authentication & Registration

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-01 | As a **Creator**, I want to register with email and password to access my private dashboard | Registration with email validation. Confirmation email. Password min 8 chars + 1 number |
| US-02 | As a **Creator**, I want to log in with my credentials to access my forms | JWT with refresh token. Persistent session 7 days. Redirect to dashboard post-login |
| US-03 | As a **Creator**, I want to recover my password via email so I don't lose access to my account | Reset email with link valid for 1 hour. Single-use link |
| US-04 | As a **Creator**, I want to log out securely to protect my account on shared devices | Invalidate token on server. Clear local state |

### Epic 2 — Form Builder

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-05 | As a **Creator**, I want to create a new form with a title and description to identify it among my other forms | Name required. Description optional. Immediate persistence |
| US-06 | As a **Creator**, I want to add fields of type text, email, number, single select, multi-select and textarea to capture different data types | Field type palette. Real-time preview. At least 6 field types |
| US-07 | As a **Creator**, I want to reorder fields via drag & drop to control the form flow | Visual reordering. Order persistence on save |
| US-08 | As a **Creator**, I want to mark fields as required or optional to control what information is mandatory | Visual indicator (asterisk). Validation on respondent submit |
| US-09 | As a **Creator**, I want to delete fields with confirmation to avoid accidental deletions | Confirmation modal. In-session reversible soft-delete |
| US-10 | As a **Creator**, I want to preview the form before publishing to verify how the respondent will see it | Preview faithful to the public form. Accessible from the editor |

### Epic 3 — Publishing & Distribution

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-11 | As a **Creator**, I want to publish my form to get a unique public URL I can share | URL generated as `domain.com/f/{slug}`. Guaranteed unique slug |
| US-12 | As a **Creator**, I want to copy the public link with one click to share it easily | "Copy link" button with visual feedback (confirmation toast) |
| US-13 | As a **Creator**, I want to unpublish a form to stop collecting new responses | Active/inactive toggle. Inactive form shows configurable message to respondent |
| US-14 | As a **Respondent**, I want to access the form from the public URL without registering to fill it out without friction | Anonymous access. No account required |

### Epic 4 — Respondent Experience

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-15 | As a **Respondent**, I want to fill out the form from my phone with a responsive interface so I have no display issues | Mobile-first layout. Functional on iOS Safari and Android Chrome |
| US-16 | As a **Respondent**, I want to receive a visual confirmation when submitting the form to know my response was recorded | Success message post-submit. No redirect to external page |
| US-17 | As a **Respondent**, I want the form to validate my data before submitting to correct errors in the moment | Client-side validation with inline error messages per field |

### Epic 5 — Response Dashboard

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-18 | As a **Creator**, I want to see all responses for a form in real time from my dashboard to monitor leads | Paginated list of responses sorted by date. Update without reload (polling or WebSocket) |
| US-19 | As a **Creator**, I want to see the detail of an individual response to review each submitted field | Expanded view per response with all fields and values |
| US-20 | As a **Creator**, I want to see a total response count per form to measure the reach of my campaign | Counter visible on the form card in the dashboard |

### Epic 6 — Data Export

| ID | Story | Acceptance Criteria |
|----|-------|---------------------|
| US-21 | As a **Creator**, I want to export all responses from a form to an `.xlsx` file to process them in Excel | File with one row per response and one column per field. File name: `{form-title}-responses.xlsx` |
| US-22 | As a **Creator**, I want the exported file to include the date and time of each response for traceability | `submitted_at` column in ISO 8601 or readable format |

---

## 4. Functional Requirements

### RF-01 — Authentication
- Registration with email/password and email confirmation
- Login with JWT (access token 15 min + refresh token 7 days)
- Password recovery via email
- Rate limiting on auth endpoints (max 5 attempts / 15 min per IP)

### RF-02 — Form Management
- Full CRUD for forms (create, read, update, delete)
- At least 6 field types: `text`, `email`, `number`, `textarea`, `radio`, `checkbox`
- Field reordering with persistence
- Form status: `draft` | `published` | `closed`
- Unique slug generation per form

### RF-03 — Public Form
- Form rendering by slug, without authentication
- Client-side and server-side validation of required fields
- Visual confirmation post-submit
- Configurable message for closed forms (`status: closed`)

### RF-04 — Responses
- Response storage associated with the form and a snapshot of fields at the time of submit
- Paginated response list (20 per page, ordered by `submitted_at` DESC)
- Individual response view
- Response counter per form

### RF-05 — Export
- On-demand `.xlsx` file generation per form
- Dynamic columns based on the form's field structure
- `submitted_at` as the first column
- Direct browser download

---

## 5. Non-Functional Requirements

| Category | Requirement |
|----------|-------------|
| **Performance** | Public form load time < 2 s (LCP) on 3G connection |
| **Scalability** | Stateless architecture that allows horizontal scaling without code changes |
| **Availability** | Target SLA of 99.5% monthly uptime |
| **Security** | Passwords with bcrypt (cost factor ≥ 12). HTTPS mandatory. Security headers (HSTS, CSP, X-Frame-Options). Input sanitization against XSS |
| **Privacy** | Strict data isolation per user enforced at application layer (`WHERE user_id = ?` on every query). A creator cannot see another creator's data |
| **Responsiveness** | Public form and dashboard functional on mobile (≥ 375px) and desktop |
| **Accessibility** | Public form with semantic labels, ARIA roles on interactive components. WCAG 2.1 AA on form fields |
| **Export** | `.xlsx` generation in < 5 s for forms with up to 10,000 responses |
| **Maintainability** | Test coverage ≥ 70% on business logic. Automated CI/CD |

---

## 6. Technology Stack Recommendation

### 6.1 Architecture Decision

A **modular monolith** architecture is recommended for the MVP, deployed as a monorepo. Rationale: minimizes microservices operational overhead at an early stage, accelerates time-to-market, and the module separation allows migrating to microservices when volume justifies it.

```
┌─────────────────────────────────────────────────────┐
│                    CDN / Edge                       │
│              (Cloudflare / Vercel Edge)             │
└──────────────────────┬──────────────────────────────┘
                       │
         ┌─────────────┴──────────────┐
         │                            │
┌────────▼─────────┐       ┌──────────▼──────────┐
│   Frontend SPA   │       │   Static Form Page  │
│  (Next.js / RSC) │       │  (Next.js SSR/ISR)  │
└────────┬─────────┘       └──────────┬──────────┘
         │                            │
         └─────────────┬──────────────┘
                       │ HTTPS / REST + WebSocket
               ┌───────▼────────┐
               │   API Backend  │
               │  (Node / Hono) │
               └───────┬────────┘
                       │
          ┌────────────┼────────────┐
          │            │            │
   ┌──────▼──┐  ┌──────▼──┐  ┌────▼──────┐
   │ MariaDB │  │  Redis  │  │ File/S3   │
   │  10.11+ │  │ (cache) │  │(xlsx gen) │
   └──────────┘  └─────────┘  └───────────┘
```

### 6.2 Recommended Stack

| Layer | Technology | Justification |
|-------|-----------|---------------|
| **Frontend** | Next.js 15 (App Router + RSC) | SSR for the public form (SEO, performance), SPA for the dashboard. One framework, two rendering modes |
| **UI Components** | shadcn/ui + Tailwind CSS | Accessible components, no lock-in, highly customizable. Drag & drop with `@dnd-kit/core` |
| **Backend** | Node.js 22 + Hono | Ultra-lightweight, natively typed with TypeScript, edge-compatible. Much less overhead than Express or NestJS for an MVP |
| **ORM** | Drizzle ORM | Type-safe, no magic, generates readable SQL. Migrations with `drizzle-kit`. Native MariaDB/MySQL support |
| **Database** | MariaDB 10.11+ | ACID, JSON column type for flexible option storage. Widely supported, runs natively in Laragon for local development |
| **Authentication** | Lucia Auth v3 | Lightweight, self-hosted, no vendor lock-in. Full control over sessions and tokens |
| **Cache / Real-time** | Redis (Upstash) | Auth rate limiting, response counters, pub/sub for real-time updates. Upstash = serverless, no infrastructure to manage |
| **XLSX Export** | ExcelJS (Node.js) | Streaming `.xlsx` generation. Supports 10K+ rows without memory exhaustion |
| **Frontend Hosting** | Vercel | Automatic deploy, Edge Network, preview deployments per PR |
| **Backend Hosting** | Railway or Render | Docker containers with auto-deploy from GitHub. More control than Vercel Functions for a stateful backend with Redis/DB connections |
| **Monorepo** | Turborepo | Build caching, parallel tasks between `apps/web` and `apps/api` |
| **Testing** | Vitest + Playwright | Vitest for unit/integration (fast, ESM-compatible). Playwright for E2E of the public form and export flow |
| **CI/CD** | GitHub Actions | Lint → test → build → deploy pipelines already part of the ecosystem |

### 6.3 Monorepo Structure

```
/
├── apps/
│   ├── web/          # Next.js — dashboard + public forms
│   └── api/          # Hono — REST API
├── packages/
│   ├── db/           # Drizzle schema + migrations
│   ├── ui/           # Shared shadcn/ui components
│   └── types/        # Shared TypeScript interfaces (Form, Field, Response)
├── turbo.json
└── package.json
```

### 6.4 Data Model

```sql
CREATE TABLE users (
  id         CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  email      VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE forms (
  id          CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  user_id     CHAR(36)     NOT NULL,
  title       VARCHAR(255) NOT NULL,
  description TEXT,
  slug        VARCHAR(100) NOT NULL UNIQUE,
  status      ENUM('draft', 'published', 'closed') NOT NULL DEFAULT 'draft',
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE fields (
  id         CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  form_id    CHAR(36)     NOT NULL,
  type       ENUM('text', 'email', 'number', 'textarea', 'radio', 'checkbox') NOT NULL,
  label      VARCHAR(255) NOT NULL,
  required   BOOLEAN      NOT NULL DEFAULT FALSE,
  options    JSON,                        -- stores choices for radio/checkbox
  position   INT          NOT NULL DEFAULT 0,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
);

CREATE TABLE responses (
  id           CHAR(36)  NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  form_id      CHAR(36)  NOT NULL,
  submitted_at DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (form_id) REFERENCES forms(id) ON DELETE CASCADE
);

CREATE TABLE response_data (
  id          CHAR(36)     NOT NULL DEFAULT (UUID()) PRIMARY KEY,
  response_id CHAR(36)     NOT NULL,
  field_id    CHAR(36)     NOT NULL,
  field_label VARCHAR(255) NOT NULL,  -- snapshot: label at time of submission
  value       TEXT,
  FOREIGN KEY (response_id) REFERENCES responses(id) ON DELETE CASCADE
);
```

> **Design note:** `field_label` is stored as a snapshot in `response_data`. This means if a creator later edits a field label, historical responses retain the label that was active at submission time — critical for export integrity.

> **Data isolation note:** MariaDB does not support Row-Level Security at the engine level. All queries that return user-owned data MUST include `WHERE forms.user_id = :userId` (or equivalent join condition). This constraint is enforced at the application layer via Drizzle ORM query builders — never rely on the database engine to filter by ownership.

### 6.5 Considered Trade-offs

| Discarded alternative | Why it was discarded |
|-----------------------|---------------------|
| PostgreSQL | Valid choice with JSONB and native RLS, but MariaDB is already available in Laragon and sufficient for this MVP's scale |
| Supabase (BaaS) | Strong lock-in. Free plan limits complicate scaling. Better to control the backend from day one |
| Firebase Firestore | NoSQL complicates relational queries (responses per form + structured export) |
| NestJS instead of Hono | Too much boilerplate for an MVP. Hono allows the same modular structure with 10x less configuration |
| Microservices from day one | Unnecessary operational overhead. Modular monolith first, scale when the business justifies it |

---

## 7. Launch Phases

| Phase | Scope | Estimated Duration |
|-------|-------|--------------------|
| **MVP (v1.0)** | US-01 through US-22 complete. Full stack deployed | 6-8 weeks |
| **v1.1** | OAuth (Google). Brand customization (logo, colors). Email notifications on new response | +3 weeks |
| **v1.2** | Conditional field logic. Response limit per form. Basic conversion analytics | +4 weeks |
| **v2.0** | Paid plan. Custom domains. Webhooks for third-party integrations | +6 weeks |

---

*Document prepared for technical and product review. Version subject to changes after stakeholder discovery.*
