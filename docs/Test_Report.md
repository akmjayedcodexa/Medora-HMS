# Test Report — Medora HMS

**Version:** 1.1  
**Test date:** 21 December 2026 (initial verification) · 22 December 2026 (UI/UX refinement verification)  
**Tested by:** Automated Jest/Supertest suites executed in the build environment; browser QA executed with Chrome driven by Playwright  
**Related documents:** [`SRS.md`](SRS.md) · [`System_Design.md`](System_Design.md) · [`README.md`](../README.md)

---

## 1. Test Plan

### 1.1 Scope

Testing verifies the mandatory requirements and key quality attributes of Medora HMS:

- authentication, registration, approval, blocking, token refresh/rotation, logout and password change;
- server-side role-based access control;
- complete CRUD and safety rules for departments, doctors, patients and cabins;
- appointment booking/rescheduling/status lifecycle and conflict prevention against other appointments and operations;
- admission/discharge transactions and concurrent cabin double-allocation prevention;
- operation scheduling, cross-module conflicts, completion/cancellation;
- invoice creation with automatic cabin/operation charges, duplicate-billing prevention, exact fixed-precision totals, editing unpaid invoices, payment recording/protection, payment history and printing;
- dashboard live aggregation on empty and populated data;
- audit logs, notifications, global search and consistent error handling;
- production builds, database initialization, responsive UI at 1440, 1280, 820 and 390 px, and end-to-end browser workflows.

Out of scope: real payment gateway processing, penetration testing, sustained load/stress testing, multi-browser visual regression, email/SMS delivery, and cloud deployment verification.

### 1.2 Environment

| Item | Value |
| --- | --- |
| OS | macOS (Apple Silicon, `darwin` arm64), local environment |
| Node.js / npm | Node 22.23.5 / npm 10.9.9 |
| MySQL | MySQL 8.4.9 server, InnoDB, `utf8mb4_unicode_ci` |
| Backend | Express 4.22.3, TypeScript 5.9.3, Jest 29.7.0, ts-jest 29.4.15, Supertest 7.3.2 |
| Frontend | React 18.3.1, Vite 6.4.6, TypeScript 5.6.3, Material UI 6.5.0, TanStack Query 5.108.9 |
| Browser QA | System Google Chrome (headless) driven by Playwright (`playwright-core`) |
| Test database | `medora_hms_test` — dropped/recreated by tests, never the development database |

### 1.3 Test Strategy

| Level | Tooling | Description |
| --- | --- | --- |
| Unit tests | Jest + ts-jest | Pure functions, validators, security helpers, money math, scheduling helpers, JWT, code generators, dashboard range logic. No database. |
| Functional API tests | Jest + Supertest + test MySQL | 27 end-to-end API scenarios. Schema reset once; all 14 tables truncated before every test and three baseline accounts inserted (admin, staff, pending). Rate limiters are bypassed when `NODE_ENV=test`. |
| Build verification | `tsc`, Vite | Backend typecheck/build; frontend typecheck/production build. |
| Browser QA matrix | Playwright | 15 routes × 4 viewport widths, capturing page errors, console errors, failed 5xx responses and horizontal overflow. |
| Browser workflow tests | Playwright | Real user interactions on seeded data covering main workflows and CRUD actions. |
| Manual inspection | Screenshots | Visual review of spacing, hierarchy, truncation, alignment and consistency at 1440/1280/820/390 px; a complete UI/UX refinement pass was performed after initial implementation and re-verified on 22 December 2026. |

### 1.4 Entry / Exit Criteria

- **Entry:** schema applies cleanly; dependencies installed from lockfiles; backend and frontend compile.
- **Exit:** all automated tests pass; no unresolved Critical/High defects; production builds succeed; browser QA shows no console/page errors or layout overflow across tested widths; results recorded accurately below.

---

## 2. Automated Test Results

### 2.1 Summary

Command executed: `cd backend && npm test` (`jest --runInBand`)

| Project | Suites | Tests | Passed | Failed | Time |
| --- | ---: | ---: | ---: | ---: | ---: |
| Unit | 6 | 41 | 41 | 0 | — |
| Functional | 1 | 27 | 27 | 0 | — |
| **Total** | **7** | **68** | **68** | **0** | **4.802 s** |

