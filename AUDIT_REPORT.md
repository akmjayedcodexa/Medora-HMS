# Medora HMS — Audit, Bug-Fix & Refinement Report

**Date:** 22 December 2026
**Scope:** Frontend, backend and database review; no technology changes; academic reports, slides and screenshots in `docs/` were intentionally left untouched.

---

## 1. Summary

| Area | Outcome |
| --- | --- |
| Dashboard / interface simplification | Dashboard reduced from ~1785 px to ~1070 px at 1440 px by moving detailed analytics to a dedicated **Analytics** page and grouping secondary records behind tabs and compact summaries. Existing premium design preserved. |
| Cabin occupancy bug | Fixed per-type `total` staying `0` in `getCabinSummary` (previously “4/0 available”, now e.g. “General 4/9 available · 4 occupied”). |
| Database initialization | `db:init` and `db:schema` are now non-destructive by default; destructive reset requires `--reset --force`, is blocked in production without `ALLOW_DB_RESET=true`, and demo seeding is blocked in production without `ALLOW_DEMO_SEED=true`. |
| Automated tests | **76 / 76 passing** (47 unit in 7 suites + 29 functional API tests), including 8 new regression tests. |
| Browser QA | 16 routes × 4 viewports (1440, 1280, 820, 390 px): 0 page errors, 0 console errors, 0 horizontal overflow. Full workflow suites + 14 new audit-regression checks pass. |
| Builds | Backend `typecheck` + `tsc` build pass; frontend `tsc --noEmit` + `vite build` pass (3.08 s). |
| Remaining limitations | Single-author Git history (course requires two contributors), no cloud deployment, Chrome-only browser QA, and a few low-priority hardening items listed in §8. |

---

## 2. Interface Simplification

### Dashboard (`frontend/src/pages/DashboardPage.tsx`)
- **Before:** operational band + 5 KPI cards + 4 charts + clinic schedule + 18-cell cabin grid + 3-column operations/admissions/activity wall + date-range controls (very long page with ~14 data blocks).
- **After:** focused live snapshot:
  1. Navy **“Today's operational position”** band (today's appointments, admitted patients, available cabins, upcoming operations).
  2. Four-item hairline **metric strip** (patients, doctors, occupied cabins, outstanding due).
  3. **Today's clinic schedule** (6 rows + overflow link) and a compact **cabin availability** card (occupancy bar + by-type availability rows + link to the full cabin board).
  4. One **Ward, theatre & activity** surface with tabs for Upcoming operations / Recent admissions / Recent activity.
  5. **Analytics** link in the header and sidebar.
- Removed duplicated low-value content and date-range controls from the dashboard (they only affected charts/collected revenue).

### New Analytics page (`frontend/src/pages/AnalyticsPage.tsx`, route `/analytics`)
- Own header, date-range controls (7/30/90 days + validated custom range), four period metrics and the four database-backed charts in one composite surface.
- All previous chart, date-range and metric functionality is preserved here.
- Added inline error banner when a range refresh fails while previous data is displayed; future end dates are rejected client-side as promised by the UI.
- Sidebar navigation, breadcrumbs and lazy-loaded route added.

### Other density improvements
- Compact cabin summary uses per-type totals from the fixed API.
- Tabbed secondary dashboard content shows all returned operations/admissions (6 max) with accurate counts.
- Details remain available on their dedicated pages (Cabins & beds, Appointments, Operations, Admissions, Analytics).

---

## 3. The Cabin Occupancy Bug

**File:** `backend/src/repositories/cabinRepository.ts` → `getCabinSummary()`

The loop incremented `available`, `occupied` and `maintenance` on each `byType` entry but never added to `entry.total`. The API therefore returned `{ available: 4, occupied: 4, maintenance: 1, total: 0 }`, producing labels such as “4/0 available”.

```ts
if (entry) {
  entry[row.status] += count;
  entry.total += count;   // was missing
}
```

**Regression coverage:** `FT-18` now asserts the complete `byType` array; `FT-18b` creates a second cabin, marks it maintenance and checks the per-type total/breakdown. Verified in the browser: cabin board shows “General 4/9 available · 4 occupied”, “VIP 4/5 available · 1 occupied”, “ICU 2/4 available · 1 occupied”.

