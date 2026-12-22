# System Design and Development Report — Medora HMS

**Version:** 1.0  
**Date:** 21 December 2026  
**Related documents:** [`SRS.md`](SRS.md) · [`Test_Report.md`](Test_Report.md) · [`README.md`](../README.md) · [`openapi.yaml`](../backend/openapi.yaml)

---

## 1. System Architecture

### 1.1 Three-Tier Architecture Diagram

Source: [`docs/diagrams/architecture.mmd`](diagrams/architecture.mmd)

```mermaid
flowchart TB
    subgraph CLIENT["Client — Web Browser (desktop, tablet, mobile)"]
        direction LR
        UI["React 18 + TypeScript SPA<br/>Vite · React Router · Material UI custom theme"]
        STATE["TanStack Query server-state cache<br/>React Hook Form + Zod · Axios"]
        UI <--> STATE
    end

    subgraph FRONTEND["Frontend application :5173"]
        ROUTES["Route guards & lazy pages"]
        AUTHCTX["AuthContext — access token in memory only"]
        ROUTES --- AUTHCTX
    end

    subgraph API["Backend REST API :4000 — Express + TypeScript"]
        direction TB
        MW["Middleware<br/>Helmet · CORS · rate limits · JWT auth · RBAC · Zod validation"]
        RT["Routes /api/*"]
        CTRL["Controllers (HTTP mapping)"]
        SVC["Services (business rules, transactions, audit, notifications)"]
        REPO["Repositories (parameterised MySQL queries)"]
        MW --> RT --> CTRL --> SVC --> REPO
    end

    subgraph DATA["Data & Documentation"]
        MYSQL[("MySQL 8.4 · InnoDB<br/>14 tables · FKs · indexes · row locks")]
        SWAGGER["Swagger UI<br/>/api/docs · 68 operations"]
    end

    STATE -- "HTTPS JSON + Bearer access token<br/>HttpOnly refresh cookie" --> MW
    REPO --> MYSQL
    API --- SWAGGER

    style CLIENT fill:#eef4fb,stroke:#16324F,color:#162337
    style FRONTEND fill:#f1faf9,stroke:#0D9488,color:#162337
    style API fill:#fff8ec,stroke:#D97706,color:#162337
    style DATA fill:#f8fafc,stroke:#64748B,color:#162337
```

![Three-tier architecture diagram](diagrams/architecture.png)

### 1.2 Architecture Explanation

Medora HMS is split into two independently installable, runnable and deployable applications plus a relational database.

**Presentation tier — React SPA (`frontend/`)**

- Vite serves the SPA on port 5173 and proxies `/api` to the backend during development, keeping cookies same-origin while preserving application independence. In production the SPA is a static bundle and calls the API via `VITE_API_URL`.
- React Router 6 defines public auth routes and protected routes. `RequireAuth` redirects unauthenticated visitors to `/login`, preserving the intended destination; `RequireAdmin` hides `/admin/*` from staff (the API enforces authorisation independently).
- Pages are lazily loaded with `React.lazy`; Vite splits the dashboard (Recharts) and each page into separate chunks.
- Server state is owned by **TanStack Query**: query keys are structured per module (e.g. `['doctors', params]`, `['appointment', id]`), lists use `placeholderData: keepPreviousData` for flicker-free pagination, queries retry once and refetch on window focus, and mutations call `invalidateQueries()` so dashboard figures and lists reflect new records. Notification mark-read uses a safe optimistic update with rollback.
- Form state is owned by **React Hook Form** with **Zod** resolvers; server `422` field details are mapped back onto the corresponding inputs, and business `409/400` messages are shown in a form-level alert.
- `AuthContext` keeps the access token only in module memory and the current user in React state. Axios interceptors attach the Bearer token and transparently attempt a single refresh-and-retry on `401`.

**Application tier — Express REST API (`backend/`)**

| Layer | Directory | Responsibility |
| --- | --- | --- |
| Routes | `src/routes/` | Map HTTP verbs and paths to controllers; apply middleware (auth, RBAC, validation, rate limits) |
| Controllers | `src/controllers/` | Parse requests, call services, shape HTTP responses with the consistent envelope |
| Services | `src/services/` | Business rules, transactions, concurrency control, audit and notification fan-out |
| Repositories | `src/repositories/` | All SQL, parameter binding, row→DTO aliases, row locks |
| Middleware | `src/middleware/` | Authentication, RBAC, Zod validation, login/registration/API rate limits, cookie-client verification, central error handling |
| Config & utils | `src/config/`, `src/utils/` | Environment validation, MySQL pool, OpenAPI loader, `AppError`, fixed-precision money, schedule helpers, JWT, bcrypt, codes |
| Docs | `openapi.yaml` | Complete OpenAPI 3.0.3 contract served at `/api/docs` |

Controllers remain thin. For example, `POST /api/admissions` validates input in middleware, delegates to `admissionService.admitPatient`, and returns `201` with the enriched admission. The service acquires row locks, enforces business rules, writes audit/notifications and returns data; the repository owns SQL. This keeps business rules testable and SQL isolated.

**Data tier — MySQL 8 (`database/`)**

- InnoDB tables with foreign keys, unique constraints, check constraints, composite indexes and transactions.
- Business identifiers (`PT-…`, `DOC-…`, `ADM-…`, `APT-…`, `OP-…`, `INV-…`) are unique, human-readable and generated with cryptographically strong random bytes.
- All date/datetime values are returned as strings (`dateStrings: true`) and DECIMAL values as strings (`decimalNumbers: false`) to avoid JS timezone and floating-point issues.

### 1.3 Request Lifecycle

1. React component calls a typed service function → Axios request (`withCredentials: true`, `X-Requested-With: medora-web`, `Authorization: Bearer …`).
2. Helmet and CORS middleware run; JSON body parsed (1 MB limit); API rate limiter applies.
3. Route-level middleware: `authenticate` verifies JWT, checks `revoked_tokens`, loads the user, validates status and `token_version`, attaches `req.auth`; `requireRole` applies to admin routes; `validateBody`/`validateQuery` parses with Zod (unknown fields rejected).
4. Controller calls service; service performs rules and transactions through repositories.
5. Service/controller returns `{ success: true, data, meta? }`; known failures throw `AppError(status, code, message, details?)`.
6. Central error handler serialises `AppError`, Zod, malformed JSON, MySQL integrity/locking errors to the standard error envelope; unexpected errors are logged and returned as generic 500.
7. Axios passes errors to TanStack Query; UI shows form-level/field errors, toasts or retryable error states. On `401` (non-auth endpoint) Axios calls refresh once and retries.

### 1.4 Key Architecture Decisions

| Decision | Rationale |
| --- | --- |
| Access token in memory + refresh cookie | Mitigates XSS token theft from `localStorage`; refresh cookie is unreadable by JavaScript and restricted to `/api/auth`. |
| Access + refresh token rotation with `revoked_tokens` | Enables secure logout and replay detection while keeping access tokens short-lived. |
| `users.token_version` | Instantly invalidates every token for an account on block or password change without scanning token tables. |
| Per-request DB account check | Guarantees blocked users cannot continue with a previously issued JWT and role changes take effect immediately. |
| Named advisory locks for scheduling | Prevents concurrent requests from both passing overlap checks before either commits; held until commit/rollback. |
| Row locks (`SELECT … FOR UPDATE`) for cabins/invoices | Serialises allocation of the same cabin and invoice generation/payment/delivery on the same records. |
| `DECIMAL(12,2)` + BigInt cents | Avoids floating-point financial errors; helper functions are unit-tested. |
| Derived totals not stored | Invoice totals, balances, occupancy rates and age are computed from source rows/items, keeping the schema normalized. |
| Soft archive for doctors/patients | Preserves clinical and financial history referenced by appointments, admissions, operations and invoices. |