Requirement check: at least 5 unit tests (41 delivered) and at least 15 functional cases (27 delivered) — **exceeded**. All observed results below are actual outcomes from the final test run on 22 December 2026 (re-run after the UI refinement pass; backend source was not modified).

### 2.2 Unit Test Suites

| Suite | Tests | Focus | Result |
| --- | ---: | --- | --- |
| `tests/unit/password.test.ts` | 7 | bcrypt hashing/verification, unique salts, strong-password policy, shared policy message, email/phone validators, money schema normalisation and rejection of negatives/over-precision | 7/7 Pass |
| `tests/unit/money.test.ts` | 7 | integer-cent conversion, exact line totals (`3 × 0.10 = 0.30`, `7 × 19.99 = 139.93`, `5 × 2200 = 11000.00`), sum without drift, normalisation, rejection of negatives/fractions/zero quantities, DECIMAL(12,2) capacity | 7/7 Pass |
| `tests/unit/schedule.test.ts` | 8 | time parsing/formatting, duration addition with midnight guard, half-open overlap (adjacent slots do not overlap), strict date validation, future-slot comparison, day arithmetic without timezone drift, inclusive cabin-day rule, stay-date range | 8/8 Pass |
| `tests/unit/authTokens.test.ts` | 5 | access-token signing/verification claims, refresh/access type separation, tampered token rejection with 401 `TOKEN_INVALID`, unique business codes within length limits, strong generated temporary passwords | 5/5 Pass |
| `tests/unit/scheduling.test.ts` | 6 | time normalisation, end-time computation + overflow 422, clinic/theatre working hours, dashboard default 30-day range, 7d/90d/custom ranges, inverted/over-366-day rejection | 6/6 Pass |
| `tests/unit/validators.test.ts` | 8 | registration valid/mismatch/role-escalation rejection, password-change constraint, patient emergency contact pairing/DOB, appointment duration/reason, invoice negative/zero/invalid items, doctor license normalisation, admission/doctor `null` optional fields, operation duration/cost | 8/8 Pass |
| **Total** | **41** | | **41/41 Pass** |

### 2.3 Functional Test Cases (27)

Each case runs against a freshly truncated database and the real Express app. “Observed” summarizes the actual assertions that passed.