---

## 4. Backend Functional, Security & Data-Integrity Fixes

| # | Issue found | Fix |
| --- | --- | --- |
| B1 | Production accepted placeholder JWT secrets copied from `.env.example` | `env.ts` rejects placeholder/example secrets in production. |
| B2 | `db:init --seed` could load demo admin credentials into a fresh production database | `resolveInitOptions` refuses demo seeding in production unless `ALLOW_DEMO_SEED=true`; unit-tested. |
| B3 | Concurrent refresh-token replay: two parallel `/auth/refresh` calls with the same cookie both succeeded | Refresh token is now claimed atomically inside a transaction (`INSERT IGNORE` + `affectedRows`). Concurrent replay test `FT-04b` asserts exactly one `200` and one `401 REFRESH_TOKEN_REVOKED`. |
| B4 | Last-active-admin protection was raceable under concurrent demotions/blocks | Active admin rows are locked `FOR UPDATE` before role/status changes in `updateUser`/`blockUser`. |
| B5 | Archive could race with new bookings/admissions/invoices | Archive/restore/update paths lock doctor/patient rows `FOR UPDATE`; scheduling and invoicing lock patient row before doctor row (consistent order); blocker checks run under the lock. |
| B6 | Unblocking an account overwrote original `approvedBy`/`approvedAt` | `updateUserStatus` only records approval metadata when an approver id is supplied; `FT-09` asserts metadata survives block → unblock. |
| B7 | No `trust proxy` support: behind a reverse proxy all clients shared one rate-limit bucket and audit IP | Added `TRUST_PROXY` env setting applied via `app.set('trust proxy', …)`; documented in `.env.example`. |
| B8 | `COOKIE_SECURE` defaulted to `false` even in production | Now defaults to `true` in production and rejects explicit `false` there. |
| B9 | Revoked-token expiry stored via JS `Date` could be misread across time zones, deleting revocations early | `expires_at` now written with `FROM_UNIXTIME(epoch seconds)` so storage/comparison use the database clock consistently. |
| B10 | Editing a cabin's number/type/rate after discharge but before invoicing retroactively changed the stay charge | `updateCabin` blocks billing-field changes while an uninvoiced discharged stay exists (`409 CABIN_HAS_UNBILLED_STAY`); non-billing edits still allowed; invoiced stays unaffected. Covered by `FT-18b`. |
| B11 | Password policy allowed multi-byte passwords over 72 UTF-8 bytes (bcrypt truncation risk) | Policy now enforces 8–72 **bytes**; unit test added. |
| B12 | Age plausibility check allowed up to ~130.3 years | Exact calendar cutoff of 130 years. |
| B13 | Marking an already-read or older notification returned `404` after updating | Ownership lookup by `(id, user_id)`, idempotent read; `FT-26` asserts repeated read returns `200`. |
| B14 | `PUT` appointment/operation schemas applied create-time duration defaults when omitted | Update schemas require `durationMinutes` (create schemas still default 30/60). |
| B15 | Patient detail invoice objects omitted fields promised by the frontend `Invoice` type | Invoice history query now returns `patientId`, `patientCode`, `patientName`, `admissionCode`, `createdAt`, `updatedAt`. |
| B16 | OpenAPI YAML had an unquoted description with `: ` and missing response fields | Quoted description; added `Cabin`, `Patient` and `Admission` fields returned by the API. OpenAPI spec still loads 45 paths / 68 operations. |
| B17 | User and audit-log search did not escape `%`/`_` wildcards | Uses shared `escapeLike` like other repositories. |
| B19 | Numeric env parsing accepted `15abc` and out-of-range values | Strict integer parsing with bounds (`PORT`, `DB_PORT`, JWT lifetimes, bcrypt rounds 4–15). |
| B21 | API rate limit of 1,000 req / 15 min / IP caused false 429s for shared-NAT/hospital use and QA bursts | Raised global safeguard to 5,000 req / 15 min / IP (login limiter remains 10 failed attempts / 15 min). |
| B22 | Production Swagger/API details | CSP choice retained as documented trade-off (Swagger UI needs inline scripts; API only returns JSON). |