---

## 2. Database Design

### 2.1 ER Diagram

Source: [`docs/diagrams/er-diagram.mmd`](diagrams/er-diagram.mmd)

```mermaid
erDiagram
    USERS {
        BIGINT id PK
        VARCHAR full_name
        VARCHAR email UK
        VARCHAR password_hash
        ENUM role "admin | staff"
        ENUM status "pending | active | blocked | rejected"
        INT token_version
        BIGINT approved_by FK
    }
    DEPARTMENTS {
        BIGINT id PK
        VARCHAR name UK
        VARCHAR code UK
        VARCHAR location
        VARCHAR phone
    }
    DOCTORS {
        BIGINT id PK
        VARCHAR doctor_code UK
        VARCHAR full_name
        VARCHAR license_number UK
        BIGINT department_id FK
        VARCHAR specialization
        ENUM availability_status
        DATE joined_date
        BOOLEAN is_archived
    }
    PATIENTS {
        BIGINT id PK
        VARCHAR patient_code UK
        VARCHAR full_name
        DATE date_of_birth
        ENUM gender
        VARCHAR phone
        ENUM blood_group
        ENUM status "active | admitted | discharged | archived"
        BIGINT created_by FK
    }
    CABINS {
        BIGINT id PK
        VARCHAR cabin_number UK
        INT floor
        ENUM cabin_type "general | vip | icu"
        DECIMAL_10_2 daily_rate
        ENUM status "available | occupied | maintenance"
    }
    APPOINTMENTS {
        BIGINT id PK
        VARCHAR appointment_code UK
        BIGINT patient_id FK
        BIGINT doctor_id FK
        BIGINT department_id FK
        DATE appointment_date
        TIME start_time
        TIME end_time
        ENUM status "scheduled | completed | cancelled | no_show"
        BIGINT created_by FK
    }
    ADMISSIONS {
        BIGINT id PK
        VARCHAR admission_code UK
        BIGINT patient_id FK
        BIGINT cabin_id FK
        BIGINT doctor_id FK
        DATETIME admitted_at
        DATETIME discharged_at
        ENUM status "admitted | discharged"
        BIGINT created_by FK
    }
    OPERATIONS {
        BIGINT id PK
        VARCHAR operation_code UK
        BIGINT patient_id FK
        BIGINT doctor_id FK
        VARCHAR operation_name
        DATE operation_date
        TIME start_time
        TIME end_time
        DECIMAL_12_2 cost
        ENUM status "scheduled | completed | cancelled"
        BIGINT created_by FK
    }
    INVOICES {
        BIGINT id PK
        VARCHAR invoice_number UK
        BIGINT patient_id FK
        BIGINT admission_id FK "UK - one invoice per admission"
        ENUM status "unpaid | paid"
        DATE issued_date
        DATE due_date
        DATETIME paid_at
        BIGINT created_by FK
    }
    INVOICE_ITEMS {
        BIGINT id PK
        BIGINT invoice_id FK
        ENUM category "cabin | operation | additional_service"
        VARCHAR description
        INT quantity
        DECIMAL_12_2 unit_price
        ENUM source_type "manual | admission | operation"
        BIGINT source_id "logical reference"
    }
    INVOICE_PAYMENTS {
        BIGINT id PK
        BIGINT invoice_id FK "UK"
        DECIMAL_12_2 amount
        ENUM payment_method
        VARCHAR reference
        BIGINT received_by FK
        DATETIME paid_at
    }
    ACTIVITY_LOGS {
        BIGINT id PK
        BIGINT user_id FK
        VARCHAR action
        VARCHAR resource_type
        VARCHAR resource_id
        VARCHAR description
        VARCHAR ip_address
        TIMESTAMP created_at
    }
    REVOKED_TOKENS {
        VARCHAR jti PK
        BIGINT user_id FK
        ENUM token_type "access | refresh"
        DATETIME expires_at
    }
    NOTIFICATIONS {
        BIGINT id PK
        BIGINT user_id FK
        VARCHAR type
        VARCHAR title
        VARCHAR message
        VARCHAR link
        BOOLEAN is_read
    }

    USERS ||--o{ USERS : "approves"
    USERS ||--o{ ACTIVITY_LOGS : "performs"
    USERS ||--o{ REVOKED_TOKENS : "owns"
    USERS ||--o{ NOTIFICATIONS : "receives"
    USERS ||--o{ PATIENTS : "registers"
    USERS ||--o{ APPOINTMENTS : "books"
    USERS ||--o{ ADMISSIONS : "records"
    USERS ||--o{ OPERATIONS : "schedules"
    USERS ||--o{ INVOICES : "issues"
    USERS ||--o{ INVOICE_PAYMENTS : "receives"

    DEPARTMENTS ||--o{ DOCTORS : "employs"
    DEPARTMENTS ||--o{ APPOINTMENTS : "classifies"
    DOCTORS ||--o{ APPOINTMENTS : "consultant"
    DOCTORS ||--o{ ADMISSIONS : "attends"
    DOCTORS ||--o{ OPERATIONS : "surgeon"

    PATIENTS ||--o{ APPOINTMENTS : "attends"
    PATIENTS ||--o{ ADMISSIONS : "undergoes"
    PATIENTS ||--o{ OPERATIONS : "undergoes"
    PATIENTS ||--o{ INVOICES : "is billed"

    CABINS ||--o{ ADMISSIONS : "accommodates"
    ADMISSIONS ||--o| INVOICES : "settled by"
    INVOICES ||--|{ INVOICE_ITEMS : "contains"
    INVOICES ||--o| INVOICE_PAYMENTS : "is paid by"
```

![Entity-Relationship diagram](diagrams/er-diagram.png)

> `invoice_items.source_id` is a logical reference to an admission or operation used to prevent duplicate auto-generated lines; it is intentionally not a foreign key because the column is polymorphic. All other relationships are physical InnoDB foreign keys.

### 2.2 Table Catalogue

| # | Table | Purpose | Selected constraints & indexes |
| --- | --- | --- | --- |
| 1 | `users` | Staff/admin accounts, approval, session version | `UNIQUE(email)`, `idx_users_status`, `idx_users_role_status`, self-FK `approved_by` |
| 2 | `departments` | Clinical departments | `UNIQUE(name)`, `UNIQUE(code)` |
| 3 | `doctors` | Clinician records | `UNIQUE(doctor_code)`, `UNIQUE(license_number)`, FK `department_id` RESTRICT, indexes on department/availability/name |
| 4 | `patients` | Patient demographics and current status | `UNIQUE(patient_code)`, indexes on name/phone/status/created_at |
| 5 | `cabins` | Inpatient rooms and rates | `UNIQUE(cabin_number)`, check daily rate ≥ 0, floor 0–100, indexes on status/floor/type |
| 6 | `appointments` | Outpatient bookings | FKs patient/doctor/department/creator RESTRICT/SET NULL, composite `(doctor_id, appointment_date, status, start_time, end_time)`; check `end_time > start_time` |
| 7 | `admissions` | Inpatient stays | FKs patient/cabin/doctor RESTRICT, check `discharged_at ≥ admitted_at`, indexes `(patient_id,status)`, `(cabin_id,status)`, admitted_at |
| 8 | `operations` | Surgical procedures | FKs patient/doctor, composite doctor/date/status index, check cost ≥ 0 and `end_time > start_time` |
| 9 | `invoices` | Invoice headers; totals derived from items/payments | `UNIQUE(invoice_number)`, **`UNIQUE(admission_id)`**, check `due_date ≥ issued_date`, indexes patient/status+due/issued |
| 10 | `invoice_items` | Itemised charge lines | FK invoice CASCADE, `UNIQUE(invoice_id, category, source_type, source_id)` to prevent duplicate auto lines, checks quantity > 0 and unit_price ≥ 0 |
| 11 | `invoice_payments` | Append-only payment history | `UNIQUE(invoice_id)`, FK invoice RESTRICT, FK receiver SET NULL, check amount > 0, index paid_at |
| 12 | `activity_logs` | Audit trail | FK user SET NULL, indexes user/action/resource/created_at |
| 13 | `revoked_tokens` | JWT revocation list | PK `jti`, FK user CASCADE, indexes user/expires_at |
| 14 | `notifications` | User-targeted real events | FK user CASCADE, index `(user_id, is_read, created_at)` |