| ID | Scenario | Expected result | Observed result | Status |
| --- | --- | --- | --- | --- |
| FT-01 | Register new staff account | `201`; status `pending`, role `staff`; password stored as bcrypt hash; pending login `403 ACCOUNT_PENDING`; admin receives `account_request` notification | All assertions matched; hash prefix `$2a$`/`$2b$`; unread notification contained the email | **Pass** |
| FT-02 | Invalid registration & duplicate email | Weak password → `422` with field `password`; extra `role` field → `422`; duplicate email → `409 EMAIL_IN_USE` | `422` details contained `password`; privilege field rejected; second registration `409` | **Pass** |
| FT-03 | Login success, invalid credentials, cookie flags | `200` with access token, user, no password hash; cookie `HttpOnly; SameSite=Strict; Path=/api/auth`; wrong password/unknown email → `401 INVALID_CREDENTIALS` with generic message | Status codes, cookie attributes and response bodies as expected | **Pass** |
| FT-04 | Refresh rotation, replay, CSRF header | Missing `X-Requested-With` → `403 CSRF_REJECTED`; refresh → `200` new token/cookie; old cookie replay → `401 REFRESH_TOKEN_REVOKED`; rotated cookie works | New cookie differed; replay rejected; subsequent refresh succeeded | **Pass** |
| FT-05 | JWT protection and logout revocation | No token → `401 AUTH_REQUIRED`; logout without header → `403`; with token+cookie+header → `204`; old access token → `401 TOKEN_REVOKED`; old refresh cookie → `401` | All status codes and error codes observed | **Pass** |
| FT-06 | Pending/rejected restrictions | Pending login → `403 ACCOUNT_PENDING`; admin rejects → `200 rejected`; login → `403 ACCOUNT_REJECTED` | Observed exact codes/messages | **Pass** |
| FT-07 | Admin approves pending registration | Staff approval attempt → `403 INSUFFICIENT_ROLE`; admin approve → `200 active`; user login `200` role `staff`; in-app “Account approved” notification; second approval → `409 USER_NOT_PENDING` | All results observed | **Pass** |
| FT-08 | Server-side RBAC for admin endpoints | Staff `GET /api/users`, `/api/users/1`, `/api/activity-logs` → `403 INSUFFICIENT_ROLE`; admin users list has no password hashes and counts `{pending:1, active:2}`; admin audit includes `auth.login` | All assertions matched | **Pass** |
| FT-09 | Block/unblock with token invalidation and self-protection | Create active staff → login works; block → old JWT `403 ACCOUNT_BLOCKED`, refresh `403`, login `403`; unblock → old token still `401`, login `200`; admin self-block `409 CANNOT_BLOCK_SELF`; self-demotion `409 CANNOT_CHANGE_OWN_ROLE` | All results observed | **Pass** |
| FT-10 | Profile update & password-change invalidation | Update name/email `200`; wrong current password `400 INVALID_CURRENT_PASSWORD`; correct change `200`; old token `401`; old password login `401`; new email + new password login `200` | All assertions matched | **Pass** |
| FT-11 | Department CRUD and in-use protection | Create `201`; duplicate code `409 DEPARTMENT_CODE_IN_USE`; update `200`; search finds updated name; delete unused `204`; delete after doctor created `409 DEPARTMENT_IN_USE` | Observed exact codes/statuses | **Pass** |
| FT-12 | Doctor creation, duplicate license, filters, update, availability | Create `201` with `DOC-` code; duplicate license `409 LICENSE_IN_USE`; search, department, availability filters and pagination return expected totals; PUT updates name; PATCH availability `on_leave`; detail stats zero | All assertions matched; summary `{total:2, available:1, onLeave:1, archived:0}` | **Pass** |
| FT-13 | Doctor archive, history preservation, restore | Archive with upcoming appointment `409 DOCTOR_HAS_ACTIVE_ASSIGNMENTS`; cancel appointment; archive `204`; default list excludes, `includeArchived=true` includes archived/unavailable; profile still accessible with appointment count 1; restore `200` available | All results observed | **Pass** |
| FT-14 | Patient registration, unique IDs, search, update, validation | Create two patients `201` with unique `PT-YYYYMMDD-XXXXXXXX`; search total 2; search by code total 1; pagination sorted; update phone/blood/emergency contact; embedded history arrays empty; future DOB `422` | All assertions matched | **Pass** |
| FT-15 | Patient archive/restore safeguards | Active admission blocks archive `409 PATIENT_HAS_ACTIVE_RECORDS`; after discharge unpaid invoice blocks `409`; after payment archive `204`; default search excludes, archived filter finds; history (admission/invoice) retained; restore `200 active` | All results observed | **Pass** |
| FT-16 | Booking conflicts & availability | Book `201` (10:00–10:30); same doctor 10:15 → `409 DOCTOR_SCHEDULE_CONFLICT`; adjacent 10:30 → `201`; same patient overlapping with another doctor → `409 PATIENT_SCHEDULE_CONFLICT`; `on_leave` doctor → `409 DOCTOR_UNAVAILABLE`; past date → `422`; 07:30 booking → `422` | All assertions matched | **Pass** |
| FT-17 | Reschedule, terminal status, filters/summary | Reschedule into existing slot → `409`; valid reschedule 11:00 for 45 min → `200` end 11:45; complete → `200`; further cancel → `409 APPOINTMENT_FINALIZED`; edit completed → `409`; cancel and no-show work; completed filter total 1 and summary `{completed:1, cancelled:1, noShow:1}` | All results observed | **Pass** |
| FT-18 | Cabin CRUD, maintenance, deletion | Create `201` (rate `650.00`); duplicate number `409 CABIN_NUMBER_IN_USE`; type/floor/search filter total 1; update to VIP `720.50`; status maintenance `200`; PUT status `occupied` → `422`; delete unused `204`; GET deleted → `404` | All assertions matched | **Pass** |
| FT-19 | Admission & discharge atomic status changes and cabin protections | Admit `201`; cabin `occupied`, patient `admitted`; same cabin → `409 CABIN_OCCUPIED`; same patient other cabin → `409 PATIENT_ALREADY_ADMITTED`; edit occupied cabin → `409 CABIN_OCCUPIED`; discharge `200` with notes; cabin `available`, patient `discharged`; repeat discharge → `409`; delete with history → `409 CABIN_HAS_HISTORY`; maintenance cabin admission → `409 CABIN_UNAVAILABLE` | All results observed | **Pass** |
| FT-20 | Concurrent double allocation | Two simultaneous `POST /api/admissions` for different patients and the same cabin: result statuses sorted `[201, 409]`; loser `CABIN_OCCUPIED`; exactly one active admission row; cabin `occupied`; admitted list total 1 | Observed `[201, 409]`, one active admission | **Pass** |
| FT-21 | Operation conflicts, cross-module appointment conflict, edit/complete/cancel | Schedule 09:00–10:00 `201`; overlapping operation `409 DOCTOR_SCHEDULE_CONFLICT`; appointment 09:45 `409 DOCTOR_SCHEDULE_CONFLICT`; adjacent appointment 10:00 `201`; operation 10:15 `409 DOCTOR_SCHEDULE_CONFLICT`; edit to 11:00–12:30 cost 2600 `200`; complete `200`; cancel completed `409 OPERATION_FINALIZED`; cancel second `200`; completed search total 1, summary `{completed:1, cancelled:1, completedValue:'2600.00'}` | All assertions matched | **Pass** |
| FT-22 | Automatic charges from discharged admission, exact totals, duplicate prevention | 5-day stay at 450.00 + completed operation 1200.00 within stay + 3 × 0.10 manual → `201`, total `3450.30`, lines cabin `2250.00` (`admission`, source admission), operation `1200.00` (`operation`, source op), manual `0.30`; duplicate admission invoice `409 ADMISSION_ALREADY_INVOICED`; negative charge `422`; empty `422`; zero-value `422` | All totals and codes matched exactly | **Pass** |
| FT-23 | Edit/pay/protect invoices & payment history | Create 100 + 2×50.50 = `201.00`; update lines to 2×150 + 25.25, due+14, notes → `325.25`; pay by card ref `CARD-TEST-001` → paid, paid `325.25`, balance `0.00`, 1 payment; pay again `409 INVOICE_ALREADY_PAID`; edit `409 INVOICE_PAID_NOT_EDITABLE`; delete `409 INVOICE_PAID_CANNOT_DELETE`; payment history search total 1, collected `325.25`; overdue unpaid invoice → summary `{totalInvoices:2,totalBilled:'405.25',totalCollected:'325.25',totalOutstanding:'80.00',unpaidCount:1,overdueCount:1}`, filters unpaid/overdue/paid each total 1; delete unpaid `204`, GET `404` | All assertions matched | **Pass** |
| FT-24 | Empty dashboard and live updates | Empty DB: 30 daily points all zero; metrics all zero/`0.00`; appointments, operations, admissions, cabins arrays empty; activity non-empty (login). After creating dept, doctor, 2 patients, cabin, today's appointment, admission, upcoming op, paid invoice 250.50 and unpaid 100.00 → metrics `{totalPatients:2,totalDoctors:1,todaysAppointments:1,admittedPatients:1,availableCabins:0,occupiedCabins:1,upcomingOperations:1,outstandingPayments:'100.00',collectedRevenue:'250.50'}`; last registration count 2, last revenue `250.50`, General cabin occupancy 1/1; 7d range 7 points; inverted range `422` | All assertions matched | **Pass** |
| FT-25 | Audit trail and admin filtering | Admin creates dept/doctor/patient: `action=doctor.created` total 1 with actor, resource ID, description; search patient name total 1; facets contain auth.login/department.created/doctor.created/patient.created; today's range with `resourceType=doctor` ≥ 1; unknown action returns empty data total 0 | All assertions matched | **Pass** |
| FT-26 | Notifications read state & global search | Staff actions create ≥ 3 unread admin notifications (New patient registered, New doctor added, Invoice issued); mark one read updates state; staff cannot mark admin notification (`404`); read-all → unread 0; global search finds patient (`link /patients/id`), doctor (`Dr. Searchable Doctor`), invoice; empty query `422` | All assertions matched | **Pass** |
| FT-27 | Consistent errors | Unknown route `404 ROUTE_NOT_FOUND`; malformed JSON `400 INVALID_JSON`; non-numeric patient ID `400 INVALID_IDENTIFIER`; missing patient `404 NOT_FOUND`; `limit=5000` → `422 VALIDATION_ERROR` | All status codes/codes matched | **Pass** |

