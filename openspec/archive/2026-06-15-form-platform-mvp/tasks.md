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

## PR 1 — Monorepo Scaffold (13 tasks) — COMPLETE

- [x] 1.1–1.13 All tasks complete

---

## PR 2 — Authentication (14 tasks) — COMPLETE

- [x] 2.1–2.14 All tasks complete

---

## PR 3 — Form Builder API + DB (8 tasks) — COMPLETE

- [x] 3.1–3.8 All tasks complete

---

## PR 4 — Form Builder UI (11 tasks) — COMPLETE

- [x] 4.1–4.11 All tasks complete

---

## PR 5 — Public Form (7 tasks) — COMPLETE

- [x] 5.1–5.9 All tasks complete

---

## PR 6 — Response Dashboard (7 tasks) — COMPLETE

- [x] 6.1 Complete `packages/db/src/repositories/response-repo.ts` — `listByForm()` paginated DESC, `countByForm()` COUNT(*), `getById()` with data rows sorted by fieldPosition ASC
- [x] 6.2 Mount `apps/api/src/routes/responses.ts` — GET list + GET detail; auth middleware; ownership verification via withOwner; GET /forms includes responseCount
- [x] 6.3 Create `apps/web/hooks/useResponsePolling.ts` — polls every 10s; tab-visibility-aware; stops on unmount
- [x] 6.4 Implement `apps/web/app/(dashboard)/dashboard/forms/[id]/responses/page.tsx` — RSC + ResponseList client with pagination
- [x] 6.5 Implement `apps/web/app/(dashboard)/dashboard/forms/[id]/responses/[responseId]/page.tsx` — RSC + ResponseDetail client; fields by fieldPosition ASC
- [x] 6.6 Update `apps/web/components/dashboard/FormCard.tsx` — Responses link added; `apps/web/lib/api.ts` — response types + getResponses/getResponse wrappers
- [x] 6.7 **Tests (PR 6 — Vitest):** `apps/api/__tests__/responses.test.ts` (14 tests); `packages/db/__tests__/response-repo.list.test.ts` (10 tests); all passing

---

## PR 7 — XLSX Export (5 tasks) — COMPLETE

- [x] 7.1 Create `packages/db/src/repositories/export-repo.ts` — `getAllForExport(formId)` two-query pattern (headers DESC + data rows by responseId); snapshot labels from response_data; INV-2 enforced (no join to live fields); exported from @repo/db index
- [x] 7.2 Create `apps/api/src/services/export-service.ts` — ExcelJS `stream.xlsx.WorkbookWriter`; `submitted_at` column first; union of distinct `field_label` ordered by `field_position`; formula injection guard (prefix `=`, `+`, `-`, `@` with `'`); empty form → headers-only, HTTP 200; slugified filename
- [x] 7.3 Mount `apps/api/src/routes/export.ts` — `GET /forms/:formId/export`; auth middleware; ownership verification; streaming response; `Content-Disposition` header; mounted in `app.ts` under `/forms/:formId/export`
- [x] 7.4 Add "Export to Excel" button in `apps/web/app/(dashboard)/dashboard/forms/[id]/responses/page.tsx` via `ExportButton` client component; `getExportUrl(formId)` added to `apps/web/lib/api.ts`
- [x] 7.5 **Tests (PR 7):** `apps/api/__tests__/export.test.ts` (9 tests); `packages/db/__tests__/export-repo.test.ts` (5 tests); all 14 new tests passing; 184 total (was 170)