Also fixed: `operationRepository.listOperations` “scheduled” summary now counts only scheduled operations on/after today, matching the Upcoming tab.

---

## 5. Frontend Functional & UX Fixes

| # | Issue found | Fix |
| --- | --- | --- |
| F1 | Deep-linked preset patient was wiped when reopening a drawer (cached query) | Drawer reset effects changed to `useLayoutEffect` so they run before `PatientAutocomplete`'s preset effect; verified with a cached-reopen browser test. |
| F2 | Appointment/operation/invoice/audit date filters allowed `from > to`, producing a 422 error page | Added `max`/`min` constraints and auto-clearing the conflicting bound. |
| F3 | Closing via history/URL removal did not close the invoice drawer; one-way URL sync | Billing effect now derives `detailId` from `?invoice=` in both directions; verified with browser back navigation. |
| F4 | Blocked accounts (403) stayed “signed in” with every query failing; stale role after admin demotion | API interceptor clears session on `ACCOUNT_BLOCKED/PENDING/REJECTED`; role changes trigger `/auth/me` user refresh. Browser test verifies blocked staff tab redirects to `/login`. |
| F5 | `?search=`/`?status=` params ignored when already on Cabins or Admissions | Param-sync effects added; global search → cabin works while on the cabins page; reset clears URL params. |
| F6 | Editing an appointment/operation with an unavailable/archived doctor failed silently on save | Forms now load archived doctors, label the current doctor as unavailable, show a warning alert prompting reassignment. |
| F7 | “This month” appointment counts included leading/trailing days from adjacent months | Counts restricted to the displayed month. |
| F8 | Operations “Next procedure” banner stayed visible after sorting by another column; Upcoming count mismatched list | Banner only renders for ascending date sort; backend summary aligned with the upcoming filter. |
| F9 | Patient autocomplete kept previous search term after selection | Search term resets on select/reset. |
| F10 | Double “Dr. Dr.” prefix in several views | All use shared `doctorName()` helper. |
| F11 | Admin editing own account left header/sidebar name stale | `updateUser` called in AuthContext when editing self; browser test verifies header update. |
| F12/F13 | Analytics accepted future end dates despite label; errors on range refresh were swallowed | Client validation added and inline error banner with Retry while showing last successful data. |
| F14 | Scheduling forms did not validate working hours/future slot client-side | Zod super-refinements mirror backend clinic (08:00–20:00) and theatre (07:00–22:00) rules and future-slot check. |
| F15 | Operation duration dropdown omitted valid 15-minute increments (e.g. 75 min) | Options generated for every 15-minute step from 30–480; client schema enforces increments. |
| F17 | Calendar cells were buttons containing appointment buttons (nested interactive controls) | Day cells are `gridcell`s with a separate keyboard-focusable date button and independent appointment buttons; keyboard Enter verified. |
| F18 | Admissions empty-state “Clear filters” left URL filters intact | Reuses `clearFilters` that also clears search params. |
| F19 | Dashboard watch tabs misreported counts vs rendered rows | Labels match returned data; six rows rendered for operations/admissions. |
| F20 | StrictMode / concurrent session restore consumed rotating refresh token twice and logged the user out on reload | `restoreSession()` is now single-flight; concurrent callers share one refresh request. |
| F21 | Mobile dashboard “Recent activity” tab could be clipped | Tabs use `variant="scrollable"` with scroll buttons; verified at 390 px. |
| F22 | Cabin board silently capped at 200 cabins; invoice admission picker at 50 | Cabin query limit raised to 500 (backend max 500); picker raised to 100 (backend max). Pagination for >500 cabins remains a known limitation. |

---

## 6. Database Initialization Safety

Commands (root or `backend/`):

- `npm run db:init` → safe init: creates the database if missing, applies `schema.sql`, loads demo data **only when no tables exist**. On an existing database it prints the table count and changes nothing.
- `npm run db:schema` → safe init with empty schema only (fresh database).
- `npm run db:reset -- --force` → destructive reset (drop, recreate, schema, demo data). Without `--force` it refuses and exits with instructions. In `NODE_ENV=production` it refuses unless `ALLOW_DB_RESET=true`.

