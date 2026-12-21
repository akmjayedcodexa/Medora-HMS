# Software Requirements Specification — Medora HMS

**Version:** 1.0  
**Date:** 21 December 2026  
**Course:** Software Project Development Training, Nanjing University of Information Science and Technology  
**Product:** Medora HMS — Hospital Administration and Operations Management

---

## 1. Introduction

### 1.1 Purpose

This Software Requirements Specification (SRS) defines the functional and non-functional requirements for **Medora HMS**, a web-based hospital administration and operations management system. It is the reference document for design, implementation, testing and live defense. Every requirement marked as mandatory is implemented in the delivered source code and traceable to functional tests or browser verification (see `docs/Test_Report.md`).

### 1.2 Product Scope

Medora HMS supports the day-to-day operational core of a single hospital:

- workforce records for doctors and clinical departments;
- patient registration and longitudinal patient records;
- outpatient appointment scheduling with conflict prevention;
- inpatient cabin allocation, admission and discharge;
- surgical operation scheduling;
- itemised billing, payment recording and printable invoices;
- staff account approval and administration;
- real notifications, a server-side audit trail and an executive dashboard.

The system is an administrative and operational record system. It is **not** a clinical documentation system (no electronic medical records, prescriptions, lab integrations or medical devices) and does not process real payments.

### 1.3 Definitions, Acronyms and Abbreviations

| Term | Definition |
| --- | --- |
| API | Application Programming Interface — the RESTful JSON endpoints under `/api` |
| RBAC | Role-Based Access Control |
| JWT | JSON Web Token — signed token used for stateless access authentication with server-side revocation |
| SPA | Single-Page Application — the React frontend |
| HMS | Hospital Management System |
| 3NF | Third Normal Form |
| CRUD | Create, Read, Update, Delete |
| Cabin | Inpatient room/bed unit (General, VIP or ICU) |
| Stay | An admission record linking a patient, cabin and attending doctor |
| Slot | A date/time window assigned to an appointment or operation |
| Outstanding | Sum of unpaid invoice balances |
| Collected revenue | Payments recorded within a selected period |

### 1.4 References

- `README.md` — setup, running, testing, deployment guidance
- `docs/System_Design.md` — architecture, ER model, API specification, implementation details
- `docs/Test_Report.md` — test plan, results, defects and limitations
- `backend/openapi.yaml` — OpenAPI 3.0.3 specification (source of Swagger UI)
- `database/schema.sql`, `database/seed.sql`

---

## 2. Overall Description

### 2.1 Product Perspective

Medora HMS is a new, standalone three-tier web application built from scratch. It replaces paper registers, disconnected spreadsheets and ad-hoc messaging with one consistent operational record. It has an independent React + TypeScript frontend, an Express + TypeScript REST API and a MySQL 8 relational database.

### 2.2 Problem Statement

Small and mid-sized hospital teams often coordinate appointments, bed capacity, surgeries and billing across separate paper records or spreadsheets. This causes:

- double-booked doctors and patients, or clinics booked during surgery slots;
- cabins allocated twice during busy admission periods;
- duplicate or incorrectly calculated invoices, and lost payment history;
- weak accountability for who changed a record or approved an account;
- limited visibility of occupancy, outstanding balances and daily workload for managers.

A generic CRUD dashboard is insufficient because scheduling, admissions and billing involve **cross-module rules and concurrency**. Medora HMS addresses these with server-side validation, database transactions, row/advisory locks, role-based access control and audit logging.

### 2.3 Objectives

1. Provide a single, reliable operational record of doctors, patients, appointments, cabins, admissions, operations and invoices.
2. Prevent scheduling conflicts across appointments **and** operations for both doctors and patients.
3. Prevent double allocation of cabins under concurrent admission requests using database row locks.
4. Calculate cabin charges from actual stay duration and daily rates, and all financial totals with fixed-precision arithmetic.
5. Protect medical and financial history through safe archive/delete policies rather than cascading deletion.
6. Implement strong authentication (bcrypt, JWT access + rotating refresh cookie, revocation, rate limits) and server-side RBAC.
7. Provide administrators with an approval workflow, account controls and a searchable audit log.
8. Present live, database-backed operational insight through a polished, responsive interface suitable for a real clinical operations team.
9. Satisfy the course requirements: REST API (≥ 12 endpoints), ≥ 3 complete CRUD modules, ≥ 5 functional pages, ≥ 5 related tables with foreign keys and 3NF design, ≥ 15 functional tests, ≥ 5 automated unit tests, documentation, Git version control and a live demonstration.

### 2.4 Success Criteria

- All mandatory requirements pass automated tests and browser QA.
- The application works with the seeded demonstration database and with an **empty** database (zero metrics and appropriate empty states).
- Both frontend and backend production builds succeed.
- The principal workflows can be demonstrated end-to-end within 10 minutes without console errors.

### 2.5 Assumptions and Dependencies

