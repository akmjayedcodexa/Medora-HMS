# Presentation Outline and Defense Guide — Medora HMS

**Recommended duration:** 8–10 minutes presentation + 5–10 minutes live demonstration + Q&A  
**Deck:** 14 slides (editable `docs/Medora_HMS_Presentation.pptx` generated from this outline; full slides can be rebuilt/extended in PowerPoint or LibreOffice Impress)  
**Live build:** React SPA `http://localhost:5173` · API `http://localhost:4000` · Swagger `http://localhost:4000/api/docs`

---

## 1. Slide-by-Slide Outline

| # | Slide title | Talking points | Visual / evidence |
| --- | --- | --- | --- |
| 1 | **Medora HMS — Hospital Administration & Operations Management** | Course, university, team, date. One-sentence pitch: “A full-stack hospital operations system that keeps appointments, beds, theatres and billing in one reliable record.” | Brand mark, title, course name |
| 2 | **The problem** | Paper registers and disconnected spreadsheets cause double-booked clinicians, cabins allocated twice, duplicate or mis-calculated invoices, weak accountability and no live operational visibility. Generic CRUD dashboards cannot enforce cross-module rules. | 4 problem bullets with icons |
| 3 | **Objectives & scope** | Single operational record; conflict-safe scheduling; transactional admissions; exact fixed-precision billing; safe archival; strong auth/RBAC; real-time dashboard. In scope: hospital operations core. Out of scope: EMR, payments gateway, labs, email. | Checklist |
| 4 | **Users & core features** | Two roles: Hospital Staff and System Administrator. Map modules: Dashboard, Appointments, Doctors/Departments, Patients, Cabins, Admissions, Operations, Billing, Staff & access, Audit log. Administrator adds approvals, blocking, audit. | Role matrix |
| 5 | **Technology stack** | React 18 + Vite + TypeScript + Material UI custom theme + TanStack Query + RHF/Zod + Recharts; Express + TypeScript + MySQL2 + JWT + bcryptjs + Helmet + rate limits + Zod + Swagger; MySQL 8 InnoDB; Jest + Supertest + Playwright QA. | Stack logos/columns |
| 6 | **Architecture** | Independent SPA and API. Route → controller → service → repository layers. Axios memory token + HttpOnly refresh cookie. API returns consistent success/error envelopes. | `docs/diagrams/architecture.mmd` rendered |
| 7 | **Database design** | 14 InnoDB tables, foreign keys, unique/check constraints, indexes. 3NF: no derived totals stored; invoice totals derived from items/payments; ages/occupancy computed. Transactions + row locks + advisory locks. Safe archival/deletion. | ER diagram overview + table highlights |
| 8 | **Security** | bcrypt (12 rounds); JWT access 15 min + rotating refresh cookie 7 days; `revoked_tokens` + `token_version`; per-request account check stops blocked users immediately; RBAC server-side; parameterised SQL; Zod validation; Helmet/CORS/rate limits; CSRF header + Origin check; secrets via env; Swagger. | Authentication sequence diagram (simplified) |
| 9 | **Billing & data integrity** | Cabin charge rule: every started calendar day inclusive (min 1) × daily rate. Auto operation charges from completed operations in stay dates. Integer-cent/BigInt math and DECIMAL storage. One invoice per admission via unique key + lock. Paid invoices immutable; payments append-only. | Example 5-day ICU invoice total ¥3,450.30 line breakdown |
| 10 | **User experience** | Flat “clinical operations ledger” identity in clinical navy + medical teal; distinct layouts per module (operational band + metric ledger, calendar, floor occupancy grid, register list, profile tabs, four-cell financial ledger, approval queue, audit ledger); skeleton/empty/error states; confirmation dialogs; responsive 1440/1280/820/390; reduced motion; keyboard focus. | 3 screenshots (Dashboard, Appointments, Billing) |
| 11 | **Testing results** | 68 automated tests passing: 41 unit + 27 functional. Highlights: concurrent admission one-201-one-409, cross-module scheduling conflict, exact ¥3,450.30 auto-invoice, blocked token rejection, invoice immutability. Production builds succeed. Browser QA matrix 15 routes × 4 widths, zero overflow/errors. | Results table + defect summary |
| 12 | **Challenges & solutions** | (1) Concurrent cabin double allocation → row locks in transaction. (2) Appointments vs operations conflicts → shared advisory-lock slot service. (3) Financial precision/duplicate billing → BigInt cents + unique constraints + locks. (4) Immediate revocation → token_version + per-request DB check. (5) Real QA bugs: null optional inputs, stale invoice preview, mobile overflow, toast overlap → fixed and regression-tested. | Before/after bullets |
| 13 | **Team contributions** | Explain actual work split honestly. **Current Git history is authored by one identity**; second member must add genuine attributable commits before submission (see README). Suggested split: Member A — schema, backend, security, tests, frontend; Member B — requirements, wireframes, independent test execution, docs review, presentation, deployment verification. | Contribution table; link to `git log` |
| 14 | **Conclusion & roadmap** | Medora HMS meets mandatory requirements: independent apps, 68 documented endpoints, 14 tables with FKs/3NF, 68 passing tests, 15+ pages, polished responsive UI, complete docs and a working live demo. Future: partial payments/PDF server generation, email notifications, attachments, websockets, Docker/CI, cloud deployment. Thank you + Q&A. | Key numbers + thank-you |