Verified:
1. Existing dev DB: `db:init` reported “already contains 14 tables — nothing was changed”; row counts unchanged.
2. Fresh temporary DB: `db:init` created schema + seed; re-running left an inserted row intact; `db:reset` without `--force` refused; with `--force` reset and removed the row.
3. Unit tests cover safe defaults, missing `--force`, production reset guard and production seed guard.

Note: manual `mysql < database/schema.sql` still includes `DROP TABLE IF EXISTS` statements and is documented as destructive; use `db:init`/`db:reset` for safety.

---

## 7. Actual Test Results

### 7.1 Automated backend tests (`cd backend && npm test`)

| Suite type | Suites | Tests | Passed | Failed |
| --- | ---: | ---: | ---: | ---: |
| Unit | 7 | 47 | 47 | 0 |
| Functional API | 1 | 29 | 29 | 0 |
| **Total** | **8** | **76** | **76** | **0** |

Time: ~5.4 s. New/updated regression coverage: cabin by-type totals (`FT-18`, `FT-18b`), concurrent refresh replay (`FT-04b`), approval metadata on unblock (`FT-09`), notification idempotent read (`FT-26`), cabin tariff protection (`FT-18b`), db-init guards (5 unit tests), bcrypt 72-byte limit (unit test).

### 7.2 Builds

- `cd backend && npm run typecheck` → exit 0; `npm run build` → exit 0.
- `cd frontend && npm run typecheck` → exit 0; `npm run build` → exit 0 (`vite build` 3.08 s, code-split chunks including `AnalyticsPage`).
- OpenAPI: `GET /api/docs.json` → 45 paths / 68 operations.

### 7.3 Browser QA (system Chrome via Playwright)

- **Matrix:** 16 routes (`/`, `/analytics`, `/appointments`, `/doctors`, `/doctors/1`, `/patients`, `/patients/1`, `/cabins`, `/admissions`, `/operations`, `/billing`, `/departments`, `/admin/users`, `/admin/audit-log`, `/profile`, `/billing/1/print`) × 4 viewports (1440×1000, 1280×900, 820×1000, 390×844): **0 page errors, 0 console errors, 0 5xx, 0 horizontal overflow**.
- **Core workflows (13):** login/session restore/global search; book appointment; list view → complete; create → pay → print invoice; register patient; admit → discharge; invoice from admission; admin pages; sidebar collapse/expand (72/244 px); notifications mark-all-read; approve registration; department create/delete; edit unpaid invoice (preview ¥320.50). **All pass.**
- **Audit regression checks (14):** dashboard watch tabs; analytics navigation + custom-range future-date rejection + valid range; mobile tab access; preset patient across cached reopen; global search → cabin while mounted; billing URL/drawer sync on back; date-filter guard; admissions URL reset; calendar keyboard day selection; clinic-hours client validation; operations duration 75 min + next-procedure banner hiding on cost sort; admin self-edit header sync; blocked-account auto sign-out. **All pass; 0 errors, 0 5xx.**
- Development database reset to pristine seed after testing.

---

## 8. Course PDF — Mandatory Technical Requirements Check