- One hospital site with one local timezone; dates/times are stored as local `DATE`/`TIME`/`DATETIME` values.
- Currency is CNY (¥) for demonstration; amounts are stored as exact `DECIMAL(12,2)` and displayed with the `¥` symbol.
- Medical staff operate a modern browser (Chrome/Edge/Firefox/Safari); minimum supported desktop width is 1280 px (tested at 1440 px and 1280 px, and down to 390 px mobile).
- The system assumes a trusted server environment for MySQL; deployment should use HTTPS, restrictive firewall rules and strong secrets.
- Demo data is fictional; real deployments must bootstrap an administrator through the CLI script and never load `seed.sql`.

---

## 3. User Roles and Stakeholders

| Stakeholder / Role | Description | Primary Goals |
| --- | --- | --- |
| **Hospital Staff** (`staff`) | Front-desk coordinators, nurses, billing officers and other operational staff with approved accounts | Register patients, coordinate appointments, manage doctors/departments, allocate cabins, admit/discharge, schedule operations, bill and take payments |
| **System Administrator** (`admin`) | Senior staff / IT lead responsible for access and oversight | All staff capabilities plus approve/reject registrations, create/edit/block/unblock accounts, view audit logs |
| **Pending / Rejected / Blocked applicant** | Registered person who does not yet have (or has lost) access | Request access, receive approval notification, or be prevented from signing in |
| **Hospital management (indirect)** | Uses the dashboard and reports | Understand workload, occupancy, revenue and outstanding balances |
| **Course instructor / examiner (academic stakeholder)** | Evaluates requirements, design, code, tests and live defense | See genuine full-stack engineering, security and documentation |

Only `staff` and `admin` are authenticated user roles. Public registration always creates a `staff` account in `pending` status; the role cannot be chosen or escalated during registration.

---

## 4. Functional Requirements

Priority uses MoSCoW: **M** = Must, **S** = Should, **C** = Could. All requirements below are implemented unless explicitly noted.