`invoice_payments` and `notifications` are additions to the minimum required list, justified by the payment-history and notification-center requirements.

### 2.3 Normalization (3NF) Analysis

**First Normal Form (1NF)** — Every column stores a single atomic value: no repeating groups or comma-separated lists. Multi-valued facts are separated into rows: phone numbers are single attributes per entity (one phone per patient/doctor as a business rule); multiple invoice charges are rows in `invoice_items`; multiple payments are rows in `invoice_payments`; multiple notifications are rows in `notifications`.

**Second Normal Form (2NF)** — Every table has a single-column surrogate primary key `id` (or `jti` for `revoked_tokens`), so there are no non-key attributes partially dependent on part of a composite key. Natural identifiers (patient code, license number, email, invoice number) are implemented as `UNIQUE` alternate keys.

**Third Normal Form (3NF)** — No non-key attribute depends transitively on another non-key attribute:

- Department name/code exist only in `departments`; doctors and appointments store `department_id` and join when needed. (An appointment also stores `department_id` as a deliberate historical snapshot of the doctor's department at booking time; it does not store department name or location.)
- Doctor, patient, cabin, and user descriptive data are stored once in their own tables; appointments, admissions, operations and invoices reference them by FK. Queries join to produce names.
- **Derived values are not stored:** invoice subtotal/total is `SUM(quantity × unit_price)` from `invoice_items`; amount paid is `SUM(amount)` from `invoice_payments`; balance due is their difference; cabin occupancy summary is aggregated from `cabins.status`; patient age is computed from `date_of_birth`; operation end time is computed from start time + duration at write time and validated.
- Status columns (`patients.status`, `cabins.status`, `invoices.status`, `admissions.status`) represent current lifecycle state of their own entity, not duplicated attributes of another entity. They are maintained atomically inside the same transaction as the event that changes them (for example, admission updates admission + cabin + patient together).
- `activity_logs` records an immutable historical event snapshot (description text at the time of action). This is an intentional audit-record practice, not an update anomaly.
- `invoice_items.source_id` is a logical provenance reference, not a duplicated attribute from another table.
- `invoices.admission_id` is a nullable FK with a UNIQUE constraint enforcing the real-world rule "at most one invoice per admission".

**Normal forms achieved:** 1NF, 2NF, 3NF, and BCNF for all tables (every determinant is a candidate key).

### 2.4 Money, Dates and Naming Conventions

- All monetary columns use `DECIMAL(10,2)` (cabin daily rate) or `DECIMAL(12,2)` (operation cost, invoice items, payments). `SUM`/`CAST` results are returned as strings and never parsed to binary floating point for arithmetic.
- Tables: plural `snake_case`; columns: `snake_case`; foreign keys `<entity>_id`; primary keys `id`; timestamps `created_at`, `updated_at`; business codes `*_code` / `*_number`; booleans prefixed `is_` or `has_`.
- Engine `InnoDB`, charset `utf8mb4`, collation `utf8mb4_unicode_ci`.

### 2.5 Transactions, Locking and Safe Deletion

| Workflow | Transaction & concurrency mechanism | Failure handling |
| --- | --- | --- |
| Book/reschedule appointment; schedule/edit operation | Named advisory locks `medora:slot:doc:{doctorId}:{date}` then `medora:slot:pat:{patientId}:{date}` via `GET_LOCK(..., 5)` inside the transaction, held until after commit; overlap queries for both doctor and patient across appointments and operations | Lock timeout → `409 SLOT_BUSY`; overlap → `409 DOCTOR_SCHEDULE_CONFLICT` / `PATIENT_SCHEDULE_CONFLICT`; rollback and locks released in `finally` |
| Admit patient | `withTransaction`; lock patient row `FOR UPDATE`, then cabin row `FOR UPDATE`; verify patient not admitted/archived, cabin `available`, doctor available; insert admission; update cabin `occupied`; update patient `admitted`; audit + notifications | Losing concurrent request observes `occupied` after waiting and receives `409 CABIN_OCCUPIED`; all changes roll back |
| Discharge patient | Locks acquired in same order (patient, cabin, admission) to prevent deadlocks; mark admission discharged; cabin `available`; patient `discharged`; audit + notifications | Already discharged → `409 ADMISSION_ALREADY_DISCHARGED` |
| Create invoice | Lock linked admission row `FOR UPDATE`; verify discharged, same patient, no existing invoice; compute charges; insert header + items; audit + notifications | Duplicate blocked by row lock, service check and `UNIQUE(admission_id)` |
| Update invoice / pay invoice / delete invoice | Lock invoice row `FOR UPDATE`; check payable/editability; compute total from items; insert payment + update header atomically | Paid invoice edit/delete/pay-again → `409`; duplicate payment prevented by check + `UNIQUE(invoice_id)` |
| Account status changes | Lock target user row `FOR UPDATE`; count other active admins where needed; update status; increment `token_version` when blocking; audit | Self-block/self-role change/final admin → `409` |

Deletion policy:

- `doctors` and `patients` are **archived/restored**, never hard-deleted, preserving clinical and financial history.
- `departments` can be deleted only when unreferenced; foreign keys also enforce `RESTRICT`.
- `cabins` can be deleted only when not occupied and no admission references them; otherwise history is protected.
- `invoices` can be deleted only while unpaid (no payments); `invoice_items` cascade only with their unpaid invoice.
- `invoice_payments` use `ON DELETE RESTRICT` and `activity_logs`/creator references use `ON DELETE SET NULL` to preserve records even if an account were ever removed.

### 2.6 Indexing Strategy

- Composite indexes match frequent filter + sort paths: `appointments(doctor_id, appointment_date, status, start_time, end_time)`, `appointments(patient_id, appointment_date)`, `admissions(patient_id, status)`, `admissions(cabin_id, status)`, `operations(doctor_id, operation_date, status, start_time, end_time)`, `invoices(status, due_date)`, `notifications(user_id, is_read, created_at)`, `activity_logs(created_at)`.
- Unique indexes enforce natural keys and one-invoice-per-admission / one-payment-per-invoice invariants.

### 2.7 Seed Data Design

`database/seed.sql` is deterministic and uses expressions such as `DATE_SUB(CURDATE(), INTERVAL 4 DAY)` and `DATE_SUB(NOW(), INTERVAL 6 DAY)` so that any day the seed is loaded, the dashboard has today's appointments, upcoming operations, active admissions, recent registrations and payments in the last 7/30 days. All names, contacts (`.example` emails) and clinical details are fictional.

---

## 3. API Specification

The complete OpenAPI 3.0.3 specification is maintained in [`backend/openapi.yaml`](../backend/openapi.yaml) and rendered at `/api/docs`. It documents **45 paths and 68 operations** with authentication requirements, parameters, request bodies, success structures and error responses.

### 3.1 Conventions

- Base URL: `http://localhost:4000/api`
- Content type: `application/json`
- Success: `{ "success": true, "data": …, "meta": … }`
- Error: `{ "success": false, "error": { "code", "message", "details?": [{ "field", "message" }] } }`
- Authentication: `Authorization: Bearer <accessToken>` except `/api/health`, `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`; logout accepts optional bearer + refresh cookie. Cookie endpoints require `X-Requested-With: medora-web`.
- Protected lists accept `page`, `limit`, `sortBy`, `sortOrder`, plus documented filters. `meta` includes `page`, `limit`, `total`, `totalPages` and optional module summaries/counts/facets.
- Money values are decimal strings (e.g. `"3450.30"`). Unknown request body fields are rejected with `422`.

### 3.2 Endpoint Catalogue

| Module | Method & Path | Auth | Purpose | Success | Common errors |
| --- | --- | --- | --- | --- | --- |
| Health | `GET /api/health` | Public | Liveness | 200 | — |
| Auth | `POST /api/auth/register` | Public + limiter | Submit staff registration (pending) | 201 | 409, 422, 429 |
| Auth | `POST /api/auth/login` | Public + limiter | Sign in, issue access token + refresh cookie | 200 | 401, 403, 422, 429 |
| Auth | `POST /api/auth/refresh` | Refresh cookie + client header | Rotate refresh token, issue new access token | 200 | 401, 403 |
| Auth | `POST /api/auth/logout` | Bearer/cookie + client header | Revoke tokens, clear cookie, audit | 204 | 403 |
| Auth | `GET /api/auth/me` | Bearer | Current account | 200 | 401, 403 |
| Profile | `GET /api/profile` | Bearer | Own profile | 200 | 401 |
| Profile | `PUT /api/profile` | Bearer | Update own name/email | 200 | 401, 409, 422 |
| Profile | `PATCH /api/profile/password` | Bearer | Change password, invalidate sessions | 200 | 400, 401, 422 |
| Dashboard | `GET /api/dashboard` | Bearer | Metrics, charts, worklists (`range` or `from`/`to`) | 200 | 401, 422 |
| Notifications | `GET /api/notifications` | Bearer | Own notifications + unread count | 200 | 401 |
| Notifications | `POST /api/notifications/read-all` | Bearer | Mark all own read | 200 | 401 |
| Notifications | `PATCH /api/notifications/{id}/read` | Bearer | Mark one own read | 200 | 401, 404 |
| Search | `GET /api/search?q=` | Bearer | Global lookup | 200 | 401, 422 |
| Users | `GET /api/users` | Admin | Accounts + status counts | 200 | 401, 403, 422 |
| Users | `POST /api/users` | Admin | Create active account (optional generated password) | 201 | 401, 403, 409, 422 |
| Users | `GET /api/users/{id}` | Admin | One account | 200 | 401, 403, 404 |
| Users | `PUT /api/users/{id}` | Admin | Update name/email/role | 200 | 401, 403, 404, 409, 422 |
| Users | `POST /api/users/{id}/approve` | Admin | Activate pending account | 200 | 401, 403, 404, 409 |
| Users | `POST /api/users/{id}/reject` | Admin | Reject pending account | 200 | 401, 403, 404, 409 |
| Users | `POST /api/users/{id}/block` | Admin | Block active account, revoke all sessions | 200 | 401, 403, 404, 409 |
| Users | `POST /api/users/{id}/unblock` | Admin | Reactivate blocked account | 200 | 401, 403, 404, 409 |
| Departments | `GET /api/departments` | Bearer | List/search departments | 200 | 401, 422 |
| Departments | `POST /api/departments` | Bearer | Create | 201 | 401, 409, 422 |
| Departments | `GET /api/departments/{id}` | Bearer | Read one | 200 | 401, 404 |
| Departments | `PUT /api/departments/{id}` | Bearer | Update | 200 | 401, 404, 409, 422 |
| Departments | `DELETE /api/departments/{id}` | Bearer | Delete when unreferenced | 204 | 401, 404, 409 |
| Doctors | `GET /api/doctors` | Bearer | Search/filter/sort/paginate | 200 | 401, 422 |
| Doctors | `POST /api/doctors` | Bearer | Create | 201 | 401, 409, 422 |
| Doctors | `GET /api/doctors/{id}` | Bearer | Profile + stats + schedule | 200 | 401, 404 |
| Doctors | `PUT /api/doctors/{id}` | Bearer | Update (not archived) | 200 | 401, 404, 409, 422 |
| Doctors | `PATCH /api/doctors/{id}/availability` | Bearer | Change availability | 200 | 401, 404, 409, 422 |
| Doctors | `DELETE /api/doctors/{id}` | Bearer | Archive safely | 204 | 401, 404, 409 |
| Doctors | `PATCH /api/doctors/{id}/restore` | Bearer | Restore archived | 200 | 401, 404, 409 |
| Patients | `GET /api/patients` | Bearer | Search/filter/sort/paginate | 200 | 401, 422 |
| Patients | `POST /api/patients` | Bearer | Register | 201 | 401, 422 |
| Patients | `GET /api/patients/{id}` | Bearer | Profile + clinical/financial history | 200 | 401, 404 |
| Patients | `PUT /api/patients/{id}` | Bearer | Update (not archived) | 200 | 401, 404, 409, 422 |
| Patients | `DELETE /api/patients/{id}` | Bearer | Archive safely | 204 | 401, 404, 409 |
| Patients | `PATCH /api/patients/{id}/restore` | Bearer | Restore archived | 200 | 401, 404, 409 |
| Appointments | `GET /api/appointments` | Bearer | List/calendar with filters | 200 | 401, 422 |
| Appointments | `POST /api/appointments` | Bearer | Book with conflict detection | 201 | 401, 409, 422 |
| Appointments | `GET /api/appointments/{id}` | Bearer | Detail | 200 | 401, 404 |
| Appointments | `PUT /api/appointments/{id}` | Bearer | Reschedule/edit scheduled | 200 | 401, 404, 409, 422 |
| Appointments | `PATCH /api/appointments/{id}/status` | Bearer | Complete/cancel/no-show | 200 | 401, 404, 409, 422 |
| Cabins | `GET /api/cabins` | Bearer | List + occupancy summary | 200 | 401, 422 |
| Cabins | `POST /api/cabins` | Bearer | Create | 201 | 401, 409, 422 |
| Cabins | `GET /api/cabins/{id}` | Bearer | Detail | 200 | 401, 404 |
| Cabins | `PUT /api/cabins/{id}` | Bearer | Update non-occupied | 200 | 401, 404, 409, 422 |
| Cabins | `PATCH /api/cabins/{id}/status` | Bearer | Available/maintenance toggle | 200 | 401, 404, 409, 422 |
| Cabins | `DELETE /api/cabins/{id}` | Bearer | Delete when no history | 204 | 401, 404, 409 |
| Admissions | `GET /api/admissions` | Bearer | List stays + invoice link | 200 | 401, 422 |
| Admissions | `POST /api/admissions` | Bearer | Admit transactionally | 201 | 401, 409, 422 |
| Admissions | `GET /api/admissions/{id}` | Bearer | Detail | 200 | 401, 404 |
| Admissions | `POST /api/admissions/{id}/discharge` | Bearer | Discharge and release cabin | 200 | 401, 404, 409, 422 |
| Operations | `GET /api/operations` | Bearer | List with filters/summary | 200 | 401, 422 |
| Operations | `POST /api/operations` | Bearer | Schedule with conflict detection | 201 | 401, 409, 422 |
| Operations | `GET /api/operations/{id}` | Bearer | Detail | 200 | 401, 404 |
| Operations | `PUT /api/operations/{id}` | Bearer | Edit/reschedule scheduled | 200 | 401, 404, 409, 422 |
| Operations | `PATCH /api/operations/{id}/status` | Bearer | Complete/cancel | 200 | 401, 404, 409, 422 |
| Invoices | `GET /api/invoices` | Bearer | List + financial summary | 200 | 401, 422 |
| Invoices | `POST /api/invoices` | Bearer | Create with optional auto charges | 201 | 401, 409, 422 |
| Invoices | `GET /api/invoices/payments` | Bearer | Payment history | 200 | 401, 422 |
| Invoices | `GET /api/invoices/{id}` | Bearer | Detail + items + payments | 200 | 401, 404 |
| Invoices | `PUT /api/invoices/{id}` | Bearer | Edit unpaid invoice | 200 | 401, 404, 409, 422 |
| Invoices | `POST /api/invoices/{id}/pay` | Bearer | Record full payment | 200 | 401, 404, 409, 422 |
| Invoices | `DELETE /api/invoices/{id}` | Bearer | Delete unpaid invoice | 204 | 401, 404, 409 |
| Activity | `GET /api/activity-logs` | Admin | Search/filter audit trail | 200 | 401, 403, 422 |

### 3.3 Representative Request/Response

`POST /api/invoices`

```json
{
  "patientId": 2,
  "admissionId": 7,
  "dueDate": "2027-01-04",
  "notes": "Final inpatient invoice",
  "includeCabinCharge": true,
  "includeOperationCharges": true,
  "items": [
    { "category": "additional_service", "description": "Take-home medication pack", "quantity": 3, "unitPrice": "0.10" }
  ]
}
```

`201 Created`

```json
{
  "success": true,
  "data": {
    "id": 15,
    "invoiceNumber": "INV-20261221-7EBF47",
    "status": "unpaid",
    "totalAmount": "3450.30",
    "amountPaid": "0.00",
    "balanceDue": "3450.30",
    "items": [
      { "category": "cabin", "quantity": 5, "unitPrice": "2200.00", "lineTotal": "11000.00", "sourceType": "admission", "sourceId": 7 },
      { "category": "operation", "quantity": 1, "unitPrice": "18500.00", "lineTotal": "18500.00", "sourceType": "operation", "sourceId": 1 },
      { "category": "additional_service", "quantity": 3, "unitPrice": "0.10", "lineTotal": "0.30", "sourceType": "manual" }
    ],
    "payments": []
  }
}
```

`409 Conflict`

```json
{
  "success": false,
  "error": {
    "code": "ADMISSION_ALREADY_INVOICED",
    "message": "Admission ADM-2026-0007 has already been invoiced (INV-2026-0001)."
  }
}
```

---

## 4. Authentication Workflow

Source: [`docs/diagrams/authentication-sequence.mmd`](diagrams/authentication-sequence.mmd)

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as React SPA
    participant Auth as AuthContext / Axios
    participant API as Express Auth Middleware
    participant DB as MySQL

    User->>UI: Submit email + password
    UI->>API: POST /api/auth/login
    API->>DB: Find user by email (bcrypt compare)
    alt Invalid credentials
        API-->>UI: 401 INVALID_CREDENTIALS
    else Pending / rejected / blocked
        API-->>UI: 403 ACCOUNT_PENDING / REJECTED / BLOCKED
    else Active account
        API->>DB: Update last_login_at, write auth.login audit
        API-->>UI: 200 { user, accessToken (15 min) } + Set-Cookie medora_refresh
        UI->>Auth: Store access token in memory only
    end

    Note over UI,API: Every protected request
    UI->>API: Authorization: Bearer <accessToken>
    API->>API: Verify JWT signature, issuer, audience, expiry, type=access
    API->>DB: Is jti in revoked_tokens? Load current user + token_version
    alt Blocked account, stale token_version or revoked token
        API-->>UI: 403 ACCOUNT_BLOCKED or 401 TOKEN_REVOKED / SESSION_INVALIDATED
    else Active and valid
        API-->>UI: Route handler response (role read from DB)
    end

    Note over UI,API: Access token expires (401)
    UI->>API: POST /api/auth/refresh (cookie + X-Requested-With)
    API->>DB: Verify refresh JWT, account status, token_version, revocation
    API->>DB: Revoke old refresh jti
    API-->>UI: 200 new accessToken + rotated refresh cookie
    UI->>API: Retry the original request once

    Note over UI,API: Logout / password change / admin block
    UI->>API: POST /api/auth/logout (Bearer + cookie + client header)
    API->>DB: Insert access & refresh jti into revoked_tokens, write audit
    API-->>UI: 204 + clear refresh cookie
```

![Authentication sequence diagram](diagrams/authentication-sequence.png)

### 4.1 JWT and Refresh-Token Details

- Access token claims: `sub` (user ID), `role`, `type: "access"`, `tv` (token version), `jti` (UUID), `iss`, `aud`, `iat`, `exp`. Signed HS256 with `JWT_ACCESS_SECRET`, default lifetime 15 minutes.
- Refresh token claims: same structure with `type: "refresh"`, signed with a different secret, default lifetime 7 days, delivered only in `medora_refresh` cookie (`HttpOnly; SameSite=Strict; Path=/api/auth; Secure` when configured).
- Refresh rotation: `POST /api/auth/refresh` verifies signature, type, account status, token version and revocation, then inserts the old refresh `jti` into `revoked_tokens`, issues a new access + refresh pair and overwrites the cookie. Replaying the old refresh token returns `401 REFRESH_TOKEN_REVOKED`.
- Logout: reads both tokens (even if access expired/invalid, valid ones are revoked), stores their `jti` + expiry in `revoked_tokens`, writes `auth.logout`, clears the cookie. Idempotent and returns `204`.
- Password change: updates bcrypt hash, increments `token_version`, audits, clears cookie. All old access tokens fail (`SESSION_INVALIDATED`) and old refresh tokens fail; frontend clears local auth and redirects to login.
- Admin block: sets status `blocked`, increments `token_version`, audits; subsequent requests with old JWTs fail at the DB account check with `403 ACCOUNT_BLOCKED`.
- Frontend restoration: on app load `AuthContext` calls refresh using the HttpOnly cookie; if valid it receives both the user and a fresh access token. No token is written to web storage.
- CSRF: cookie-based endpoints require `X-Requested-With: medora-web` and reject unlisted `Origin` headers; CORS credentials are limited to `CLIENT_URL`.

---

## 5. User Interface Design

### 5.1 Visual Identity and Design System

**Product identity:** *Medora HMS* — a **clinical operations ledger** aesthetic: a custom medical-inspired mark (navy square with a white "M" monogram crossed by a teal vital-sign pulse), Manrope/Inter typography, flat hairline-ruled surfaces, a calm navy/teal palette and dense, legible tables. A dedicated refinement pass removed decorative gradients, glassmorphism, icon tiles, resting drop shadows, oversized marketing headings and filler copy; emphasis now comes from typography, spacing, rules and one dark operational band on the dashboard.

| Token | Value | Usage |
| --- | --- | --- |
| Navy | `#16324F` (deep `#0D2237`, sidebar `#0E2438`, band `#122E4A`) | Sidebar, primary buttons, operational band, headings |
| Primary blue | `#2563EB` | Focus rings, links, informative accents, info status |
| Medical teal | `#0D9488` (deep `#0B7A70`, bright `#2DD4BF`) | Brand accent, active nav, positive financial/success accents, charts |
| Background | `#F2F5F9` | Application canvas |
| Surface | `#FFFFFF` (muted `#F7F9FC` / `#FCFDFE`) | Cards, tables, drawers, dialogs, toolbars |
| Primary text | `#162337` | Body and headings |
| Secondary text | `#5E6E82` | Captions, helper text, metadata |
| Border | `#DEE6EF` (`#C4D0DD` for inputs) | Hairline card, table and toolbar rules |
| Success / Warning / Error | `#16803C` / `#B45309` / `#C81E1E` | Semantic statuses only |

**Geometry and elevation:** cards `10px`, buttons/inputs `6px`, status chips and code badges `4px`, navigation items `4px`, avatars `5px`. Cards are flat white surfaces with a single hairline border and no resting shadow; related sections join into composite surfaces separated by 1 px rules. Shadows are reserved for overlays (drawers, dialogs, popovers, tooltips) and the print sheet.

**Component language:** `MetricStrip` replaces grids of separate KPI cards with one hairline-divided ledger strip (shared `boxShadow` rules clipped by the wrapper so incomplete rows never show empty filler cells). `Panel` provides a titled composite surface with a header rule and optional action. `PageHeader` uses a teal eyebrow, Manrope 800 title, one concise subtitle line and right-aligned actions. `StatusChip` uses a 5 px tone dot inside a 4 px-radius tinted badge. Tables are dense (`size="small"`) with 11–13 px body text, uppercase micro-labels and monospaced codes; key figures use Manrope 800 with tabular numerals.

Custom Material UI overrides cover buttons, inputs, labels, tables, chips, menus, popovers, dialogs, drawers, tooltips, autocomplete, tabs, pagination, skeletons, alerts, snackbars and cards. Motion is 150–250 ms and disabled under `prefers-reduced-motion`. There are no gradients, fake statistics, icon tiles, marketing headlines or meaningless helper copy.

### 5.2 Layout and Navigation

- **Auth layout:** a flat navy brand panel (no decorative backdrop) with the product mark, one sentence of purpose and a factual **module index** (Clinical operations / Administration); the right column holds a focused form headed “Sign in” or “Create account”. Collapses to a single column below 1200 px.
- **App shell:** collapsible deep-navy sidebar (`#0E2438`, 244 px expanded / 72 px collapsed, 2 px teal top rule, 4 px nav items with a 2 px teal active bar, hairline group labels, persisted preference), grouped navigation (*Hospital operations*: Dashboard, Appointments, Doctors, Patients, Cabins & beds, Admissions, Operations, Billing & invoices; *Administration*: Departments, Staff & access [admin, pending badge], Audit log [admin]); signed-in identity at the bottom. On < 1200 px the sidebar becomes a temporary mobile drawer.
- **Header:** mobile menu button, breadcrumbs (compact on small screens), global search with `⌘K`/`Ctrl K` and dropdown results, current date, notification bell with unread badge and popover, profile dropdown (My profile, Sign out). On small screens search opens a dialog.
- **Offline banner:** shown immediately when the browser reports offline.
- **Page transitions:** 220 ms fade/translate on page containers; drawer/dialog entrances are subtle; charts animate only when motion is allowed.

### 5.3 UI Wireframes

Five editable wireframes were produced as low-fidelity planning sketches before implementation and are stored in `docs/diagrams/wireframes/` (SVG + rendered PNG). The delivered UI keeps their information architecture but applies the refined design language above: single hairline metric strips instead of separate KPI cards, composite chart surfaces, a register-style departments page, flatter identity bands and reduced radii. The screenshots in `docs/screenshots/` are the authoritative record of the delivered interface.

#### Wireframe 01 — Operations Dashboard

![Wireframe 01: Dashboard](diagrams/wireframes/wireframe-01-dashboard.svg)

*Hierarchy:* page title + quick actions → date-range controls → navy “Today's operational position” band (today's appointments, admitted, available cabins, upcoming operations) → five-item hairline metric strip (total patients, doctors, occupied cabins, outstanding due, collected revenue) → one composite “Operational analytics” surface with four charts in a 7/5 + 7/5 grid split by hairlines → today's clinic schedule + cabin availability grid → one composite “Ward, theatre & activity watch” surface with upcoming operations, recent admissions and recent hospital activity.