**Functional result: 27 / 27 Pass.**

---

## 3. Build and Artifact Verification

| Check | Command | Observed result | Status |
| --- | --- | --- | --- |
| Backend TypeScript typecheck | `cd backend && npm run typecheck` | Exit 0, no diagnostics | Pass |
| Backend production build | `cd backend && npm run build` | `tsc` emitted `dist/`; exit 0 | Pass |
| Database schema + seed initialization | `cd backend && npm run db:init` | Dropped/recreated `medora_hms`; 14 tables; seed loaded; 18 patients, 18 cabins (6 occupied, 10 available, 2 maintenance), 6 active admissions, 6 today's appointments, 14 invoices, 3 scheduled operations | Pass |
| Swagger spec loading | `GET /api/docs.json` | OpenAPI `3.0.3`, title “Medora HMS API”, 45 paths, 68 operations | Pass |
| Frontend TypeScript typecheck | `cd frontend && npm run typecheck` | Exit 0, no diagnostics | Pass |
| Frontend production build | `cd frontend && npm run build` | `tsc --noEmit && vite build`; built in 3.00 s; code-split chunks produced in `dist/` | Pass |
| Post-refinement regression (22 Dec 2026) | Backend `npm test`; frontend `npm run typecheck` + `npm run build`; `db:init` | 68/68 tests pass (4.802 s); frontend typecheck and build exit 0; dev database re-seeded with pristine demonstration data | Pass |
| Login / dashboard smoke | Browser + curl | Admin login returns user + JWT + HttpOnly cookie; dashboard `range=30d` returned live seeded metrics (`totalPatients 18`, `totalDoctors 10`, `todaysAppointments 6`, `admittedPatients 6`, `availableCabins 10`, `occupiedCabins 6`, `outstandingPayments "21035.00"`, `collectedRevenue "40395.00"`) | Pass |