---

## 2. Ten-Minute Live Demonstration Script

**Pre-demo checklist (do this 5 minutes before):**

1. MySQL running; `cd backend && npm run db:init` for pristine demo data (relative to today). If it is early morning or near midnight, seeded “today” records still exist; appointments marked completed are illustrative.
2. Terminal A: `cd backend && npm run dev` (port 4000). Verify `http://localhost:4000/api/health`.
3. Terminal B: `cd frontend && npm run dev` (port 5173). Open `http://localhost:5173` in Chrome at 1440 px or wider.
4. Have a second tab ready at `http://localhost:4000/api/docs` and one at `http://localhost:5173/billing/1/print`.
5. Demo admin: `admin@medora.health / Admin@12345`; staff: `staff@medora.health / Staff@12345`; doctor: `aisha.rahman@medora.health / Doctor@12345`.

| Time | Step | What to click / show | What to say |
| --- | --- | --- | --- |
| 0:00–0:40 | **Login & shell** | Sign in as admin using the demo accounts helper (dev only). Show dashboard loading skeleton quickly resolving, sidebar, breadcrumbs, date, notification bell, profile menu. | “Medora uses short-lived JWT access tokens kept in memory and an HttpOnly refresh cookie. The sidebar groups hospital operations and administration; the bell shows real events from the database.” |
| 0:40–1:40 | **Live dashboard** | Toggle 7/30/90 days; hover a chart; point out the navy operational band, hairline metric ledger, composite analytics surface, today's schedule, cabin availability, upcoming operations, recent admissions and activity. | “Every number is aggregated from MySQL. Outstanding is all-time unpaid balance; collected revenue is payments received in the selected range. Empty data shows empty states, never fake numbers.” |
| 1:40–2:30 | **Global search & doctors** | Use header search for “Aisha” or a patient; open Doctors, filter by department/availability, show inline availability dropdown; open a doctor profile with stats and upcoming schedule. | “Search is server-side and debounced. Availability changes are audited. Doctors are archived rather than deleted, and archive is refused while future assignments exist.” |
| 2:30–3:30 | **Appointments calendar + conflict** | Appointments calendar: click a day, show side schedule; switch to List view; click Book appointment; select a patient, doctor, a future date/time; book. Then attempt a second appointment overlapping the same doctor to show the clear 409 conflict error. Show success toast/then open and mark one completed. | “The server checks clinic hours, doctor availability and overlaps for both doctor and patient against scheduled appointments **and** operations. Named locks make this safe under concurrent requests.” |
| 3:30–4:30 | **Patients & profile** | Patients list → search/filter → open a profile; point out tabs (Overview, Appointments, Admissions, Operations, Billing history). Optionally register a quick patient to show generated ID. | “Patient records use collision-resistant IDs. Profile tabs consolidate the full longitudinal record; archive is blocked while clinical or unpaid financial items exist.” |
| 4:30–5:40 | **Cabins & admissions** | Cabins grid grouped by floor/type/status; show 33.3% occupancy. Admit patient from an available cabin (preselected) or patient profile; pick a doctor and reason; confirm. Show toast/admissions row, cabin now occupied. Then Discharge the new stay with a summary; show cabin released. Optionally mention concurrency test. | “Admission runs in one transaction: locks patient and cabin rows, rechecks availability, inserts the stay and updates both statuses. Two concurrent requests for the same cabin cannot both succeed — tested in FT-20.” |
| 5:40–6:20 | **Operations** | Operations page: summary strip, “Next scheduled procedure” strip, tabs; schedule/edit or mark completed/cancelled quickly, noting conflicts with appointments. | “The same slot service protects theatre time across appointments; procedure cost flows into billing when completed inside a stay.” |
| 6:20–7:50 | **Billing end-to-end** | Billing page financial ledger + collection progress → Create invoice: choose patient, link the discharged admission from the demo, show auto cabin charge panel, issue. Detail drawer shows itemised line and totals. Mark as paid (card + reference), show Paid status and payment history. Click Print receipt → clean A4 sheet → browser print preview or Ctrl/Cmd+P. Go back; show Payment history tab. | “Cabin charges bill each started day inclusively; exact decimal arithmetic avoids float errors; one invoice per admission prevents duplicate billing; paid invoices are immutable and payments append-only.” |
| 7:50–8:50 | **Admin, notifications, audit** | Staff & access: pending requests queue, approve one (confirm); show status counts. Audit log: search/filter e.g. `invoice.paid` or `QA`/action. Show notification bell unread → mark all read. Show Profile page. | “Admin endpoints are server-side role restricted. Blocking increments token version, so a blocked user's existing JWT fails on the next request. Every significant action writes an audit entry with actor, action, resource, IP and timestamp.” |
| 8:50–9:30 | **API docs & architecture** | Switch to Swagger tab: show grouped endpoints, authorize via login token or just show schema; optionally show `npm test` terminal output (68 passing) and production build note. | “68 operations across 45 paths are documented in OpenAPI. Automated tests cover 41 unit and 27 functional cases, all passing.” |
| 9:30–10:00 | **Wrap-up** | Return to dashboard or login; mention docs, diagrams, screenshots, limitations and roadmap. | “The database was reset with `npm run db:init`; all documentation and editable reports are in `docs/`. Thank you — we welcome your questions.” |