#### Wireframe 02 — Appointments Calendar

![Wireframe 02: Appointments calendar](diagrams/wireframes/wireframe-02-appointments-calendar.svg)

*Hierarchy:* Calendar/List toggle + Book action → in-card filter toolbar (search + department/doctor/status selects) → 7-column month grid (events as status-coloured pills; selected day highlighted; max two pills + “+N more”) → right-hand selected-day schedule and monthly status ledger (at ≥ 1380 px; stacked below on narrower screens). List view swaps the calendar for a sortable, paginated table.

#### Wireframe 03 — Patient Profile

![Wireframe 03: Patient profile](diagrams/wireframes/wireframe-03-patient-profile.svg)

*Hierarchy:* breadcrumb/back → title + contextual actions (Book appointment, Admit, Create invoice, Edit, Archive) → flat identity band (square-ish avatar, status, age/gender/blood group, contact/address) → tab bar with counts (Overview, Appointments, Admissions, Operations, Billing history) → Overview two-column layout: demographic details + 2×2 hairline care-summary ledger + billing position panel.

#### Wireframe 04 — Cabins & Beds

![Wireframe 04: Cabins and beds](diagrams/wireframes/wireframe-04-cabins.svg)

*Hierarchy:* title + Admit/Add actions → occupancy board (rate, progress, Available/Occupied/Maintenance counts, by-type text row, inline filter toolbar) → floor-grouped sections with flat status-accented cabin cards: number, type, daily rate, status chip, occupant + admission code or “ready for allocation”, primary contextual action and icon actions (edit, maintenance toggle, delete with history protection).