---

## 4. Browser QA and Functional UI Verification

Browser QA was run with system Chrome (headless) via Playwright against the Vite dev server (`http://localhost:5173`) proxying to the running API (`http://localhost:4000`). Scripts and capture artifacts are generated from real UI interactions; representative screenshots are stored in `docs/screenshots/`. The matrix, workflow suite, extra workflow suite and screenshot capture were re-run on 22 December 2026 after the UI/UX refinement pass (with selectors updated to the new “Sign in” copy); results below are from those runs.

### 4.1 Responsive QA Matrix

Routes tested (15): `/`, `/appointments`, `/doctors`, `/patients`, `/cabins`, `/admissions`, `/operations`, `/billing`, `/departments`, `/admin/users`, `/admin/audit-log`, `/profile`, `/patients/1`, `/doctors/1`, `/billing/1/print`.

Viewports tested: 1440 × 1000, 1280 × 900, 820 × 1000 (tablet), 390 × 844 (mobile).

Checks per route/viewport: uncaught page errors; console errors (excluding expected initial `401` refresh when unauthenticated); responses ≥ 500; document horizontal overflow (`scrollWidth > innerWidth + 2`); zero-size visible buttons.

| Viewport | Routes checked | Page errors | Console errors | Server 5xx | Horizontal overflow | Result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1440 px | 15 | 0 | 0 | 0 | 0 | **Pass** |
| 1280 px | 15 | 0 | 0 | 0 | 0 | **Pass** |
| 820 px tablet | 15 | 0 | 0 | 0 | 0 | **Pass** |
| 390 px mobile | 15 | 0 | 0 | 0 | 0 | **Pass** |

Screenshots captured and visually reviewed: `docs/screenshots/01-login-1440.png` … `24-patients-mobile-390.png` (login, dashboard 1440/1280/tablet/mobile, appointments calendar/list/1280, doctor directory/profile, patient directory/profile/mobile, cabins, admissions, operations, billing/1280, invoice detail, invoice print, departments, staff & access, audit log, profile).

Internal table scroll was also checked at 1440 px: the admissions, operations and billing tables fit their card (`scrollWidth === clientWidth === 1146 px` on admissions) with every column and action visible; wider tables scroll horizontally inside their cards at smaller widths.

### 4.2 End-to-End Browser Workflow Verification

The following real UI flows were executed successfully in Chrome at 1440 px (no page errors; no unexpected console errors or 5xx responses):