### 4.1 Authentication and Session Management

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AUTH-01 | A visitor can register with full name, email, password and password confirmation. Registration always creates a `staff` account with status `pending`; privilege fields are rejected. | M |
| FR-AUTH-02 | Passwords must be 8–72 characters and include uppercase, lowercase, number and special character. Passwords are stored only as bcrypt hashes. | M |
| FR-AUTH-03 | Duplicate email registration is refused with `409 EMAIL_IN_USE`. | M |
| FR-AUTH-04 | An active user can sign in with email and password. Invalid credentials return `401` with a generic message. | M |
| FR-AUTH-05 | Pending, rejected and blocked accounts cannot sign in; each returns `403` with a distinct code (`ACCOUNT_PENDING`, `ACCOUNT_REJECTED`, `ACCOUNT_BLOCKED`) and message. | M |
| FR-AUTH-06 | Successful login returns a short-lived JWT access token and sets a refresh token in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/auth`. | M |
| FR-AUTH-07 | Failed logins are rate-limited (10 per IP per 15 minutes). | M |
| FR-AUTH-08 | The frontend stores the access token in memory only (never `localStorage`) and restores sessions via the refresh cookie on page load. | M |
| FR-AUTH-09 | Refresh rotates the refresh token, revokes the previous token, and rejects replay. Cookie endpoints require the `X-Requested-With: medora-web` header. | M |
| FR-AUTH-10 | Logout revokes the presented access and refresh tokens server-side, clears the refresh cookie and writes an audit log. | M |
| FR-AUTH-11 | `GET /api/auth/me` returns the current account without password data. | M |
| FR-AUTH-12 | Blocked/pending/rejected accounts are denied protected APIs even when presenting a previously issued JWT. | M |
| FR-AUTH-13 | A signed-in user can update their own name and email, and change password by confirming the current password. A password change invalidates all sessions. | M |

### 4.2 User Management and RBAC

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-USER-01 | Administrators can list, search and filter accounts by status and role, with pagination and counts. | M |
| FR-USER-02 | Administrators can view a pending-approval queue and approve or reject pending registrations. Approval activates sign-in and sends an in-app notification. | M |
| FR-USER-03 | Administrators can create active staff/admin accounts with a chosen strong password or an auto-generated temporary password returned once. | S |
| FR-USER-04 | Administrators can edit an account's full name, email and role. | S |
| FR-USER-05 | Administrators can block active accounts and unblock blocked accounts. Blocking revokes all sessions via `token_version`. | M |
| FR-USER-06 | The server refuses self-blocking and self-demotion, and protects the final active administrator from being blocked or demoted (`409`). | M |
| FR-USER-07 | All `/api/users` endpoints and `/api/activity-logs` are restricted to `admin` on the server; the frontend also hides/guards admin routes. | M |
| FR-USER-08 | Password hashes are never returned by any API. | M |

### 4.3 Dashboard

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-DASH-01 | Display total patients (non-archived), total doctors (non-archived), today's appointments (non-cancelled), currently admitted patients, available cabins, occupied cabins, upcoming operations, total outstanding payments and collected revenue in the selected period. | M |
| FR-DASH-02 | All figures are computed live from MySQL; no metric is hardcoded or mocked. | M |
| FR-DASH-03 | Provide date-range filters: 7 days, 30 days, 90 days and a custom range (up to 366 days). | M |
| FR-DASH-04 | Display charts for patient registration trends, appointments over time (completed/scheduled-other/cancelled), revenue collected over time and current cabin occupancy by cabin type. Each chart uses real database data and shows an empty state when no records exist. | M |
| FR-DASH-05 | Show today's appointment schedule, upcoming operations, recent admissions, cabin availability overview, recent hospital activity and quick actions. | S |
| FR-DASH-06 | Dashboard data updates after relevant record changes (queries invalidated on mutations). | M |
| FR-DASH-07 | With an empty database, all metrics are zero and worklists/charts show empty states. | M |

### 4.4 Departments

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-DEPT-01 | List departments with active doctor count; search by name/code/description. | M |
| FR-DEPT-02 | Create and update departments with unique name and code. | M |
| FR-DEPT-03 | Delete an unreferenced department; refuse deletion with `409` when doctors or appointments reference it. | M |

### 4.5 Doctors

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-DOC-01 | Create doctors with generated unique doctor code, full name, unique license number, department, specialization, qualifications, contact details, availability status and joining date. | M |
| FR-DOC-02 | Refuse duplicate license numbers with `409 LICENSE_IN_USE`. | M |
| FR-DOC-03 | List doctors with live search (name, license, specialization, code), department filter, availability filter, include-archived toggle, allowed sorting and pagination. | M |
| FR-DOC-04 | View a doctor profile with contact/credential details, statistics and upcoming appointments/operations. | M |
| FR-DOC-05 | Update doctor details and change availability (`available`, `on_leave`, `unavailable`) with audit logging. | M |
| FR-DOC-06 | Archive doctors instead of deleting; refuse archive while upcoming appointments, scheduled operations or active admissions exist; preserve historical records; allow restore. | M |

### 4.6 Patients

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-PAT-01 | Register patients with auto-generated collision-resistant patient ID (`PT-YYYYMMDD-XXXXXXXX`), full name, date of birth, gender, phone, email, address, blood group and optional paired emergency contact. | M |
| FR-PAT-02 | Validate plausible date of birth (not future, age ≤ 130) on the server. | S |
| FR-PAT-03 | List patients with search (name, ID, phone), status filter (active, admitted, discharged, archived), gender filter, sorting and pagination; default excludes archived. | M |
| FR-PAT-04 | View a detailed patient profile with tabs for Overview, Appointments, Admissions, Operations and Billing history. | M |
| FR-PAT-05 | Update patient demographics; audit changes. | M |
| FR-PAT-06 | Archive patients safely; refuse when an active admission, upcoming appointment, scheduled operation or unpaid invoice exists; preserve history; allow restore. | M |
| FR-PAT-07 | Never cascade-delete medical or financial history through patient deletion/archival. | M |

### 4.7 Appointments

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-APT-01 | Book appointments selecting patient (searchable dropdown), doctor, date, start time, duration (15/30/45/60/90/120 min), reason and notes. | M |
| FR-APT-02 | Allow bookings only for future date/time within clinic hours 08:00–20:00; reject past slots and out-of-hours slots (`422`). | M |
| FR-APT-03 | Refuse booking when the doctor is archived/on leave/unavailable (`409`). | M |
| FR-APT-04 | Refuse overlapping scheduled appointments for the same doctor with `409 DOCTOR_SCHEDULE_CONFLICT`. | M |
| FR-APT-05 | Refuse overlapping scheduled appointments for the same patient with `409 PATIENT_SCHEDULE_CONFLICT`. | M |
| FR-APT-06 | Refuse appointment overlap with the doctor's or patient's scheduled operations (`409 DOCTOR_SCHEDULE_CONFLICT` / `PATIENT_SCHEDULE_CONFLICT`). | M |
| FR-APT-07 | Provide calendar view (month navigation, events per day, selected-day panel) and list view (sortable/filterable/paginated table). | M |
| FR-APT-08 | Filter by department, doctor, status, date range, and search. | M |
| FR-APT-09 | Reschedule/edit scheduled appointments with the same validation and conflict checks (excluding itself). | M |
| FR-APT-10 | Mark scheduled appointments completed, cancelled or no-show; these states are terminal. Log and notify where appropriate. | M |

### 4.8 Cabins

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-CAB-01 | Create cabins with unique cabin number, floor (0–100), type (General, VIP, ICU), daily rate (non-negative), status (available/maintenance at creation) and notes. | M |
| FR-CAB-02 | Present a visual occupancy grid grouped by floor with occupancy summary (rate, counts by status and type). | M |
| FR-CAB-03 | Filter by search, floor, type and status. | S |
| FR-CAB-04 | Update a non-occupied cabin; refuse editing occupied cabins (`409 CABIN_OCCUPIED`). | M |
| FR-CAB-05 | Toggle non-occupied cabins between available and maintenance. | M |
| FR-CAB-06 | Delete only cabins with no admission history and not occupied; refuse with `409 CABIN_HAS_HISTORY` otherwise. | M |

### 4.9 Admissions and Discharge

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-ADM-01 | Admit a non-archived, not-already-admitted patient into an available cabin with an available attending doctor, reason, optional expected discharge date (not in the past) and notes. | M |
| FR-ADM-02 | Admission runs in one transaction: create admission, set cabin to occupied, set patient to admitted, write audit log and notifications. | M |
| FR-ADM-03 | Prevent double allocation of the same cabin under concurrent requests using row locks; the losing request receives `409 CABIN_OCCUPIED`. | M |
| FR-ADM-04 | Refuse admitting the same patient to a second cabin (`409 PATIENT_ALREADY_ADMITTED`), a maintenance cabin (`409 CABIN_UNAVAILABLE`), or assigning an unavailable doctor. | M |
| FR-ADM-05 | Discharge an admitted patient with optional discharge summary; atomically mark stay discharged, set `discharged_at`, release cabin to available and set patient to discharged. | M |
| FR-ADM-06 | Refuse discharging an already discharged stay (`409 ADMISSION_ALREADY_DISCHARGED`). | M |
| FR-ADM-07 | List admissions with status tabs, search, sorting, pagination and access to an admission detail drawer. | M |

### 4.10 Operations

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-OP-01 | Schedule an operation with patient, available surgeon, operation name, future date, start time, duration (30–480 min in 15-minute increments), cost (non-negative) and notes. | M |
| FR-OP-02 | Enforce theatre hours 07:00–22:00 and future slots. | S |
| FR-OP-03 | Prevent overlaps with the surgeon's **and** patient's scheduled operations and scheduled appointments (`409 DOCTOR_SCHEDULE_CONFLICT` / `PATIENT_SCHEDULE_CONFLICT`). | M |
| FR-OP-04 | Edit/reschedule a scheduled operation with the same checks. | M |
| FR-OP-05 | Mark scheduled operations completed or cancelled; states are terminal. | M |
| FR-OP-06 | Provide Upcoming, Completed, Cancelled and All views with summary cards, search, surgeon and date-range filters, sorting and pagination. | M |

### 4.11 Billing and Invoices

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-BILL-01 | Create invoices for a non-archived patient with due date (today or later), notes, optional manual charge lines (category: cabin, operation, additional service; description; integer quantity ≥ 1; non-negative unit price) and optional link to a discharged admission of that patient. | M |
| FR-BILL-02 | For a linked discharged admission, automatically calculate the cabin charge using every started calendar day inclusively (minimum 1 day) × the cabin's daily rate. | M |
| FR-BILL-03 | Optionally add completed operations performed for the patient during the admission stay dates as operation charge lines. | M |
| FR-BILL-04 | Refuse linking an admission that belongs to another patient, is still admitted, or already has an invoice (`409 ADMISSION_ALREADY_INVOICED`). Enforce one invoice per admission at the database level with a unique constraint. | M |
| FR-BILL-05 | Reject negative charges, zero/empty invoices and totals that are not greater than zero (`422`). | M |
| FR-BILL-06 | Perform all financial arithmetic with exact fixed-precision (integer cents / `BigInt`; stored as `DECIMAL(12,2)`), never floating-point. | M |
| FR-BILL-07 | Edit unpaid invoices (due date not before issue date, notes, complete replacement of charge lines). Refuse editing paid invoices (`409`). | M |
| FR-BILL-08 | Mark an unpaid invoice paid in full with payment method and optional reference; append a payment record and set paid timestamp. Refuse repeated payment (`409 INVOICE_ALREADY_PAID`). | M |
| FR-BILL-09 | Delete only unpaid invoices; paid invoices are permanent (`409 INVOICE_PAID_CANNOT_DELETE`). | M |
| FR-BILL-10 | List invoices with search, status filter (unpaid, paid, overdue), issued date range, sorting, pagination and a financial summary (total billed, collected, outstanding, unpaid count, overdue count). | M |
| FR-BILL-11 | Display payment history (per invoice and a paginated payments tab with search and method filter). | M |
| FR-BILL-12 | Generate a clean printable A4 invoice sheet with hospital letterhead, patient details, admission reference, itemised lines, totals, payment history and notes. | S |
| FR-BILL-13 | Dashboard collected revenue = payments received in range; outstanding = all-time unpaid balances. | M |

### 4.12 Audit Logs, Notifications and Search

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-AUD-01 | Record audit entries for successful login, logout, registration, approval/rejection, blocking/unblocking, doctor/department/cabin/patient creation and changes, archival/restoration, appointment creation and outcome, admissions and discharges, operation scheduling and outcomes, invoice creation/update/payment/deletion, password/profile changes and admin bootstrap. | M |
| FR-AUD-02 | Each audit entry stores responsible user (nullable for system/anonymous events), action, resource type, resource identifier, description, IP address and timestamp. | M |
| FR-AUD-03 | Administrators can view, search (description, action, resource id, user) and filter (action, resource type, date range) audit logs with pagination and filter facets. Staff receive `403`. | M |
| FR-NOT-01 | Create real, user-targeted notifications for account requests, approvals/rejections, admissions/discharges, bookings/cancellations, operations, invoice creation/payment, doctor and patient registration. | S |
| FR-NOT-02 | Users can list their latest notifications, see unread count, mark one read and mark all read; users cannot read or change others' notifications (`404`). | S |
| FR-SRCH-01 | Global search returns up to five matching active patients, doctors, invoices and cabins, with deep links into the corresponding page. | S |

### 4.13 Profile and Settings

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-PROF-01 | A signed-in user can view their account identity, role, status, member-since and last sign-in. | S |
| FR-PROF-02 | A user can update their own full name and email (uniqueness enforced) and change password. | M |

---

## 5. Non-Functional Requirements

### 5.1 Security

| ID | Requirement |
| --- | --- |
| NFR-SEC-01 | All passwords hashed with bcrypt (cost 12 default); hashes never serialised. |
| NFR-SEC-02 | JWT access tokens expire in 15 minutes by default; refresh tokens in 7 days; secrets ≥ 32 characters and independent; production refuses weak/missing secrets. |
| NFR-SEC-03 | Server-side revocation (`revoked_tokens`) for logout and rotation; `token_version` invalidates all sessions on password change/blocking. |
| NFR-SEC-04 | All SQL uses parameterised queries; sort columns use fixed whitelists; LIKE wildcards escaped. |
| NFR-SEC-05 | Server validates every request body/query with Zod; strict object schemas reject unknown fields (mass-assignment protection). |
| NFR-SEC-06 | Helmet security headers, x-powered-by disabled, CORS restricted to `CLIENT_URL`, JSON body limit 1 MB. |
| NFR-SEC-07 | Login, registration and broad API rate limits with consistent `429` responses. |
| NFR-SEC-08 | Unexpected errors log server-side and return generic `500`; stack traces/SQL are never exposed. |
| NFR-SEC-09 | Refresh cookie is `HttpOnly`, `SameSite=Strict`, scoped to `/api/auth`, `Secure` in production; cookie endpoints require custom header + allowed Origin. |
| NFR-SEC-10 | Blocked accounts are rejected on the very next request; role comes from the current database record. |
| NFR-SEC-11 | No secrets committed; `.env.example` placeholders only. |

### 5.2 Data Integrity and Reliability

| ID | Requirement |
| --- | --- |
| NFR-DATA-01 | InnoDB with foreign keys, unique constraints, check constraints and indexes. |
| NFR-DATA-02 | Admissions, discharges, invoice creation/payment and scheduling mutations execute inside transactions; multi-table audit/notification writes share the same transaction. |
| NFR-DATA-03 | Concurrent admission requests for one cabin result in exactly one success; concurrent scheduling uses MySQL named locks held until commit. |
| NFR-DATA-04 | Money is stored as `DECIMAL(12,2)` and calculated in integer cents; quantitative invariants (quantity > 0, price ≥ 0, time end > start) enforced by DB checks and validators. |
| NFR-DATA-05 | 3NF schema; derived totals, balances, ages and occupancy rates are computed rather than duplicated. |
| NFR-DATA-06 | Safe deletion policies preserve historical clinical/financial data. |
| NFR-REL-01 | Database initialization is deterministic and repeatable; seed dates are relative so demos stay current. |
| NFR-REL-02 | Frontend shows retryable error states; React Query retries once; Axios refresh interceptor retries one failed 401 after refresh. |
| NFR-REL-03 | Backend fails fast at startup if MySQL is unreachable; graceful shutdown closes HTTP server and pool. |

### 5.3 Usability and Accessibility

| ID | Requirement |
| --- | --- |
| NFR-UX-01 | Every page uses a layout suited to its content (calendar, occupancy grid, profile tabs, financial summary/table, approval queue, audit ledger). |
| NFR-UX-02 | Loading skeletons, empty states, error messages and success feedback exist for all data views and mutations. |
| NFR-UX-03 | Destructive/status-changing actions require confirmation and clearly explain consequences. |
| NFR-UX-04 | Typography: Inter for UI, Manrope for headings; body ≥ 13 px, table body ≥ 13.5 px; readable contrast on navy/white/soft status chips. |
| NFR-UX-05 | Keyboard-operable navigation, calendar cells, dialogs and menus; visible focus rings; labelled icon buttons; dialogs/drawers close on Escape. |
| NFR-UX-06 | Motion is subtle (150–250 ms); `prefers-reduced-motion` disables page/modal/toast/chart animations. |
| NFR-UX-07 | No decorative non-functional buttons, no fake content, no excessive gradients/glassmorphism/emojis. |

### 5.4 Compatibility and Responsiveness

| ID | Requirement |
| --- | --- |
| NFR-COMP-01 | Minimum desktop width 1280 px fully usable; verified at 1440 px and 1280 px; tablet (820 px) and mobile (390 px) layouts supported with mobile drawer and scrollable tables/calendar. |
| NFR-COMP-02 | No horizontal page overflow at tested widths (verified across 15 routes × 4 widths). |
| NFR-COMP-03 | Latest two stable versions of Chrome, Edge, Firefox, Safari (Chromium verified; standards-based CSS/JS used). |
| NFR-COMP-04 | Local fonts only; no external network dependency for rendering. |

### 5.5 Performance

| ID | Requirement |
| --- | --- |
| NFR-PERF-01 | Route-level code splitting; initial authenticated shell loads lazily per page. |
| NFR-PERF-02 | Debounced live search (300 ms UI filters, 250 ms autocomplete/global search); server pagination on all list endpoints. |
| NFR-PERF-03 | Dashboard aggregate queries run in parallel; typical seeded dashboard response is well under 500 ms locally. |
| NFR-PERF-04 | Connection pool (12 dev, 5 test) prevents connection exhaustion. |

### 5.6 Maintainability and Testability

| ID | Requirement |
| --- | --- |
| NFR-MAINT-01 | Clear layers: routes → controllers → services → repositories; frontend pages/features/components/services/contexts/theme. |
| NFR-MAINT-02 | TypeScript strict mode on both projects; shared DTO interfaces; consistent API envelopes and error codes. |
| NFR-MAINT-03 | Repeatable installs via lockfiles; `.env.example`; documented scripts. |
| NFR-TEST-01 | ≥ 5 automated unit tests (delivered: 41) and ≥ 15 functional cases (delivered: 27) against an isolated test database. |
| NFR-TEST-02 | Measured outcomes recorded accurately in Test Report; bugs fixed and documented. |

---

## 6. Use Case Modelling

### 6.1 Use Case Diagram

Sources: custom vector diagram [`docs/diagrams/use-case-diagram.svg`](diagrams/use-case-diagram.svg) / rendered PNG below; equivalent Mermaid source in [`docs/diagrams/use-case-diagram.mmd`](diagrams/use-case-diagram.mmd)

```mermaid
flowchart LR
    Staff["Hospital Staff"]
    Admin["System Administrator"]

    subgraph SYS["Medora HMS"]
        direction TB
        UC01(["Sign in / refresh session"])
        UC02(["Register staff account"])
        UC03(["Manage doctors & availability"])
        UC04(["Manage departments"])
        UC05(["Register & manage patients"])
        UC06(["Book / reschedule appointment"])
        UC07(["Mark appointment outcome"])
        UC08(["Admit patient to cabin"])
        UC09(["Discharge patient"])
        UC10(["Schedule / complete operation"])
        UC11(["Create & edit invoice"])
        UC12(["Record payment & print invoice"])
        UC13(["Approve / reject registration"])
        UC14(["Block / unblock accounts"])
        UC15(["Review audit log"])
        UC16(["Update own profile & password"])
        UC17(["Search & filter hospital records"])
    end

    Staff --> UC01
    Staff --> UC02
    Staff --> UC03
    Staff --> UC04
    Staff --> UC05
    Staff --> UC06
    Staff --> UC07
    Staff --> UC08
    Staff --> UC09
    Staff --> UC10
    Staff --> UC11
    Staff --> UC12
    Staff --> UC16
    Staff --> UC17

    Admin --> UC01
    Admin --> UC03
    Admin --> UC04
    Admin --> UC05
    Admin --> UC06
    Admin --> UC08
    Admin --> UC09
    Admin --> UC10
    Admin --> UC11
    Admin --> UC12
    Admin --> UC13
    Admin --> UC14
    Admin --> UC15
    Admin --> UC16
    Admin --> UC17

    UC08 -. "includes" .-> UC18(["Validate cabin availability & prevent double allocation"])
    UC06 -. "includes" .-> UC19(["Detect doctor & patient slot conflicts"])
    UC11 -. "extends" .-> UC20(["Auto-calculate cabin & operation charges"])
    UC12 -. "includes" .-> UC21(["Append payment & protect paid invoice"])
    UC13 -. "includes" .-> UC22(["Write audit log entry"])
    UC14 -. "includes" .-> UC22