#### Wireframe 05 — Billing & Invoice Detail

![Wireframe 05: Billing and invoice detail](diagrams/wireframes/wireframe-05-billing.svg)

*Hierarchy:* title + Create invoice → four-cell financial ledger (billed, collected, outstanding, overdue) with a hairline collection-progress row → Invoices / Payment history tabs → in-card toolbar → invoice table (invoice/issued, patient, stay, due, total, balance, status, actions) → slide-in invoice detail drawer with billed-to and invoice/stay cards, itemised table, totals block, notes, payment history and footer actions (Close, Print, Delete, Edit, Mark as paid).

### 5.4 Page-by-Page Design Decisions

| Page | Layout | Why it differs |
| --- | --- | --- |
| Login / Register | Flat navy brand panel with module index + focused form | Sets identity, communicates the product scope and approval workflow, hides demo hints outside dev |
| Dashboard | Navy operational band + hairline metric strip + composite analytics surface + composite watch surface | Executive overview built from real aggregates, not generic card tiles |
| Appointments | Calendar with selected-day panel + alternate list table; filter toolbar above the content | Calendar makes density/slots visible; list supports bulk scanning/sorting |
| Doctors | 4-item metric strip + in-card filter toolbar + dense table with inline availability select + profile | Frequent scanning and quick availability changes |
| Doctor profile | Flat identity band + compact 6-item metric strip + credentials + two schedules | Contextual HR/clinical summary |
| Departments | Single register-style list with code plate, description, location/phone, doctor count and row actions | A small catalogue reads better as one scannable register than a grid of cards |
| Patients | 4-item metric strip + in-card toolbar + table + longitudinal tabbed profile | Directory efficiency plus deep patient context |
| Cabins & beds | Occupancy board with inline filters + floor-grouped 3-column grid (2 tablet, 1 mobile) | Physical/visual nature of rooms and statuses |
| Admissions | Metric strip + tabs/search toolbar + stay table with a merged “Stay” column (admitted date, expected/discharged date, length of stay) + admit drawer + discharge dialog/detail drawer | Operational queue with safe workflows that fits a 1440 px viewport without horizontal scrolling |
| Operations | 4-item metric strip + “Next procedure” strip + status tabs + in-card toolbar + sortable table + drawer | Theatre planning and status lifecycle |
| Billing | Four-cell financial ledger + collection bar + tabs (Invoices/Payments) + toolbar + table + detail drawer + pay dialog + printable sheet | Financial clarity and immutable paid records |
| Staff & access | Pending-request queue banner above in-card toolbar and account table + dialogs | Approval workflow prioritised at the top |
| Audit log | Read-only toolbar inside the ledger card + ledger-like read-only table with monospaced action chips | Traceability and forensic scanning |
| Profile | Sticky identity/security summary card + two forms | Personal account management |
| Print invoice | Clean A4 letterhead sheet | Print/PDF output without app chrome |