| Workflow | Steps exercised in the UI | Observed result | Status |
| --- | --- | --- | --- |
| Login, session restore & global search | Sign in as admin; reload the page; type “Maya” in header search; select patient result | Reload restored the session from the HttpOnly refresh cookie and stayed on the dashboard; search result opened `/patients/1` with profile heading | Pass |
| Book appointment | Open Appointments → Book appointment; patient autocomplete “Grace Kim”; select Dr. Arjun Mehta; future date; 10:15; reason “QA browser booking”; submit | Drawer showed estimated end; success toast with generated `APT-…`; calendar moved/highlighted new date | Pass |
| Appointment list → complete | Switch to List view; search “QA browser booking”; open details; Mark completed; confirm | Row displayed; status changed to Completed; terminal confirmation flow succeeded | Pass |
| Create → pay → print invoice | Create invoice for Maya Thompson with 2 × ¥125.50 custom line; issue; open Mark as paid; reference `QA-REF-001`; print | Invoice issued for ¥251.00; preview and detail totals matched; payment recorded and detail showed payment + Paid status; print sheet (`/billing/:id/print`) rendered letterhead, line item and payment history | Pass |
| Register patient | Patients → Register patient; fill demographics, phone/email/address and paired emergency contact; submit | Patient registered with generated code; navigated to new profile showing details and zero counts | Pass |
| Admit → discharge | From patient profile click Admit patient; drawer prefilled; select CAB-101, Dr. Clara Bennett, reason; confirm; then Discharge with summary | Admission created and status/cabin updated; discharge released CAB-101; discharged tab/search showed stay with discharge summary | Pass |
| Invoice from admission | Billing → Create invoice for discharged QA patient; link unbilled admission; observe automatic-charge panel; issue | Cabin CAB-101 automatic charge line appeared with exact stay-day × rate total, no duplicate billing | Pass |
| Admin pages | Open Staff & access (pending queue rendered); open Audit log; search “QA” | Pending queue and audit search results rendered | Pass |
| Sidebar collapse/expand | Collapse sidebar and expand again | Width measured 72 px collapsed and 244 px expanded after transitions | Pass |
| Notifications read state | Open bell popover; Mark all read; close; re-check bell label | Unread badge cleared (`aria-label="Notifications"`) | Pass |
| Approve registration | Staff & access → Approve first pending request; confirm dialog | Pending count decreased from 2 to 1; success toast “Priya Raman was approved.” | Pass |
| Department create/delete | Add “Rehabilitation Medicine” (`REHB`) via dialog; delete via row action + confirm | Row created in the register then deleted; success toasts shown | Pass |
| Edit unpaid invoice | Open `INV-2026-0007`; Edit invoice; add line “QA added service” 1 × 45.50; save | Preview updated to ¥320.50; server recalculated and detail showed added line and new total | Pass |
| Refined drawer/dialog forms | Open appointment, invoice, admission drawers; discharge and department dialogs; invoice detail drawer | All rendered with the refined 6 px geometry, hairline sections and unobstructed footers; no page/console errors | Pass |

The development database was re-seeded with `npm run db:init` after browser QA so the delivered local database/screenshots reflect pristine demonstration data.

### 4.3 UI/UX Refinement Pass (22 December 2026)

After initial implementation a full visual and interaction refinement pass was carried out on the frontend only (no backend or API changes):

- **Design language:** replaced the earlier generic card-heavy dashboard styling with a sharper *clinical operations ledger* identity — Manrope/Inter typography, flat 10 px cards with hairline borders, 6 px buttons/inputs, 4 px chips, no resting shadows, no decorative icon tiles or filler copy.
- **Navigation:** sidebar narrowed and restyled to 244 px expanded / 72 px collapsed on `#0E2438` with a 2 px teal top rule, 4 px nav items and a 2 px active bar; login/register rewritten as a flat navy brand panel with a factual module index and “Sign in” copy.
- **Dashboard:** navy operational band without decorative backdrop; five KPI cards replaced by one hairline-divided `MetricStrip`; four charts combined into one “Operational analytics” surface; schedule/cabin availability and the watch lists combined into composite surfaces.
- **Management pages:** each page received a purpose-fit layout — Departments became a single register list; Admissions merged admitted/discharge into one “Stay” column so the table fits 1440 px without scrolling; Billing uses a four-cell financial ledger with a collection-progress row; Admissions/Operations/Appointments/Patients/Doctors/Users/Audit toolbars were merged into their content cards with shorter placeholders; corner radii and spacing tightened across drawers, dialogs, profiles and the print sheet.
- **Verification:** 15 routes × 4 viewports matrix (0 errors, 0 overflow), all 13 workflow categories in §4.2, drawer/dialog screenshots, and production build were re-run successfully; all defects below were fixed before final capture. QA selectors that referenced the previous card grid and “Sign in to Medora” button label were updated — test-harness maintenance, not product defects.