| Requirement (course PDF) | Status | Evidence |
| --- | --- | --- |
| Full-stack separation, no server-side templates | Met | React SPA (`frontend/`) + Express REST API (`backend/`) |
| Frontend: React 18, UI library, Axios/Fetch | Met | React 18.3, MUI 6, Axios |
| Backend: Express.js, JWT auth, REST JSON | Met | Express 4, JWT access + refresh, JSON envelopes |
| Database: MySQL/PostgreSQL/SQLite, 3NF, ≥5 related tables with FKs | Met | MySQL 8, 14 InnoDB tables with FKs/constraints (see `database/schema.sql`) |
| Git ≥ 20 commits | Met | More than 20 commits incl. this pass (`git log --oneline`) |
| Git: both members contribute | **Not met / limitation** | All commits authored by one identity; cannot be fabricated |
| API testing: Swagger UI | Met | `/api/docs` (45 paths, 68 operations) |
| User auth: register, login, logout (JWT + bcrypt) | Met | Auth endpoints + tests FT-01…FT-05 |
| Role-based access: ≥2 roles | Met | `staff`, `admin`, server-side `requireRole` |
| ≥3 core modules with full CRUD | Met | Doctors, patients, cabins, departments, appointments, operations, admissions, invoices |
| ≥12 documented REST endpoints | Met | 68 operations across 45 paths |
| Complete frontend UI (navigation, forms, errors) | Met | 16 routes, drawers/dialogs, loading/empty/error states |
| Search/filter in at least one module | Met | Global search + filters across all lists |
| Security: JWT on protected routes, no plaintext passwords | Met | Auth middleware on all `/api` modules, bcrypt(12); hardened in this pass |
| Code quality | Met | TypeScript strict builds, layered structure, tests |
| Correct HTTP status codes | Met | 400/401/403/404/409/413/422/429/500 mapping + tests |
| Loading states & graceful errors | Met | Skeletons, empty states, retryable error states |
| Responsive at 1280 px minimum | Met | Matrix verified 1440/1280/820/390 |
| Testing: ≥15 test cases + ≥5 unit tests | Met | 29 functional + 47 unit |
| Bonus: charts / mobile-responsive UI | Met | Recharts analytics; responsive 390–1440 |
| Bonus: cloud deployment | Not done | Local environment only |
| Deliverables D-1…D-5 | Present in repo (untouched) | `docs/` and `README.md` |

---

## 9. Remaining Limitations / Notes

1. **Git authorship:** history remains single-author; genuine second-member contributions are still required by the course and cannot be manufactured.
2. **Browser coverage:** QA run in Chromium only; Firefox/Safari not automated.
3. **Deployment:** no public cloud deployment; production config guards (JWT placeholders, cookie secure, demo seed/reset) were added and documented.
4. **Low-priority items not changed:**
   - Zod `z.coerce.number()` still coerces `null`/`""` to `0` in a few body schemas (API rejects invalid references downstream; UI validates).
   - Global CSP remains disabled for Swagger UI compatibility; API serves JSON only.
   - Cabin board renders up to 500 cabins in one grid (no pagination UI); acceptable for a single hospital demo.
   - Calendar month loads up to 200 appointments.
   - Password update schemas for patients keep `bloodGroup` default `unknown` for backward compatibility.
5. **Academic artifacts:** `docs/*.md`, `.docx`, `.pptx`, wireframes and screenshots were intentionally **not modified** in this pass per instruction; documentation refresh and submission ZIP are pending.
6. `database/schema.sql` contains `DROP TABLE IF EXISTS` statements for deterministic manual re-application; use the safe `npm run db:init` / explicit `db:reset -- --force` scripts instead of manual execution against populated databases.

---

## 10. Primary Files Changed

**Backend:** `src/scripts/dbInit.ts`, `src/config/env.ts`, `src/app.ts`, `src/middleware/rateLimiters.ts`, `src/utils/password.ts`, `src/repositories/{cabin,user,token,notification,patient,operation,activityLog}Repository.ts`, `src/services/{auth,user,patient,doctor,appointment,operation,invoice,cabin,notification}Service.ts`, `src/validators/{appointment,operation,cabin}Validators.ts`, `openapi.yaml`, `.env.example`, `tests/**`.
**Frontend:** `src/pages/{DashboardPage,AnalyticsPage,AppointmentsPage,OperationsPage,BillingPage,CabinsPage,AdmissionsPage}.tsx`, `src/pages/admin/{UsersPage,AuditLogsPage}.tsx`, `src/pages/patients/PatientProfilePage.tsx`, `src/features/{appointments/AppointmentFormDrawer,operations/OperationFormDrawer,admissions/AdmitPatientDrawer,billing/InvoiceFormDrawer}.tsx`, `src/components/forms/PatientAutocomplete.tsx`, `src/components/layout/{Sidebar,Header}.tsx`, `src/contexts/AuthContext.tsx`, `src/services/api.ts`, `src/App.tsx`.
**Docs/tooling:** `README.md`, root/backend `package.json`, this report.