### 5.5 Responsive Behaviour

| Breakpoint | Behaviour |
| --- | --- |
| ≥ 1440 px desktop | Expanded 244 px sidebar; dashboard operational band and metric strip in 5 columns; 3-column watch surface; admissions, operations and billing tables fit without horizontal scrolling |
| 1200–1439 px (1280 px tested) | Permanent sidebar; dashboard metric strip remains 5 columns; charts 7/5 grid; calendar side panel stacks below the calendar; billing table fits at 1280 px; date pill, search and profile name visible in header |
| 900–1199 px tablet (820 px tested) | Mobile header with drawer menu; grids collapse to 1–2 columns; metric strips use 2–4 columns; tables scroll horizontally inside their cards |
| < 600 px mobile (390 px tested) | Single-column layout; compact header (menu, breadcrumb, search icon, bell, avatar); buttons wrap; metric strips use 2 columns with an odd last item spanning the full width; drawers/dialogs use full available width; calendar scrolls horizontally with a visible swipe hint |

### 5.6 Accessibility and Error-Prevention Details

- Semantic `<header>`, `<nav>`, `<main>`, `<aside>`, form labels linked to inputs, `aria-label` on icon-only buttons, `aria-current="page"` on active navigation, `aria-pressed`/keyboard activation on calendar day cells, `aria-labelledby` with unique `useId()` ids on drawers and dialogs.
- Visible focus rings for buttons, inputs, menu items, search results and calendar cells. Dialogs/drawers trap focus and close on Escape unless a mutation is pending.
- Destructive/state-changing actions (archive, delete, cancel/no-show/complete, discharge, approve/reject/block/unblock, mark paid) explain consequences and ask for confirmation.
- Forms show inline field errors, disable submit while pending and surface server details. Date inputs constrain limits (`min`/`max`).
- Empty, loading (skeleton) and error-with-retry states exist for lists, profiles, dashboard, notifications and charts. No fabricated data is shown when records are absent.