**Contingency:** If the network or a browser misbehaves, keep a terminal with `npm test` output and the screenshots folder `docs/screenshots/` open as fallback evidence. If the demo database is modified during rehearsal, run `npm run db:init` again before presenting.

---

## 3. Potential Defense Questions and Answers

### Architecture & Stack

**Q1. Why did you choose separate React and Express applications instead of server-rendered templates?**  
The course requires independent frontend and backend applications. Separating them gives a clean REST contract, lets the frontend and API be built, tested and deployed independently, and allows a richer interactive experience (calendar, charts, optimistic notifications). It also made the backend API testable with Supertest and documented in Swagger.

**Q2. What is the role of TanStack Query? Why not store everything in React state?**  
Server data is shared across pages (lists, profiles, dashboard, notifications). TanStack Query caches it by key, handles loading/error/retry, refetches on focus, keeps previous pages during pagination and invalidates affected queries after mutations, so dashboard figures and lists refresh automatically. Local UI state (open drawers, filters) remains in React state.

**Q3. How is the backend layered?**  
Routes map HTTP to controllers; controllers are thin; services implement business rules and transactions; repositories contain parameterised SQL; middleware handles auth, RBAC, validation, rate limiting and errors. For example, `admissionService.admitPatient` coordinates locks, repositories, audit and notifications in one transaction.

### Database & Integrity

**Q4. Explain 3NF in your schema with an example.**  
Department details live only in `departments`; doctors reference `department_id`. Invoice totals are not stored — they are `SUM(quantity × unit_price)` from `invoice_items`, and amount paid is summed from `invoice_payments`. These derived values are computed, avoiding transitive dependencies and update anomalies. Every table has a single-column primary key, so there are no partial dependencies. `invoice_payments` and `notifications` were added beyond the minimum 12 tables because payment history and notifications require their own entities.

**Q5. How do you prevent two staff members admitting two patients into the same cabin at the same time?**  
Inside one transaction, admission locks the patient row and then the cabin row with `SELECT … FOR UPDATE` in a fixed order. The first transaction updates cabin status to `occupied` and commits; the second waits on the row lock, then reads the latest committed status and receives `409 CABIN_OCCUPIED`. Functional test FT-20 fires two concurrent requests and asserts one `201` and one `409`.

**Q6. How do you prevent appointment/operation conflicts across modules?**  
Both scheduling services call `withScheduleLocks`: a transaction acquires MySQL named advisory locks for doctor+date and patient+date, checks overlapping scheduled rows in both `appointments` and `operations` using half-open intervals, writes, commits, then releases locks. Adjacent intervals (end == start) are allowed. Tests FT-16 and FT-21 cover doctor-doctor, patient-patient and appointment↔operation conflicts.

**Q7. Why not store invoice `total_amount` in the `invoices` table?**  
It would duplicate data derived from `invoice_items` and risk becoming inconsistent after edits. Computing it with SQL `SUM` and `CAST(… AS DECIMAL(12,2))` is reliable for this scale and keeps the schema normalized. If performance required caching, it would be maintained transactionally — but that would be a deliberate denormalization trade-off.