```

![Use case diagram](diagrams/use-case-diagram.png)

### 6.2 Use Case Specifications

#### UC-06 — Book Appointment

| Field | Specification |
| --- | --- |
| **Use case ID / name** | UC-06 Book Appointment |
| **Primary actor** | Hospital Staff (or Administrator) |
| **Stakeholders & interests** | Staff: quickly secure a conflict-free slot. Doctor/patient: no overlapping commitments. Hospital: accurate schedule and audit trail. |
| **Preconditions** | Actor is authenticated and active; at least one non-archived available doctor and one non-archived patient exist; target slot is in the future. |
| **Trigger** | Actor selects **Book appointment** from Appointments, Dashboard or a patient profile. |
| **Main success scenario** | 1. System shows booking drawer with searchable patient selector and available doctors. 2. Actor selects the patient (type-ahead search) and doctor, date, start time, duration and enters a reason. 3. System shows estimated end time and submits to `POST /api/appointments`. 4. Server validates fields, future slot and clinic hours (08:00–20:00). 5. Server acquires advisory locks for doctor+date and patient+date, checks doctor availability and overlaps with scheduled appointments and operations for both doctor and patient. 6. Server inserts the appointment, writes an audit entry and notifies other active users in the same transaction/logic, commits and returns `201` with the appointment (including generated `APT-…` code and derived department). 7. UI shows success toast, refreshes queries and highlights the new appointment in calendar/list. |
| **Extensions / alternative flows** | 2a. Doctor on leave/unavailable or archived → `409 DOCTOR_UNAVAILABLE` / `DOCTOR_ARCHIVED`; message explains. 4a. Past slot or out-of-hours → `422` field message. 5a. Doctor slot clash → `409 DOCTOR_SCHEDULE_CONFLICT` naming the conflicting appointment/operation and times. 5b. Patient clash → `409 PATIENT_SCHEDULE_CONFLICT`. 5c. Concurrent booking lock timeout → `409 SLOT_BUSY`. 6a. Database failure → transaction rolls back; generic error shown. |
| **Postconditions** | Appointment exists with status `scheduled`; audit and notifications committed; UI reflects the new appointment. |
| **Special requirements** | Conflict checks must include operations and be race-safe; advisory locks released after commit/rollback. |
| **Frequency** | High (daily operational workflow). |

#### UC-08/09 — Admit and Discharge Patient

| Field | Specification |
| --- | --- |
| **Use case ID / name** | UC-08 Admit Patient (includes UC-09 Discharge Patient as the balancing operation) |
| **Primary actor** | Hospital Staff / Administrator |
| **Stakeholders & interests** | Patient: safe, accurate bed allocation. Staff: real-time occupancy. Billing: stay dates and cabin rate must be reliable. |
| **Preconditions** | Actor authenticated; patient exists and is not archived or already admitted; an available cabin exists; an available attending doctor exists. |
| **Trigger** | Actor selects **Admit patient** from Admissions, Dashboard, Cabins or Patient profile. |
| **Main success scenario** | 1. System lists available cabins and available doctors. 2. Actor selects patient, cabin, attending doctor, optional expected discharge date, reason and notes. 3. Server validates inputs inside a transaction: locks patient row then cabin row `FOR UPDATE`; checks patient not archived/already admitted; checks cabin status `available`; checks doctor active/available. 4. Server creates admission (`ADM-…`), updates cabin → `occupied`, patient → `admitted`, writes audit + notifications and commits. 5. UI confirms with admission code and refreshes cabin/patient/admission views. **Discharge:** actor opens discharge dialog for an admitted stay, reviews details and billable-day estimate, optionally enters discharge summary; server locks patient → cabin → admission in the same order, marks stay discharged with `discharged_at=NOW()`, releases cabin → `available`, sets patient → `discharged`, audits, notifies and commits. |
| **Extensions / alternative flows** | 2a. No available cabin → UI disables confirmation and shows warning. 3a. Patient already admitted → `409 PATIENT_ALREADY_ADMITTED`. 3b. Cabin occupied/unavailable → `409 CABIN_OCCUPIED`/`CABIN_UNAVAILABLE` (also for the losing request of two concurrent admissions). 3c. Doctor unavailable → `409 DOCTOR_UNAVAILABLE`. Discharge of an already discharged stay → `409 ADMISSION_ALREADY_DISCHARGED`. |
| **Postconditions** | Admission status and linked cabin/patient statuses are consistent; room and patient locks released; audit trail contains both actions. |
| **Special requirements** | DB transaction with row locks; lock acquisition order patient → cabin (→ admission for discharge) prevents deadlocks; test FT-20 verifies concurrent double-allocation prevention. |
| **Frequency** | Medium–high. |

#### UC-11/12 — Bill a Discharged Stay and Record Payment

| Field | Specification |
| --- | --- |
| **Use case ID / name** | UC-11 Create Invoice (auto-charges) / UC-12 Record Payment & Print Invoice |
| **Primary actor** | Hospital Staff / Administrator |
| **Stakeholders & interests** | Finance: accurate itemised charges, no duplicate billing, immutable paid records. Patient: clear invoice and payment history. |
| **Preconditions** | Actor authenticated; patient exists and is not archived; for automatic charges, the selected admission is discharged, belongs to the patient and has no existing invoice. |
| **Trigger** | Actor selects **Create invoice** (Billing, Dashboard, patient profile) or **Mark as paid / Print** in invoice details. |
| **Main success scenario** | 1. Actor chooses patient; system queries unbilled discharged admissions for that patient. 2. Actor optionally links an admission, chooses which automatic charges to include (cabin default on; completed stay operations optional), sets due date and adds custom charge lines. 3. Server validates due date ≥ today, item fields and positive totals with exact cents. 4. Server locks the admission row, verifies ownership/status/no existing invoice, computes billable stay days inclusively (min 1), adds cabin line and completed operations within stay dates, inserts invoice + items, writes audit + notifications and commits. 5. UI opens invoice detail showing itemised table, totals and balance. 6. To pay, actor selects **Mark as paid**, chooses method and optional reference. 7. Server locks invoice row, sums items exactly, inserts `invoice_payments` row, sets invoice `paid` + `paid_at`, audits, notifies and commits. 8. UI shows paid status, payment history and allows printing the invoice sheet. |
| **Extensions / alternative flows** | 2a. Admission already invoiced → `409 ADMISSION_ALREADY_INVOICED`. 2b. Admission still admitted → `409 ADMISSION_NOT_DISCHARGED`. 3a. Negative price, non-positive quantity, empty invoice or zero total → `422`. 5a. Unpaid invoice can be edited (`PUT /invoices/:id`) replacing lines with exact recalculation; paid invoice edit/delete/pay-again → `409`. |
| **Postconditions** | Invoice and items persisted with exact totals; payment history append-only; paid invoices immutable; audit entries written. |
| **Special requirements** | Integer-cent arithmetic; `DECIMAL(12,2)`; ONE invoice per admission enforced by row lock + UNIQUE `admission_id`; payment table unique per invoice. |
| **Frequency** | High at discharge and outpatient billing. |

#### UC-13/14 — Review and Control Accounts

| Field | Specification |
| --- | --- |
| **Use case ID / name** | UC-13 Approve/Reject Registration; UC-14 Block/Unblock Account |
| **Primary actor** | System Administrator |
| **Stakeholders & interests** | Applicants: timely, fair access decisions. Hospital: only authorised staff access data; blocked users lose access immediately. |
| **Preconditions** | Actor is an active administrator; target account exists with an appropriate status. |
| **Trigger** | Administrator opens **Staff & access** and acts on the pending queue or accounts table. |
| **Main success scenario** | 1. Administrator reviews pending request details (name, email, requested time). 2. Approval activates the account (`status=active`, approver and timestamp recorded), audits and sends an in-app notification; the applicant can now sign in as staff. 3. For an active account, administrator chooses **Block**; system confirms consequences, sets status `blocked`, increments `token_version` (invalidating every existing token), audits and returns. 4. Unblock sets status back to `active`; old tokens remain invalid because `token_version` stays incremented; user signs in again. |
| **Extensions / alternative flows** | Non-pending approval/rejection → `409 USER_NOT_PENDING`. Self-block → `409 CANNOT_BLOCK_SELF`. Self-role change → `409 CANNOT_CHANGE_OWN_ROLE`. Blocking/demoting the final active administrator is refused (defensive server guard). Staff calling admin endpoints → `403 INSUFFICIENT_ROLE`. |
| **Postconditions** | Account status consistent; audit entries for approval/rejection/block/unblock; sessions revoked on block. |
| **Special requirements** | Server-side admin role check; blocked user's previously issued JWT refused on the next request. |

---

## 7. Data Requirements (Summary)

The full physical schema is in `database/schema.sql` and normalisation analysis is in `docs/System_Design.md`. Principal entities:

- **users** (accounts, role, status, `token_version`, approver)
- **departments** → **doctors** → appointments / admissions / operations
- **patients** → appointments / admissions / operations / invoices
- **cabins** → admissions
- **invoices** → invoice_items and invoice_payments
- **activity_logs**, **revoked_tokens**, **notifications**

All relationships are enforced by InnoDB foreign keys with `RESTRICT`/`SET NULL` behaviour chosen to preserve history. No real patient data is included; `database/seed.sql` is fictional.

---

## 8. Constraints and Academic Requirements Traceability

| Course requirement | Implementation evidence |
| --- | --- |
| Independent frontend & backend | `frontend/` (Vite :5173) and `backend/` (Express :4000), separate `package.json` and lockfiles |
| RESTful JSON APIs, ≥ 12 documented endpoints | 68 operations across 45 paths under `/api`, documented in `openapi.yaml` and Swagger UI |
| JWT auth + bcrypt + registration/login/logout | `authService`, `middleware/auth.ts`, `utils/jwt.ts`, `utils/password.ts`; FT-01…FT-10 |
| ≥ 2 roles with server-side RBAC | `staff`, `admin`; `requireRole('admin')`; FT-07, FT-08 |
| ≥ 3 CRUD modules | Doctors, departments, patients, cabins, appointments, operations, invoices, users |
| ≥ 5 functional pages | 15+ pages including Login, Register, Dashboard, Appointments, Doctors, Doctor profile, Patients, Patient profile, Cabins, Admissions, Operations, Billing, Departments, Staff & access, Audit log, Profile, Print invoice |
| ≥ 5 related tables with FKs, 3NF | 14 InnoDB tables, all relationships via FKs; normalisation analysis in System Design |
| Search & filtering | Every list module + global search + audit log filters |
| Loading states & error messages | Skeletons, EmptyState, ErrorState, toasts, form field/server errors |
| Responsive UI ≥ 1280 px | Verified at 1440/1280/820/390 px with no overflow |
| ≥ 15 functional tests, ≥ 5 unit tests | 27 functional tests + 41 unit tests = 68 passing (Test Report) |
| Git version control | Chronological commits; second-member contribution requirement documented honestly in README |
| English documentation | README, SRS, System Design, Test Report, Presentation Outline, OpenAPI, editable DOCX/PPTX |
| Working live demo | Seeded relative-date database + 10-minute demonstration script |

---

## 9. Glossary

| Term | Meaning |
| --- | --- |
| **Admission** | An inpatient stay linking a patient, cabin and attending doctor from admission until discharge. |
| **Archive** | Soft-removal of a doctor or patient record that hides it from active workflows while preserving all history; reversible. |
| **Audit log** | Append-only record of significant system actions with actor, action, resource, timestamp and IP. |
| **Billable day** | A started calendar day in a cabin stay; both admission and discharge dates count, minimum one day. |
| **Cabin** | An inpatient room/bed unit classified as General, VIP, or ICU with a daily rate. |
| **Conflict** | An overlapping scheduled time interval for the same doctor or patient, or a busy/occupied resource. |
| **JWT / jti** | JSON Web Token and its unique token identifier used for revocation tracking. |
| **Overdue invoice** | An unpaid invoice whose due date is before today. |
| **Refresh token rotation** | Issuing a new refresh token on each refresh and revoking the previous one to limit replay. |
| **RBAC** | Role-Based Access Control: permissions attached to `staff` and `admin` roles and enforced server-side. |
| **Revoked token** | A token whose `jti` is stored in `revoked_tokens` and can no longer be used. |
| **Token version** | Integer on `users`; embedded in tokens and incremented on block/password change to invalidate all issued tokens. |