---

## 6. Implementation Details

### 6.1 Frontend Structure and State Flow

- `src/services/api.ts`: Axios instance, memory token, refresh-once interceptor, `restoreSession()`, `setSessionExpiredHandler`.
- `src/contexts/AuthContext.tsx`: restore on mount, login, logout, clearSession, updateUser; session-expired handler clears query cache and redirects via route guards.
- Query keys by module (`['dashboard', params]`, `['doctors', params]`, `['doctor', id]`, `['patients', params]`, `['patient', id]`, `['appointments','calendar'|'list', params]`, `['cabins', params]`, `['admissions', params]`, `['operations', params]`, `['invoices', params]`, `['invoice', id]`, `['users', ...]`, `['activity-logs', params]`, `['notifications']`). Mutations invalidate all queries, refreshing the dashboard and list summaries in the background.
- Search inputs use `useDebouncedValue` (300 ms lists, 250 ms autocomplete/global search). Changing any filter resets pagination to page 1.
- Shared UI components: `MetricStrip` (hairline-divided metric ledger with responsive columns), `StatusChip` (consistent semantic tones), `PageHeader` (eyebrow/title/concise subtitle/actions that wrap within viewport), `Panel` (composite titled surface), `EmptyState`, `ErrorState`, `TableSkeletonRows`, `PageSkeleton`, `ConfirmDialog`, `SideDrawer` (sticky header/footer, scrollable body, unique title id), `DetailItem`, `PatientAutocomplete` (async searchable select with preset support).
- Feature drawers: `DoctorFormDrawer`, `PatientFormDrawer`, `AppointmentFormDrawer`, `CabinFormDrawer`, `AdmitPatientDrawer`, `OperationFormDrawer`, `InvoiceFormDrawer`, `InvoiceDetailDrawer`, plus dashboard charts.
- Print route `/billing/:id/print` sits behind `RequireAuth` but outside `AppLayout`; print stylesheet hides toolbar and applies A4 page margins.

### 6.2 Backend Services and Notable Logic

**Fixed-precision money (`utils/money.ts`)** — `MONEY_PATTERN` allows up to 10 integer digits and 2 decimals. `moneyToCents()` converts strings to `BigInt` cents; `calculateLineTotal(quantity, unitPrice)` multiplies integer cents by integer quantity and checks `MAX_MONEY_CENTS = 999,999,999,999n`; `centsToMoney()` formats back. Negative/over-precision/overflow values throw `MoneyError`/`AppError`. Invoice service converts all lines (auto and manual) to prepared charges, sums in `BigInt`, rejects zero totals and capacity overflow, and lets MySQL compute aggregate totals via `CAST(SUM(...) AS DECIMAL(12,2))` for list/detail responses (returned as strings).

**Cabin billing rule (`utils/schedule.ts`)** — `calculateCabinChargeDays(admittedAt, dischargedAt, now)` measures inclusive calendar days using UTC date components to avoid DST drift: `max(1, daysBetween(startDate, endDate) + 1)`. For invoice creation the linked admission must be discharged, so both dates are present. Example: admitted 12 Dec, discharged 8 Dec → 5 billable days.

**Auto charges on invoice creation (`invoiceService.createInvoice`)** — validates due date ≥ today and patient non-archived; if `admissionId` supplied, locks admission row, checks ownership, discharged status and existing invoice by admission, then:
- if `includeCabinCharge` (default true), adds a `cabin` line `Cabin {number} ({type}) — {days} day(s) × {rate}/day`, quantity = days, unitPrice = cabin daily rate, `source_type='admission'`, `source_id=admissionId`;
- if `includeOperationCharges`, queries completed operations for the patient whose `operation_date` lies between admission and discharge dates (inclusive) and adds an `operation` line per operation (`source_type='operation'`, `source_id=operationId`);
- appends validated manual lines;
- fails if no lines or total ≤ 0.
`UNIQUE(invoice_id, category, source_type, source_id)` prevents duplicate auto items per invoice and `UNIQUE(admission_id)` prevents duplicate invoices for an admission. Editing an unpaid invoice replaces lines as manual lines with exact recalculated totals; paid invoices are immutable.

**Payment (`invoiceService.payInvoice`)** — locks invoice row `FOR UPDATE`, rejects paid invoices, sums item totals, inserts one `invoice_payments` row with amount = total, method and optional reference, sets `status='paid', paid_at=NOW()`, audits `invoice.paid` and notifies other active users. Payment history is append-only; `UNIQUE(invoice_id)` backs duplicate protection.