---

## 5. Defects Found and Resolution

| ID | Severity | Description | How detected | Root cause | Fix / verification | Status |
| --- | --- | --- | --- | --- | --- | --- |
| DEF-01 | High | `POST /api/doctors` failed with `500` (`Data too long for column 'doctor_code'`) | Functional test FT-12 (doctor creation) | Generated code `DOC-YYYYMMDD-8hex` is 21 characters but column was `VARCHAR(20)` | Widened `doctors.doctor_code` to `VARCHAR(24)` in `schema.sql`; recreated test/dev schema; FT-12 and full suite pass | Fixed & verified |
| DEF-02 | High | Optional inputs sent as `null` (e.g. empty expected discharge date, optional doctor email) were rejected with `422 Expected string, received null` | Browser QA admission flow; validator review | Shared optional preprocessor only converted blank strings, not `null` | `emptyToUndefined` now normalises `null`/`undefined`/blank; added unit regression assertions for admission/doctor null optionals; browser admission flow and all 68 tests pass | Fixed & verified |
| DEF-03 | Medium | Manual-lines subtotal preview in the invoice form stayed “—” after entering valid quantity/price | Browser QA screenshot inspection | Preview subscribed via `watch('items')`, which did not re-render on nested field changes | Replaced with `useWatch({ control, name: 'items' })`; verified preview showed ¥251.00 (create) and ¥320.50 (edit) | Fixed & verified |
| DEF-04 | Medium | Success toasts at bottom-right overlapped drawer footer actions (e.g. Edit / Mark as paid) | Browser QA workflow click instability and screenshot | Snackbar anchored bottom-right over side drawer footer | Moved snackbars to top-center below header; dialog/drawer actions remain unobstructed; workflow passed | Fixed & verified |
| DEF-05 | Medium | Horizontal overflow at 390 px on dashboard and patient profile (`scrollWidth` 457/576 > 390) | Responsive QA matrix | PageHeader action group could not shrink/wrap within the flex row at narrow widths | Added `maxWidth: '100%'` to header actions so buttons wrap; final matrix shows zero overflow at all widths | Fixed & verified |
| DEF-06 | Medium | Billing table clipped key columns at 1280 px and invoice numbers wrapped across three lines | 1280 px visual QA | Duplicate “Issued” column (date already shown under invoice number) made table too wide (min-width 1060 within ~960 px content) | Removed duplicate column, tightened cell padding, set nowrap monospaced invoice numbers, `minWidth: 950`; 1280 px screenshot shows all columns/actions fully visible | Fixed & verified |
| DEF-07 | Low | Duplicate DOM `id="side-drawer-title"` when one drawer was closing while another opened | Browser automation accessibility/selector review | Hardcoded heading id shared across drawer instances | Generated unique id with React `useId()` for `aria-labelledby`; QA flows pass | Fixed & verified |
| DEF-08 | Low | Invoice detail footer contained two printing actions when paid | Code review/build | Print button rendered both unconditionally and inside status branch | Consolidated: unpaid shows Print invoice + Mark as paid; paid shows single Print receipt | Fixed & verified |
| DEF-09 | Medium | Admissions table overflowed its card at 1440 px; “Discharge” and action buttons were pushed into horizontal scroll | Visual review of 1440 px screenshots and table `scrollWidth` measurement | Nine columns plus wide date/reason cells exceeded the ~1146 px card width | Merged “Admitted” and “Discharge” into one “Stay” column (admitted date + expected/discharged + stay length), tightened cell padding and action sizes; table now 8 columns, `minWidth 1010`, fits at 1440 px (`scrollWidth = clientWidth = 1146`) and workflows pass | Fixed & verified |
| DEF-10 | Medium | Dashboard's fifth metric in `MetricStrip` spanned two columns at ≥1200 px, leaving an uneven ledger row | Visual review of dashboard screenshots after component rewrite | `lastSpan.md: 'span 2'` for the odd fifth item also applied at `lg` | Set `lastSpan.lg: 'auto'`; 5 equal columns verified at 1440 px and 1280 px | Fixed & verified |
| DEF-11 | Low | Filter search placeholders were clipped inside inputs (e.g. “Search patient, code, cabin or doc…”) | Visual review of 1440 px screenshots | Placeholder strings longer than the available input width | Shortened placeholders consistently (e.g. “Search patient, code or cabin”, “Search procedure or patient”, “Search accounts”) and aligned QA selectors; verified in refreshed screenshots | Fixed & verified |

