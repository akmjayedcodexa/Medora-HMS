# Medora HMS

**Medora HMS** is a full-stack Hospital Administration and Operations Management System built as a Software Project Development Training course project at Nanjing University of Information Science and Technology.

It is an original, production-style application with a React 18 + TypeScript single-page frontend, an Express + TypeScript REST API, and a normalized MySQL 8 database. All operational, clinical and financial figures shown in the interface are calculated live from persisted database records — there are no mock APIs, hardcoded dashboard numbers or decorative controls.

> **Demo data notice:** Every patient, doctor, staff member, hospital and invoice in this repository is fictional. The seeded demo accounts exist for local evaluation only and must never be used in a real deployment.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Features](#features)
3. [Technology Stack](#technology-stack)
4. [Architecture](#architecture)
5. [Project Structure](#project-structure)
6. [Prerequisites](#prerequisites)
7. [Quick Start](#quick-start)
8. [MySQL Setup](#mysql-setup)
9. [Environment Configuration](#environment-configuration)
10. [Backend Installation & Running](#backend-installation--running)
11. [Frontend Installation & Running](#frontend-installation--running)
12. [Demo Data & Demo Administrator Setup](#demo-data--demo-administrator-setup)
13. [Testing](#testing)
14. [Swagger / API Documentation](#swagger--api-documentation)
15. [Security Summary](#security-summary)
16. [Deployment Information](#deployment-information)
17. [Documentation & Screenshots](#documentation--screenshots)
18. [Git History & Team Contributions](#git-history--team-contributions)
19. [Project Limitations & Future Work](#project-limitations--future-work)
20. [Open-Source Attribution](#open-source-attribution)

---

## Project Overview

Hospitals coordinate many interdependent activities: outpatient clinics, inpatient cabins, surgical theatres, medical records and billing. Medora HMS brings these workflows into one coherent operational record with role-based access control and a complete audit trail.

The application was designed around three principles:

- **One operational record** — a patient, doctor, cabin, admission, operation and invoice are linked by enforced foreign keys; history is preserved.
- **Safety at the boundaries** — scheduling conflicts, cabin double-allocation, duplicate billing and invalid account changes are rejected on the server, not only in the UI.
- **A calm, information-dense workspace** — a custom "clinical navy + medical teal" design system, purposeful layouts per module, real loading/empty/error states and responsive behaviour from 390 px to 1440 px and beyond.

The product name, brand mark (an "M" monogram crossed by a vital-sign pulse), colour system and interface are original to this project.

---

## Features

### Authentication & Account Security

- Staff registration with a strong-password policy; new accounts start as **pending** and require administrator approval.
- Login with bcrypt password verification; rate limiting on failed sign-ins (10 per IP per 15 minutes) and registrations.
- Short-lived JWT **access tokens** (15 minutes by default) held in frontend memory only.
- JWT **refresh token** in an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/auth`; refresh-token rotation on every use.
- Server-side token revocation (`revoked_tokens`) on logout, rotation and password change; `token_version` bumps invalidate all sessions on block/password change.
- Every authenticated request re-checks the account in MySQL, so blocked/rejected accounts cannot keep using previously issued JWTs.
- Current-user endpoint, own-profile update, password change, meaningful 401/403 messages and automatic session-expiry handling.
- Pending, rejected and blocked accounts are distinguished with clear messages.

### Roles

| Capability | Hospital Staff | System Administrator |
| --- | :---: | :---: |
| Dashboard, appointments, doctors, departments, patients | ✓ | ✓ |
| Cabins, admissions/discharges, surgical operations | ✓ | ✓ |
| Billing, invoices, payments and printable invoices | ✓ | ✓ |
| Own profile and password | ✓ | ✓ |
| Approve / reject registrations | — | ✓ |
| Create, edit, block and unblock accounts | — | ✓ |
| View audit logs | — | ✓ |

Role checks exist in both the interface and the backend (`requireRole('admin')`). The backend always reads the current role from the database rather than trusting the token claim.

### Core Modules

- **Dashboard** — a focused live snapshot: today's operational position (appointments, admitted patients, available cabins, upcoming operations), a four-item metric strip (patients, doctors, occupied cabins, outstanding balance), today's clinic schedule, a compact cabin-availability summary and a tabbed ward/theatre/activity ledger. Detailed trends live on a separate **Analytics** page.
- **Analytics** — real database-backed Recharts charts (patient registrations, appointments over time, revenue collected, cabin occupancy by type) with 7/30/90-day and custom date ranges, new registrations, appointment volume, collected revenue and occupancy metrics. Empty tables produce zero metrics and chart empty states — never fabricated values.
- **Doctors** — full CRUD, unique doctor code and license validation, search by name/license/specialization/code, department and availability filters, sorting and pagination, inline availability change, dedicated profile with a large portrait, statistics and upcoming schedule, and safe **archive/restore** that preserves history and blocks archiving while active assignments exist. Each doctor can have an optional **profile photo** (JPEG, PNG or WebP, max 2 MB) uploaded from the Add/Edit form with live preview, server-side signature/MIME validation, replace and remove support, persistent storage under `/uploads/doctors`, and an initials fallback whenever no photo is set or an image fails to load.
- **Departments** — complete CRUD in a single register-style list (code, description, location/phone, doctor count); deletion is refused while doctors or appointment history reference the department.
- **Patients** — registration, viewing, editing and safe archive/restore; collision-resistant generated patient IDs (`PT-YYYYMMDD-XXXXXXXX`); search by name/ID/phone, status and gender filters, sorting and pagination; longitudinal profile with tabs for **Overview, Appointments, Admissions, Operations and Billing history**.
- **Appointments** — interactive **month calendar** and sortable/filterable **list view**; searchable patient selector, department/doctor/status/date filters; booking, rescheduling, completion, cancellation and no-show; server-side conflict detection against both doctors' and patients' scheduled appointments **and** operations; advisory locks serialise concurrent bookings.
- **Cabins & beds** — visual occupancy grid grouped by floor and cabin type; occupancy summary; CRUD with unique cabin numbers; maintenance toggling; occupied cabins cannot be changed or deleted; cabins with admission history are protected from deletion.
- **Admissions** — admission workflow with automatic patient/cabin status updates in one transaction; discharge workflow releases the cabin and records a discharge summary; row-level locks (`SELECT … FOR UPDATE`) prevent double allocation under concurrent requests (verified by a concurrency test).
- **Surgical operations** — schedule, edit, complete and cancel; upcoming, completed, cancelled and all views; conflict detection against scheduled appointments and operations for both surgeon and patient; cost captured for billing; hairline summary strip and "next procedure" strip.
- **Billing & invoices** — financial summary (billed, collected, outstanding, overdue), invoice creation with manual lines and automatic cabin/operation charges from a discharged admission, editing of unpaid invoices, full payment recording with an append-only payment history, overdue filtering, delete-unpaid protection, payment history tab, and a clean printable A4 invoice sheet. All money is stored as `DECIMAL(12,2)` and computed with integer cents / `BigInt` — never floating point.
- **Staff & access** — pending-approval queue, account creation with a generated one-time temporary password, edit role/name/email, block/unblock with session revocation, self-protection and final-active-administrator protection.
- **Audit log** — administrator-only, read-only timestamped trail with search, action/resource/user/date filters and pagination.
- **Notifications** — real, user-targeted events (account requests, approvals, admissions, discharges, bookings, operations, invoices, payments) with unread counts, mark-one-read and mark-all-read (optimistic with rollback).
- **Global search** — debounced header lookup across active patients, doctors, invoices and cabins, with a keyboard shortcut (`⌘K` / `Ctrl K`).

### Experience & Accessibility

- Custom Material UI theme in a flat “clinical operations ledger” style — navy `#16324F` / sidebar `#0E2438`, medical teal `#0D9488`, blue `#2563EB`, canvas `#F2F5F9`; hairline-ruled 10 px cards, 6 px controls, 4 px chips, dense tables, composite `MetricStrip` ledgers; Manrope headings + Inter body fonts bundled locally (no external font requests).
- Collapsible deep-navy sidebar (244 px expanded / 72 px collapsed, preference persisted) with grouped navigation, teal active bar, pending-approval badge and dark mobile drawer.
- Header with breadcrumbs, global search, current date, notification center and profile dropdown.
- Skeleton loaders, empty states, retryable error states, confirmation dialogs, snackbar feedback, debounced live search, background refetching and network-offline banner.
- Visible focus styles, labelled controls, keyboard-operable calendar cells and dialogs, and `prefers-reduced-motion` support that disables non-essential animation.
- Responsive verification at 1440 px, 1280 px, 820 px tablet and 390 px mobile widths.

---

## Technology Stack

### Frontend

| Package | Version (resolved in lockfile) | Purpose |
| --- | --- | --- |
| React | 18.3.1 | UI library |
| Vite | 6.4.6 | Dev server and production build |
| TypeScript | 5.6.3 | Static typing |
| React Router | 6.30.6 | Client-side routing and route guards |
| Material UI (`@mui/material`) | 6.5.0 | Accessible component foundation with extensive theme customisation |
| TanStack Query | 5.108.9 | Server-state caching, retries, background refetching, optimistic updates |
| Axios | 1.22.0 | API client with in-memory token and refresh interceptor |
| React Hook Form + Zod | 7.94.0 / 3.25.76 | Form state and client-side validation |
| Recharts | 2.15.4 | Database-backed dashboard charts |
| Lucide React | 0.468.0 | Icon system |
| date-fns | 4.4.0 | Date formatting/calculation |
| @fontsource-variable/inter, @fontsource-variable/manrope | 5.x | Self-hosted variable fonts |

### Backend

| Package | Version (resolved in lockfile) | Purpose |
| --- | --- | --- |
| Node.js | 22.23.5 (tested) | Runtime |
| Express | 4.22.3 | REST API framework |
| TypeScript | 5.9.3 | Static typing |
| MySQL2 | 3.27.0 | Promise-based MySQL driver, prepared/parameterised queries |
| jsonwebtoken | 9.0.3 | JWT access/refresh tokens |
| bcryptjs | 2.4.3 | bcrypt password hashing (pure JS, no native build step) |
| Helmet | 8.3.1 | HTTP security headers |
| express-rate-limit | 7.5.1 | Login, registration and broad API rate limiting |
| Zod | 3.25.76 | Request validation in validators and middleware |
| dotenv | 16.x | Environment configuration |
| swagger-ui-express + yaml | 5.0.1 / 2.x | Interactive OpenAPI 3.0 documentation |
| Jest + ts-jest + Supertest | 29.7.0 / 29.4.15 / 7.3.2 | Unit and functional API tests |

### Database

- MySQL 8.4 (tested against 8.4.9), InnoDB, `utf8mb4_unicode_ci`.
- 14 tables, foreign keys, unique constraints, check constraints, composite indexes, transactions, row-level locking and named advisory locks.

---

## Architecture

Medora HMS uses a strict three-tier architecture with independent deployable applications.

```mermaid
flowchart LR
    Browser["Browser<br/>React 18 SPA"] -->|"HTTPS JSON /api/*<br/>Bearer access token + HttpOnly refresh cookie"| Express["Express REST API<br/>routes → controllers → services → repositories"]
    Express -->|"Parameterised SQL / transactions"| MySQL[("MySQL 8 · InnoDB<br/>14 tables")]
    Swagger["Swagger UI<br/>/api/docs"] --- Express
```

- **Presentation tier (frontend):** React SPA with route-level code splitting. TanStack Query owns server state; React Hook Form + Zod own form state; `AuthContext` owns the in-memory access token and current user. No server-side templates are used.
- **Application tier (backend):** Express routes map HTTP to controllers; controllers are thin; services implement business rules, transactions, audit logging and notifications; repositories contain SQL. Middleware handles security headers, CORS, rate limits, cookie-client verification, JWT authentication, role authorisation, Zod validation and centralised error serialisation.
- **Data tier:** MySQL with InnoDB transactions, foreign keys, unique constraints, indexes and check constraints.

See [`docs/System_Design.md`](docs/System_Design.md) for architecture diagrams, ER diagram, normalisation analysis, API specification, authentication sequence, wireframes and implementation details.

---

## Project Structure

```text
Medora-HMS/
├── backend/
│   ├── openapi.yaml                 # OpenAPI 3.0 spec (68 operations, 45 paths)
│   ├── src/
│   │   ├── config/                  # env, MySQL pool, upload paths, Swagger loader
│   │   ├── controllers/             # thin HTTP handlers
│   │   ├── middleware/              # auth/RBAC, validation, multipart upload, rate limits, CSRF guard, error handler
│   │   ├── repositories/            # parameterised SQL and row mapping
│   │   ├── routes/                  # /api/* route definitions
│   │   ├── scripts/                 # db:init, db:migrate, create-admin
│   │   ├── services/                # business rules, transactions, audit, notifications
│   │   ├── types/                   # shared backend types
│   │   ├── utils/                   # AppError, money (BigInt cents), scheduling, JWT, bcrypt, codes, doctorPhoto, http
│   │   ├── validators/              # Zod request schemas
│   │   ├── app.ts                   # Express application factory
│   │   └── server.ts                # HTTP server + graceful shutdown
│   ├── uploads/doctors/             # fictional demo portraits (tracked); runtime uploads git-ignored
│   ├── tests/
│   │   ├── unit/                    # 53 unit tests (8 suites)
│   │   ├── functional/              # 30 API tests against isolated medora_hms_test DB
│   │   └── helpers/testDatabase.ts
│   ├── jest.config.js
│   ├── tsconfig.json
│   ├── .env.example
│   └── package.json / package-lock.json
├── frontend/
│   ├── public/favicon.svg
│   ├── src/
│   │   ├── assets/                  # reserved for static assets
│   │   ├── components/              # brand, common UI, layout (sidebar/header/search/notifications), forms
│   │   ├── contexts/                # AuthContext, ToastContext
│   │   ├── features/                # module form/detail drawers and dashboard charts
│   │   ├── hooks/                   # useDebouncedValue, useOnlineStatus, useDocumentTitle
│   │   ├── layouts/                 # AuthLayout, AppLayout
│   │   ├── pages/                   # auth, dashboard, appointments, doctors, patients, cabins, admissions,
│   │   │                            # operations, billing, departments, admin, profile, 404
│   │   ├── services/                # Axios client + typed API modules
│   │   ├── styles/global.css        # global styles, print layout, reduced-motion rules
│   │   ├── theme/theme.ts           # custom Material UI theme
│   │   ├── types/                   # shared TypeScript DTOs
│   │   ├── utils/                   # formatting, money, errors, status helpers
│   │   ├── App.tsx                  # lazy routes and guards
│   │   └── main.tsx                 # providers and entry point
│   ├── index.html
│   ├── vite.config.ts
│   ├── .env.example
│   └── package.json / package-lock.json
├── database/
│   ├── schema.sql                   # 14 InnoDB tables, constraints, indexes
│   ├── seed.sql                     # fictional demonstration data, relative to CURDATE()
│   └── migrations/                  # non-destructive SQL migrations (profile photos, Doctor role, consultations)
├── docs/
│   ├── diagrams/                    # Mermaid sources (ER, use case, architecture, auth sequence)
│   │   └── wireframes/              # 5 editable SVG UI wireframes
│   ├── screenshots/                 # real screenshots captured at 1440/1280/820/390 px
│   ├── SRS.md                       # Software Requirements Specification (.docx editable copy included)
│   ├── System_Design.md             # System Design and Development Report (.docx included)
│   ├── Test_Report.md               # Test Report (.docx included)
│   └── Presentation_Outline.md      # Presentation outline, demo script, Q&A (.pptx included)
├── .gitignore
├── package.json                     # convenience root scripts (no extra dependencies)
└── README.md
```

---

## Prerequisites

- **Node.js 20+** (tested on Node 22.23.5) and npm 10+
- **MySQL 8.0+** (tested on MySQL 8.4.9) running locally or reachable over the network
- Git
- A modern browser (Chrome, Edge, Firefox or Safari)

---

## Quick Start

```bash
# 1. Install backend and frontend dependencies (root convenience scripts)
npm run install:all

# 2. Create backend/.env from backend/.env.example and set your MySQL credentials + JWT secrets

# 3. Create the database, apply schema.sql and load fictional demo data
#    (non-destructive: does nothing if the database already has tables)
npm run db:init

# 4. Terminal A — start the API on http://localhost:4000
npm run dev:backend

# 5. Terminal B — start the web client on http://localhost:5173
npm run dev:frontend
```

Open **http://localhost:5173** and sign in with a development demo account (below), or open **http://localhost:4000/api/docs** for Swagger UI.

> The root `package.json` only forwards commands to the two independent applications. Each application can also be installed, run, built and tested entirely on its own.

---

## MySQL Setup

1. Start MySQL:

   ```bash
   # macOS (Homebrew example)
   brew services start mysql
   # or
   mysql.server start
   ```

2. Verify access with a user that can create/drop databases during development:

   ```bash
   mysql -u root -p -e "SELECT VERSION();"
   ```

3. Configure `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` and `DB_TEST_NAME` in `backend/.env`.

4. Initialize automatically (recommended):

   ```bash
   cd backend
   npm run db:init      # Safe init: create DB + schema + demo data only when the DB is empty
   npm run db:schema    # Safe init with empty schema only (no demo data)
   npm run db:migrate   # Non-destructive migrations for an existing database
   npm run db:reset -- --force   # Explicit destructive reset + demo data (requires --force)
   ```

   `db:init` and `db:schema` are **non-destructive by default**: if the configured database already contains tables, they report the table count and change nothing. A destructive reset requires both `--reset` and `--force` (`npm run db:reset -- --force`, from the repository root) and is refused when `NODE_ENV=production` unless `ALLOW_DB_RESET=true` is set deliberately. Demo seeding is refused when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true` is set. The scripts refuse to touch anything other than the configured development database name (`DB_NAME`) and tests always use the isolated `medora_hms_test` database.

   **Upgrading an existing database:** run `npm run db:migrate` (from the repository root or `backend/`). It applies the SQL files in `database/migrations/` that are not yet recorded in `schema_migrations`: `001_add_doctor_photo.sql` and `002_seed_demo_doctor_photos.sql` add/link doctor portraits; `003_doctor_role_and_profile_photos.sql` and `004_medical_history_and_consultations.sql` add the Doctor role, profile photos, medical summary fields and consultation tables; `005_seed_demo_doctor_account.sql` is intentionally a no-op retained for migration-history compatibility (ordinary migrations never create demo credentials); and `006_security_privacy_workflow_hardening.sql` adds notification resource metadata, optimistic clinical-summary versioning and clinical change history; `007_notification_patient_context.sql` records each notification's original patient context for reassignment-safe Doctor authorization. No table is dropped or truncated, existing rows and custom photos are preserved, and the command is safe to repeat. Fresh installs via `db:init`, `db:seed` or `schema.sql`/`seed.sql` already include the schema, demo doctor photos and development demo accounts. To add the documented development Doctor demo login explicitly to an existing development database, run `npm run seed-demo-doctor` (refuses production unless `ALLOW_DEMO_SEED=true` is set intentionally and never duplicates/overwrites accounts).

5. Or initialize manually with the MySQL client:

   ```bash
   mysql -u root -p -e "CREATE DATABASE medora_hms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   mysql -u root -p medora_hms < database/schema.sql
   mysql -u root -p medora_hms < database/seed.sql
   ```

**Empty database behaviour:** you can run `schema.sql` without `seed.sql` (e.g. `npm run db:schema`). The application then starts with zero records: dashboards show zeros/empty states, and the first administrator must be created with `npm run create-admin -- ...`. `schema.sql` starts with `DROP TABLE IF EXISTS` statements so a **manual** `mysql < database/schema.sql` on an existing database will erase its tables — use `db:init` (safe) or a new database name unless you intend a reset.

**Schema overview (14 tables):** `users`, `departments`, `doctors`, `patients`, `appointments`, `cabins`, `admissions`, `operations`, `invoices`, `invoice_items`, `invoice_payments`, `activity_logs`, `revoked_tokens`, `notifications`. See `docs/System_Design.md` for the ER diagram and 3NF analysis.

---

## Environment Configuration

Never commit real secrets. `.gitignore` excludes `.env` and local environment files; only `.env.example` files are tracked.

### Backend — `backend/.env` (copy from `backend/.env.example`)

| Variable | Example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Use `production` to enforce strict secret checks |
| `PORT` | `4000` | API port |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated list of allowed CORS origins |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | MySQL connection |
| `DB_USER` / `DB_PASSWORD` | `root` / *(empty locally)* | Use a dedicated least-privilege user in production |
| `DB_NAME` | `medora_hms` | Development database |
| `DB_TEST_NAME` | `medora_hms_test` | Isolated test database (dropped/recreated by tests) |
| `JWT_ACCESS_SECRET` | 96-char random hex | ≥ 32 chars; must differ from refresh secret |
| `JWT_REFRESH_SECRET` | different 96-char random hex | ≥ 32 chars |
| `JWT_ACCESS_EXPIRES_MINUTES` | `15` | Short-lived access tokens |
| `JWT_REFRESH_EXPIRES_DAYS` | `7` | Refresh cookie lifetime |
| `BCRYPT_ROUNDS` | `12` | bcrypt work factor (4–15) |
| `COOKIE_SECURE` | `false` (defaults to `true` in production) | Must be `true` for HTTPS production deployments |
| `TRUST_PROXY` | `0` | Number of trusted reverse-proxy hops (e.g. `1` behind Nginx/Render) so rate limits and audit logs see real client IPs |
| `UPLOAD_ROOT` *(optional)* | `backend/uploads` | Persistent directory for uploaded doctor photos; use a mounted volume in production |

Generate secrets with `openssl rand -hex 48`. In production the backend refuses to start when JWT secrets are shorter than 32 characters, identical, or when `DB_PASSWORD` is empty.

### Frontend — `frontend/.env` (optional; copy from `frontend/.env.example`)

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | In development, Vite proxies `/api` and `/uploads` to `http://localhost:4000` (see `vite.config.ts`). For separately hosted production builds set the full API base URL, e.g. `https://api.example.edu/api`, and serve `/uploads` from the backend host (or the same reverse-proxy origin). |
| `VITE_SHOW_DEMO_CREDENTIALS` | `true` in dev | Demo account hints only render in Vite dev mode. They are never shown in production builds. |

---

## Backend Installation & Running

```bash
cd backend
npm install          # uses package-lock.json
cp .env.example .env # edit DB credentials and JWT secrets
npm run db:init      # schema + demo data (non-destructive when the DB already has tables)
npm run db:migrate   # optional: apply incremental migrations to an existing database
npm run dev          # tsx watch, http://localhost:4000
```

Production build and start:

```bash
npm run build        # tsc → dist/
npm start            # node dist/server.js
```

Useful scripts:

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server with auto-reload |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run compiled server |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:init` | Safe init: create DB + schema + demo seed only when empty; never drops existing data |
| `npm run db:schema` | Safe init with empty schema only (no demo seed) |
| `npm run db:migrate` | Non-destructive: apply unapplied SQL files from `database/migrations/` in order, tracked in `schema_migrations`; never drops data |
| `npm run db:reset -- --force` | Destructive: drop/recreate DB, apply schema and demo seed (requires `--force`; blocked in production without `ALLOW_DB_RESET=true`) |
| `npm run create-admin -- --name "…" --email "…" --password "…"` | Production-safe bootstrap of the first administrator (no default password) |
| `npm run seed-demo-doctor` | Explicit development-only opt-in that adds the documented Doctor demo login to an existing database; refuses production without `ALLOW_DEMO_SEED=true` |
| `npm test` | Run unit + functional tests |
| `npm run test:unit` / `npm run test:functional` | Run one test project |
| `npm run test:coverage` | Run tests with coverage collection |

API base URL: `http://localhost:4000/api`  
Health check: `GET http://localhost:4000/api/health`

---

## Frontend Installation & Running

```bash
cd frontend
npm install          # uses package-lock.json
npm run dev          # Vite dev server, http://localhost:5173 (proxies /api → :4000)
```

Production build and preview:

```bash
npm run build        # tsc --noEmit && vite build → dist/
npm run preview      # http://localhost:4173
```

`dist/` can be served by any static host (Nginx, university server, container). When the frontend and API are on different origins, set `VITE_API_URL` at build time, configure `CLIENT_URL` in the backend to the exact frontend origin, and serve over HTTPS with `COOKIE_SECURE=true`.

---

## Demo Data & Demo Administrator Setup

### Development demo accounts (created only by `database/seed.sql`)

| Role | Email | Password | Notes |
| --- | --- | --- | --- |
| System Administrator | `admin@medora.health` | `Admin@12345` | Full access, approvals, audit log |
| Hospital Staff | `staff@medora.health` | `Staff@12345` | Clinical, scheduling and billing operations |
| Doctor | `aisha.rahman@medora.health` | `Doctor@12345` | Linked to clinical doctor `DOC-1001`; scoped clinical workspace, assigned patients and consultation notes |
| Pending staff | `priya.raman@medora.health` | `Demo@12345` | Demonstrates the approval queue (cannot sign in until approved) |

In local dev mode the login page offers a collapsible **Development demo accounts** helper. These credentials are development fixtures — never ship them to a real deployment. Change or remove demo accounts before any real use. Ordinary migrations do not create these accounts; use the explicit development seed or `npm run seed-demo-doctor` for an existing database.

### Seed data

`database/seed.sql` inserts 100% fictional records with dates relative to `CURDATE()`/`NOW()` so the live demo always has "today" appointments, upcoming operations, active admissions and recent payments:

- 7 users (admin, staff, active Doctor linked to `DOC-1001`, 2 pending, blocked, rejected) · 6 departments · 11 doctors (available, on leave, unavailable, archived), each seeded with an original fictional demo portrait (`backend/uploads/doctors/demo-DOC-*.png`)
- 18 patients, 18 cabins across 3 floors (6 occupied, 10 available, 2 maintenance)
- 12 admissions (6 active, 6 discharged) · 9 operations · 35 appointments · 14 invoices with 30 charge lines and 9 payments
- 26 audit entries and 10 real-event notifications

### Creating an administrator without seed data (production-safe)

```bash
cd backend
npm run create-admin -- --name "Hospital IT Lead" --email "lead@hospital.example" --password "Use-A-Strong-Unique-Password1!"
```

The script validates the password policy, hashes with bcrypt, creates an active `admin`, writes an audit entry and stores no default credentials. In production, use `npm run db:schema` (empty schema; demo seeding is refused in production unless `ALLOW_DEMO_SEED=true`) followed by `npm run create-admin -- ...`.

---

## Testing

All automated tests use the isolated `medora_hms_test` database (dropped and recreated at test start; truncated before each functional test). Rate limiters are bypassed when `NODE_ENV=test`.

```bash
cd backend
npm test                 # 9 suites · 83 tests
npm run test:unit        # 8 suites · 53 unit tests
npm run test:functional  # 1 suite  · 30 API tests
```

**Last executed results (22 December 2026, local environment):**

| Suite type | Suites | Tests | Passed | Failed |
| --- | ---: | ---: | ---: | ---: |
| Unit tests | 8 | 53 | 53 | 0 |
| Functional API tests | 1 | 30 | 30 | 0 |
| **Total** | **9** | **83** | **83** | **0** |

Unit tests cover bcrypt hashing and password policy (including the 72-byte limit), fixed-precision money arithmetic (`0.10 × 3 = 0.30`), date/time and cabin-stay billing rules, JWT signing/verification and tampering, code generation, request validation schemas, doctor photo signature/MIME/size validation and managed-path safety, scheduling helpers, dashboard range resolution and database reset safety guards. Functional tests (FT-01 … FT-28 plus FT-12b/FT-13b/FT-18b regressions) cover registration, login, invalid credentials, refresh rotation, atomic concurrent replay rejection, logout revocation, CSRF header enforcement, pending/rejected/blocked restrictions, role-based access, approval, self-protection, password change invalidation, department/doctor/patient/cabin CRUD, archive/restore safeguards, doctor photo upload/replace/remove with preview-to-persistence checks, orphan cleanup, size/type rejection, persistence across a fresh app instance and initials-friendly null photo paths, appointment conflict prevention, concurrent cabin double-allocation, operation cross-module conflicts, automatic cabin/operation billing, duplicate-billing prevention, cabin tariff protection for uninvoiced stays, payment protection, payment history, live dashboard aggregation on an empty and populated database, audit logs, notifications, global search and error handling.

Additional verification performed:

- Backend `npm run typecheck` and `npm run build` — success.
- Frontend `npm run typecheck` and `npm run build` — success (Vite production bundle).
- Browser QA in Chrome (Playwright-driven) at **1440 px, 1280 px, 820 px and 390 px** across 15 routes — no page errors, console errors, horizontal overflow or zero-size visible controls.
- End-to-end UI flows (login, global search, book/complete appointment, create/pay/print invoice, register patient, admit/discharge, invoice from admission, approve registration, create/delete department, edit invoice, sidebar collapse, notification read state) — all passed.
- Doctors directory & profile photo QA in Chrome (Playwright-driven) at 1440 px, 1280 px, 1200 px, 1024 px, 820 px and 390 px: KPI cards, combined department/specialization column, circular portraits, search/department/availability/archived filters, column sorting, pagination with rows-per-page, inline availability changes, Add doctor photo preview & client validation (type and 2 MB limit), upload persistence across reload, server-side rejection of a spoofed image, replace (old file removed), remove (initials fallback, file deleted), broken-URL fallback, and archive/restore — all passed. The dev database migration was also executed against the existing populated database twice; row counts and IDs were unchanged.

The full test plan, 27 observed functional cases, browser QA matrix, defects found/fixed and limitations are documented in [`docs/Test_Report.md`](docs/Test_Report.md).

---

## Swagger / API Documentation

- Interactive Swagger UI: **http://localhost:4000/api/docs**
- Raw OpenAPI JSON: **http://localhost:4000/api/docs.json**
- Source: [`backend/openapi.yaml`](backend/openapi.yaml) (OpenAPI 3.0.3 — 45 paths, 68 operations, reusable schemas and error responses)

In Swagger UI, call `POST /api/auth/login`, copy the returned `accessToken`, click **Authorize** and paste it to try protected endpoints.

### API groups (all under `/api`)

| Group | Base path | Highlights |
| --- | --- | --- |
| Auth | `/api/auth` | register, login, refresh, logout, me |
| Profile | `/api/profile` | get/update own profile, change password |
| Dashboard | `/api/dashboard` | live metrics, charts, worklists (`range` or `from`/`to`) |
| Notifications | `/api/notifications` | list, mark one read, mark all read |
| Search | `/api/search` | global quick lookup |
| Users (admin) | `/api/users` | list, create, get, update, approve, reject, block, unblock |
| Departments | `/api/departments` | list, get, create, update, delete (safe) |
| Doctors | `/api/doctors` | list/get/create/update, availability, archive, restore |
| Patients | `/api/patients` | list/get/create/update, archive, restore |
| Appointments | `/api/appointments` | list/calendar, get, create, update, status |
| Cabins | `/api/cabins` | list/summary, get, create, update, status, delete |
| Admissions | `/api/admissions` | list, get, create (admit), discharge |
| Operations | `/api/operations` | list, get, create, update, status |
| Invoices | `/api/invoices` | list, payments history, get, create, update, pay, delete |
| Activity logs (admin) | `/api/activity-logs` | filtered, paginated audit trail |

### Conventions

- **Success envelope:** `{ "success": true, "data": ..., "meta": ... }`
- **Error envelope:** `{ "success": false, "error": { "code": "MACHINE_CODE", "message": "Human-readable message", "details": [{ "field": "...", "message": "..." }] } }`
- **Status codes:** `200`, `201`, `204`, `400` (bad request / invalid ID / malformed JSON), `401` (missing/expired/revoked token), `403` (role, pending/blocked account, CSRF guard, CORS), `404`, `409` (conflicts: duplicate license/email, schedule conflicts, cabin occupied, duplicate billing, paid invoice immutable, last admin), `422` (Zod validation), `429` (rate limit), `500` (safe generic error).
- **Lists** support `page`, `limit`, `sortBy`, `sortOrder` plus module filters; Swagger lists each allowed `sortBy` value and the extra `meta` payload (`summary`, `counts`, `facets`).

---

## Security Summary

- **Password storage:** bcrypt hashes (`bcryptjs`, 12 rounds by default); hashes never appear in API responses.
- **Password policy:** 8–72 characters with uppercase, lowercase, number and special character; enforced by shared Zod schemas on registration, admin-created accounts and password change.
- **Tokens:** HS256 JWTs with issuer/audience checks; separate access and refresh secrets; short-lived access tokens (15 min); refresh tokens rotated on every refresh; JWT IDs (`jti`) tracked in `revoked_tokens`; `token_version` column invalidates all sessions on password change or blocking.
- **Token storage:** access token in JS memory only — no `localStorage`/`sessionStorage`; refresh token in an `HttpOnly; SameSite=Strict; Path=/api/auth` cookie (`Secure` when `COOKIE_SECURE=true`).
- **CSRF defence for cookie endpoints:** custom `X-Requested-With: medora-web` header required on `/api/auth/refresh` and `/api/auth/logout`, plus Origin allowlist check, strict SameSite cookie and locked-down CORS.
- **Immediate block enforcement:** every authenticated request re-loads the user from MySQL and checks status, role and `token_version`; previously issued JWTs stop working immediately when an admin blocks an account.
- **Authorisation:** `authenticate` + `requireRole('admin')` on all user-management and audit endpoints; role from database, not token.
- **SQL injection prevention:** all values use parameterised `?` placeholders; dynamic sort columns come from fixed whitelists; `LIKE` wildcards are escaped.
- **XSS:** React escapes rendered content by default; no `dangerouslySetInnerHTML`; API returns JSON only.
- **Request validation:** Zod schemas validate body and query parameters server-side, including cross-field rules (password confirmation, emergency contact pairing, date ranges, positive money, duration slots, unknown-field rejection with `.strict()`).
- **Rate limiting:** 10 failed logins per IP per 15 min, 10 registrations per hour, 1,000 API requests per 15 min; consistent 429 error envelope.
- **Uploads:** doctor photos are validated on both client and server; the server ignores client MIME/extension claims, checks real file signatures (JPEG/PNG/WebP) against the declared MIME type, caps size at 2 MB in memory before writing, stores files under random UUID names with server-chosen extensions in a dedicated directory, never accepts SVG/HTML/scripts, and serves them with `X-Content-Type-Options: nosniff` and a restrictive CSP. Replaced/removed uploads are deleted only after the DB transaction commits, and only server-generated filenames are eligible for deletion (seeded demo portraits are preserved).
- **Headers & CORS:** Helmet (CSP disabled only for Swagger UI inline scripts; HSTS/noSniff/frameguard/referrer policy enabled), `x-powered-by` removed, CORS restricted to configured origins with credentials.
- **Safe errors:** central error handler returns known operational errors; unexpected errors are logged server-side and returned as generic 500 responses.
- **Secrets:** `.env` ignored; `.env.example` contains placeholders; production startup rejects weak/missing secrets and empty DB password.
- **Admin safeguards:** cannot block own account, cannot change own admin role, final active administrator cannot be blocked/demoted, admin-created temporary passwords shown once and never stored in plaintext.

---

## Deployment Information

The project is deployment-ready as two independent Node/static applications plus MySQL. **No cloud deployment has been performed as part of this repository**, so no live public URL is claimed.

Recommended topology:

| Component | Suggested hosting | Notes |
| --- | --- | --- |
| MySQL 8 | Managed MySQL (e.g. university DB server, cloud RDS) | Private network, automated backups, least-privilege app user |
| Backend API | Node 20/22 process behind HTTPS reverse proxy (Nginx, Render, Railway, Azure App Service, etc.) | `npm ci && npm run build && npm start`; set `NODE_ENV=production`, strong JWT secrets, `DB_PASSWORD`, `COOKIE_SECURE=true`, `CLIENT_URL=https://your-frontend`; mount a persistent volume at `backend/uploads` (or set `UPLOAD_ROOT`), back it up alongside MySQL, and proxy `/uploads` to the API |
| Frontend SPA | Static hosting / CDN (Nginx, Vercel, Netlify, etc.) | `npm ci && VITE_API_URL=https://api.example.edu/api npm run build`; serve `frontend/dist`, rewrite unknown paths to `index.html` for client-side routing |
| Database schema | Run once during provisioning; `npm run db:migrate` for upgrades | `npm run db:schema` then `npm run create-admin -- ...`; never load `seed.sql` into production |

Production checklist:

1. Generate two independent 48-byte hex JWT secrets.
2. Use a dedicated MySQL user limited to the application database (no `DROP DATABASE` in production; apply pending changes with `npm run db:migrate` after reviewing them).
3. Mount persistent storage for uploaded doctor photos (`backend/uploads/doctors` or `UPLOAD_ROOT`) and include it in backups.
4. Terminate TLS at the proxy; ensure the refresh cookie is `Secure` and the frontend/API share a site (or use appropriate `SameSite`/domain configuration).
5. Configure SMTP/monitoring externally if required (not included; notifications are in-app only).
6. Rotate demo credentials/remove demonstration users.
7. Back up MySQL and the uploads directory regularly; the app uses transactions, but backups remain essential.

---

## Documentation & Screenshots

| Document | Contents |
| --- | --- |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Specification: overview, problem, objectives, scope, roles, functional and non-functional requirements, use case diagram and specifications, glossary. Editable `docs/SRS.docx` also included. |
| [`docs/System_Design.md`](docs/System_Design.md) | Three-tier architecture, ER diagram, 3NF normalisation analysis, API specification, authentication workflow, UI wireframes, key implementation details, security and deployment design. Editable `docs/System_Design.docx` also included. |
| [`docs/Test_Report.md`](docs/Test_Report.md) | Test plan, 41 unit tests, 27 functional test cases with expected/observed results, browser QA matrix, defects found/fixed with severity, limitations. Editable `docs/Test_Report.docx` also included. |
| [`docs/Presentation_Outline.md`](docs/Presentation_Outline.md) | Slide-by-slide outline, 10-minute live demonstration script, potential defense questions and answers. Editable `docs/Medora_HMS_Presentation.pptx` also included. |
| [`docs/diagrams/`](docs/diagrams/) | Mermaid sources for ER, use case, architecture and authentication sequence diagrams; five editable SVG wireframes. |
| [`docs/screenshots/`](docs/screenshots/) | Real screenshots of the implemented UI at desktop, 1280 px, tablet and mobile widths. |

Selected screenshots:

| Login (1440 px) | Dashboard (1440 px) |
| --- | --- |
| ![Login](docs/screenshots/01-login-1440.png) | ![Dashboard](docs/screenshots/02-dashboard-1440.png) |

| Appointments calendar | Billing & invoices |
| --- | --- |
| ![Appointments calendar](docs/screenshots/03-appointments-calendar-1440.png) | ![Billing](docs/screenshots/12-billing-1440.png) |

| Cabins & beds | Patient profile |
| --- | --- |
| ![Cabins](docs/screenshots/09-cabins-1440.png) | ![Patient profile](docs/screenshots/08-patient-profile-1440.png) |

---

## Git History & Team Contributions

The repository is initialized with Git and contains genuine, chronological commits that follow the actual development sequence (no backdated commits, no fabricated history). Each commit contains real work: scaffold and schema, backend API, OpenAPI + tests, frontend foundation, each functional module, documentation, wireframes, editable reports, screenshots and QA fixes.

**Important academic-integrity note:** the commits currently in this repository were authored by one Git identity available in the build environment (`A K M Jayed`). A second team member was **not** impersonated and no fake commits were created in another person's name. The course requires contributions from two team members; the second member must make genuine, attributable commits (using their own Git identity) before submission. Suitable genuine tasks for a second member include:

- Write and defend the SRS use-case specifications and glossary, then commit under their own identity.
- Build the editable presentation deck and present the live architecture/database sections.
- Add an additional integration test suite (e.g. department conflict edge cases or invoice summary filtering) and fix any issue it reveals.
- Perform an independent UI copy/accessibility review (keyboard navigation, contrast) and commit concrete improvements.
- Prepare deployment configuration for the university environment (reverse proxy, environment template, CI workflow) and verify it.

A sample contribution split for the existing work: **Member A** — database schema, backend API, security, tests, frontend implementation; **Member B** — requirements analysis, wireframes, independent test execution, documentation review, presentation, deployment verification. Adjust this split to reflect what each member actually does, and never attribute work that was not performed.

---

## Project Limitations & Future Work

- **Payments are recorded, not processed:** no payment gateway integration; "Mark as paid" records a full payment and method/reference. Partial payments, refunds and credit notes are not implemented.
- **Single currency (CNY ¥)** is displayed; amounts are stored as exact `DECIMAL(12,2)` and no currency conversion exists.
- **In-app notifications only:** no email/SMS/push delivery.
- **Single hospital / single timezone:** the system models one hospital site and uses server/local time without timezone conversion.
- **Appointment calendar** displays up to 200 appointments per month range; very high-volume months would need virtualisation or server-side day aggregation.
- **No real-time websockets:** notifications refresh on a 30-second interval and on focus/action; data is refetched after mutations.
- **Password reset** is administrator-assisted only (no self-service email reset).
- **Doctor profile photos only:** uploads are limited to optional doctor portraits (JPEG/PNG/WebP, max 2 MB) with initials fallback; general document attachments (e.g. lab reports, consent forms) are not implemented, and printable invoices are generated from structured data.
- **Testing scope:** 83 automated backend tests and Playwright browser QA on Chromium; no sustained load testing, penetration testing, or multi-browser matrix was executed. Rate-limit 429 paths are implemented but disabled in test mode, so they were not asserted by automated tests. Uploaded images are signature/MIME validated but not re-encoded (no image-processing dependency).
- **Production hardening ideas:** audit log tamper-evidence (hash chaining), granular permissions, paginated audit export, Docker/CI pipeline, advanced migration tooling (rollback/dry-run), virus scanning or image re-encoding for uploads, structured logging/metrics.
- **Deployment:** deployment guidance is provided, but no live cloud deployment was performed in this workspace.

---

## Open-Source Attribution

This project uses the following open-source packages under their respective licenses (see each package's `LICENSE` in `node_modules` after installation and `package-lock.json` for exact versions):

- **React, React DOM, React Router, Vite** — MIT License
- **Material UI (`@mui/material`, `@emotion/*`)** — MIT License
- **TanStack Query** — MIT License
- **Axios** — MIT License
- **React Hook Form** — MIT License
- **Zod** — MIT License
- **Recharts** — MIT License
- **Lucide** icons — ISC License
- **date-fns** — MIT License
- **Inter** and **Manrope** fonts via `@fontsource-variable/*` — SIL Open Font License 1.1
- **Express, Helmet, express-rate-limit, cors, cookie-parser, dotenv, jsonwebtoken, bcryptjs, mysql2, multer, swagger-ui-express, yaml** — MIT / Apache-2.0 / BSD licenses as declared by their packages
- **TypeScript, Jest, ts-jest, tsx, Supertest** — Apache-2.0 / MIT licenses

All product names, brand marks, UI layouts, database design and source code specific to **Medora HMS** were created originally for this course project. The fictional hospital name, addresses, emails (`.example` domains), patients and staff are not real. No proprietary healthcare software interface was copied.