**Scheduling conflict detection (`repositories/schedulingRepository.ts`, `services/schedulingService.ts`)** — intervals are half-open `[start,end)`: overlap when `existing.start_time < new.end_time AND existing.end_time > new.start_time`. `withScheduleLocks(keys, work)` opens a transaction, acquires MySQL named locks for doctor+date then patient+date (`GET_LOCK(name, 5)`), executes conflict checks across `appointments` and `operations` for status `'scheduled'`, commits, then releases locks and the connection in `finally`. Editing excludes the record itself by kind/id. Time helpers convert `HH:mm`/`HH:mm:ss` to minutes, compute end time, reject crossing midnight and enforce working windows (clinic 08:00–20:00, theatre 07:00–22:00). Future slots are checked with `isFutureSlot`.

**Admission/discharge transactions (`admissionService.ts`)** — described in §2.5. Both use `withTransaction`; errors trigger rollback; `findPatientForUpdate`/`findCabinForUpdate`/`findAdmissionBaseForUpdate` are simple `SELECT … FOR UPDATE` queries.

**Dashboard aggregation (`dashboardRepository.ts`, `dashboardService.ts`)** — a single metrics query with scalar subqueries computes counts, outstanding and collected; separate parameterised queries fetch daily registrations, appointments by date/status, payments by date, cabin occupancy grouped by type/status, today's appointments, upcoming operations, recent admissions, all cabins and recent activity. `resolveDashboardRange` resolves `range` or `from`/`to`, rejects inverted ranges and ranges > 366 days. The service zero-fills daily series for every date in the range; the frontend shows empty states when a series totals zero or a list is empty.

**RBAC and revocation (`middleware/auth.ts`, `authService.ts`, `tokenRepository.ts`)** — described in §4. `revoked_tokens` entries are purged when expired during login/refresh.

**Audit & notifications** — `auditService.auditFromRequest` or `audit` is called inside service transactions with actor ID, action code, resource type/id, human description and client IP. `notificationService.notifyOthers` inserts notifications for all active users except the actor via `INSERT … SELECT`, optionally restricted to roles (e.g., account requests notify only admins). Sidebar pending badge uses a lightweight `GET /api/users?status=pending&limit=1` query (admin only).

**Global search** — parameterised `LIKE` with escaped `%`/`_`, at most five matches per group, prioritising prefix matches where relevant; links deep-link into patient/doctor profiles, billing detail via `?invoice=ID`, or cabins search via `?search=CAB-…`.

**Deep links supported by the frontend:** `/appointments?new=1&patientId=…`, `/admissions?new=1&patientId=…&cabinId=…`, `/billing?new=1&patientId=…`, `/billing?invoice=ID`, `/cabins?search=…`, `/admissions?status=admitted&search=ADM-…`.

### 6.3 Error Handling and Validation

- `AppError` carries HTTP status, machine-readable code, message and optional field details. Common factories: badRequest, unauthorized, forbidden, notFound, conflict, unprocessable.
- `asyncHandler` forwards rejected promises to the central error handler.
- Error mapping: `AppError` → its status; Zod → 422; malformed JSON (`entity.parse.failed`) → 400 `INVALID_JSON`; payload too large → 413; MySQL `ER_DUP_ENTRY` → 409 `DUPLICATE_RESOURCE`; FK reference errors → 409; deadlock/lock timeout → 409 `CONCURRENT_UPDATE`; unknown errors → logged server-side, generic 500.
- Invalid numeric route IDs (`abc`) → `400 INVALID_IDENTIFIER`; out-of-range query params → 422.
- Frontend `parseApiError` produces `{status, code, message, details}` for both network failures/timeouts and API errors; `InvoiceFormDrawer`, `DoctorFormDrawer`, etc. map `details[].field` to `setError`.

### 6.4 Testing Architecture

- Jest projects: `unit` (`tests/unit`, 6 suites, 41 tests) and `functional` (`tests/functional/hms.functional.test.ts`, 27 tests). `setup-env.ts` forces `NODE_ENV=test`, isolated DB `medora_hms_test`, test JWT secrets and bcrypt rounds 4.
- `tests/helpers/testDatabase.ts` drops/recreates the test schema from `database/schema.sql` and truncates all 14 tables before each functional test while inserting three baseline accounts (admin, staff, pending). Every functional test is independent.
- Functional tests use Supertest against the Express app without listening on a port; concurrency test uses `Promise.all` with two simultaneous admission requests. Rate limiters are no-ops in test mode.
- Test results and browser QA are reported in [`Test_Report.md`](Test_Report.md).

### 6.5 Challenges and Solutions

| Challenge | Solution |
| --- | --- |
| Two concurrent admissions could both see a cabin as "available" | Row-level `SELECT … FOR UPDATE` on patient then cabin inside a transaction, fixed lock order; verified with FT-20 expecting one 201 and one 409 |
| Appointments and operations share doctor/patient time | Unified slot service with advisory locks held until commit and overlap checks across both tables; bidirectional conflict tests (FT-16, FT-21) |
| Financial rounding errors and duplicate auto charges | Integer-cent/BigInt math, DECIMAL columns, computed totals, unique source key and unique admission invoice |
| Immediate token invalidation without token blacklists for every user | `token_version` column + per-request user check + revoked JTI list for logout/rotation |
| Optional API fields sent as `null` caused validation failures | Normalise `null`/blank optional values to `undefined` in shared validator preprocessor; regression tests added (documented in Test Report) |
| Generated doctor code exceeded column length | Widened `doctors.doctor_code` to `VARCHAR(24)` and re-ran schema/seed/tests |
| UI manual-total preview stayed "—" | Switched to React Hook Form `useWatch` subscription for invoice line items; browser-verified preview |
| Responsive overflow on phones and clipped tables at 1280 px | PageHeader actions `maxWidth: 100%` wrap; billing table column consolidation; custom ≥ 1380 px calendar side layout; four-width browser matrix |
| Toast notifications covering primary drawer actions | Moved snackbars to top-center below the header |

---

## 7. Security Design Summary

See §4 and README's Security Summary. Key controls: bcrypt hashing; JWT verification with issuer/audience/algorithm pinning; refresh rotation + revocation; memory-only access token; HttpOnly/SameSite/Path-scoped cookie; CSRF header and origin checks; server-side RBAC; per-request account checks; Zod validation; parameterised SQL; Helmet; CORS allowlist; rate limits; safe error output; no committed secrets. Known residual risks and limitations are listed in `docs/Test_Report.md`.

---

## 8. Deployment Design

| Tier | Recommended production approach |
| --- | --- |
| Frontend | Build with `VITE_API_URL=https://api.example.edu/api npm run build`; serve `dist/` from Nginx/CDN with SPA history fallback to `index.html`; HTTPS only |
| Backend | `npm ci && npm run build && npm start` under a process manager/container behind an HTTPS reverse proxy; `NODE_ENV=production`; strong unique JWT secrets; `COOKIE_SECURE=true`; `CLIENT_URL` exact frontend origin; least-privilege MySQL user |
| Database | Managed MySQL 8 with private networking, automated backups and monitoring; apply `schema.sql` once; create first admin via `npm run create-admin -- ...`; never load `seed.sql` in production |
| Docs | Swagger UI at `/api/docs` (optionally disabled/restricted at the proxy in production) |

No live cloud deployment was carried out in this project workspace; deployment guidance is provided and the builds are verified.

---

## 9. Future Enhancements

- Partial payments, refunds, credit notes, tax/discount rules and downloadable PDF invoices generated server-side.
- Email/SMS notifications and password reset via email.
- Configurable role permissions beyond `admin`/`staff` and department-scoped access.
- Laboratory/radiology orders, prescriptions and document attachments.
- Real-time updates via WebSockets/SSE, calendar day aggregation for very high volumes, and audit export.
- Docker Compose, CI pipeline (lint, typecheck, unit + functional tests, build), migrations tool, structured logging and metrics.
- Multi-tenant/multi-branch hospital support and timezone-aware scheduling.