No Critical defects were found. All recorded defects were fixed before final verification. Test-authoring corrections made while writing the suites (e.g. using `resourceType=doctor` for the date-range audit assertion, adjusting the minimum expected unread notification count from 4 to 3, and correcting boundary values in unit assertions) were test-authoring corrections, not product defects.

---

## 6. Requirements Traceability (Selected)

| Requirement area | Automated evidence | Browser / manual evidence |
| --- | --- | --- |
| Registration, login, pending/approved/rejected, invalid creds | FT-01, FT-02, FT-03, FT-06, FT-07 | Login flow, approval workflow |
| JWT protection, refresh rotation/replay, CSRF header, logout | FT-04, FT-05 | Session persists on reload (refresh cookie); reload/redirect guard tested |
| Blocked users denied with previous JWT, self-protection, RBAC | FT-07, FT-08, FT-09 | Staff & access screenshots; admin pages only shown to admin |
| Profile and password invalidation | FT-10 | Profile screenshot; password form present |
| Departments complete CRUD + safe delete | FT-11 | Create/delete department workflow |
| Doctors CRUD, duplicate license, filters, archive/restore | FT-12, FT-13 | Doctors list/profile screenshots; sort/filter controls |
| Patients CRUD, generated IDs, archive/restore safeguards | FT-14, FT-15 | Register patient, profile tabs/screenshots |
| Appointments two views, booking/edit/status, conflicts | FT-16, FT-17 | Book + list + complete workflow; calendar/list screenshots |
| Cabins CRUD, occupancy grid, maintenance, deletion rules | FT-18 (+ FT-19 occupancy) | Cabins 1440 screenshot; grid/filters |
| Admissions transactions, concurrent double allocation, discharge | FT-19, FT-20 | Admit + discharge workflow from patient profile |
| Operations scheduling, cross-module conflicts, complete/cancel | FT-21 | Operations screenshot; upcoming view |
| Billing fixed precision, automatic charges, duplicate prevention | FT-22, FT-23, unit money tests | Create/pay/print, invoice-from-admission, edit invoice workflows |
| Dashboard real metrics/charts/empty database | FT-24 | Dashboard screenshots at 1440/1280/820/390; empty state covered by test |
| Audit logs and filtering | FT-25 | Audit log page + search workflow |
| Notifications and global search | FT-26 | Bell popover, mark-all-read, header search workflow |
| Error consistency | FT-27 | Form validation error states observed |
| Responsive UI, no overflow | — | 15 routes × 4 viewports Playwright matrix |

---

## 7. Testing Limitations

1. **Single browser engine:** Browser automation used Chrome (Chromium) only. Firefox and Safari were not automated, though standards-based React/MUI/CSS is used.
2. **Rate-limit behaviour:** Login, registration and API rate limiters are bypassed when `NODE_ENV=test` to keep functional tests fast and deterministic. The 429 response paths are implemented and reviewed but not asserted by an automated test; they require a separate non-test environment test.
3. **No load or stress testing:** Concurrency is tested specifically for double cabin allocation and sequential conflict checks; high-volume throughput, pool exhaustion and long-running load are not benchmarked.
4. **No penetration test:** Security controls follow good practice and were tested functionally (JWT tampering, revocation, RBAC, validation), but no formal third-party penetration test or dependency vulnerability audit was performed.
5. **Payments are simulated bookkeeping:** Payment recording does not call a real gateway; PCI concerns do not apply because no card data is collected.
6. **Printing:** The print stylesheet and A4 layout were verified in browser screenshots; physical printer and PDF pagination across all browsers were not tested.
7. **Granular unit test coverage:** Coverage was not enforced with a numeric threshold; unit tests target pure critical helpers, while services are exercised mainly through functional API tests.
8. **Timezone/locale:** Tested in a single local timezone with English UI and CNY display; multi-timezone behaviour is not implemented.
9. **Second team member:** Git commits in this environment are all authored by one identity; genuine second-member contributions and independent test verification must still be added before course submission (see README “Git History & Team Contributions”).
10. **Cloud deployment:** Not performed; deployment guidance is documented but not verified on a cloud provider.