**Q8. How do you calculate cabin charges?**  
Every started calendar day counts, inclusively from admission date to discharge date, minimum one day: `max(1, daysBetween + 1) × daily rate`. The days are computed with UTC date parts to avoid DST issues. Only a discharged, uninvoiced admission belonging to the selected patient can be linked. Example: admitted 1 Dec, discharged 5 Dec → 5 billable days.

### Security

**Q9. Where are tokens stored and why?**  
Access tokens are stored in a module variable in memory only (`setAccessToken`), never in `localStorage`, reducing XSS impact. Refresh tokens are in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/auth`, so JavaScript cannot read them. Cookie endpoints also require a custom `X-Requested-With` header and an allowed `Origin`, protecting against CSRF.

**Q10. How does logout or blocking actually revoke access if JWTs are stateless?**  
Logout inserts the access and refresh `jti` values into `revoked_tokens`, which authentication checks. Blocking increments `users.token_version` and sets status `blocked`; every request loads the user and checks status and token version, so old access and refresh tokens fail immediately. Password change also increments `token_version`.

**Q11. What stops a staff user from calling admin endpoints directly with Postman/curl?**  
All `/api/users` routes and `/api/activity-logs` use `authenticate` followed by `requireRole('admin')`. The role is read from the database on every request, not trusted from the token claim. Functional tests FT-07 and FT-08 verify `403 INSUFFICIENT_ROLE`.

**Q12. How do you prevent SQL injection and mass assignment?**  
All values use `?` placeholders; sort columns come from fixed whitelists; LIKE wildcards are escaped. Zod validators reject unknown body fields with `.strict()` (e.g. registration with `role: 'admin'` returns 422). Helmet sets security headers and CORS is restricted to the configured origin.

### Frontend & UX

**Q13. How does the frontend handle an expired access token?**  
Axios response interceptor catches a `401` on non-auth endpoints, attempts one refresh via the HttpOnly cookie, stores the new access token in memory and retries the original request once. If refresh fails, the session-expired handler clears local auth and query cache; route guards redirect to `/login` preserving the intended destination.

**Q14. How did you ensure responsiveness and polish?**  
We defined a custom Material UI theme and distinct layouts per module, then ran a Playwright QA matrix over 15 routes at 1440, 1280, 820 and 390 px checking page/console errors, overflow and control sizes. Visual review found and fixed issues such as mobile header overflow, billing table width at 1280, toast overlapping drawer actions, and the invoice form preview not updating. At minimum desktop width 1280 every column and action is usable.

**Q15. The system shows “CNY (¥)” — why?**  
The university is in Nanjing, China; amounts are fictional demonstration values displayed in CNY. Storing exact decimals and centralising formatting makes adding configurable currency simple later.

### Testing & Process

**Q16. How do you test an empty database without faking dashboard numbers?**  
FT-24 starts from truncated tables: every metric is zero, daily chart series are zero-filled, and appointment/operation/admission/cabin arrays are empty. After creating records through the API, the test asserts updated metrics, charts and activity. The frontend charts show empty states when totals are zero.

**Q17. Which bugs did testing reveal and how were they fixed?**  
Examples: the generated doctor code was 21 characters but the column allowed 20 (widened schema); optional fields sent as `null` were rejected (normalised null/blank to undefined with regression tests); the invoice manual-total preview stayed “—”(switched to `useWatch`); bottom-right toasts covered drawer buttons (moved top-center); mobile PageHeader actions overflowed (wrap fix); billing table was clipped at 1280 (removed duplicate column). All are documented with severity in `Test_Report.md`.

**Q18. What limitations remain?**  
No real payment gateway (full payments recorded only), in-app notifications only, single hospital/timezone, no self-service email password reset or attachments, and no load/penetration testing or cloud deployment. A second team member must still make genuine Git commits under their own identity — we did not fabricate another author. These are stated transparently in README and Test Report.

---

## 4. Presentation Tips

- Keep slides high-level; live demonstration is the strongest evidence.
- Mention the exact numbers you can defend: **68 endpoints**, **14 tables**, **68 passing tests (41 unit + 27 functional)**, **15 routes × 4 widths browser QA**, **3,450.30 exact auto-invoice example**.
- When showing a conflict error, point out the specific message/code (e.g. `DOCTOR_SCHEDULE_CONFLICT`) rather than only saying “it failed”.
- If asked about team contributions, answer honestly: describe actual work done and the plan for the second member's genuine commits.
- Reset the database with `npm run db:init` before the live demo and keep `docs/screenshots/` and test output as fallback evidence.
