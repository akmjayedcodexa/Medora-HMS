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

- Configurable public registration (`REGISTRATION_ENABLED`; enabled for local development, disabled by default in production). Development preserves the pending-approval workflow; production administrators create/invite accounts from Staff & access.
- Login with bcrypt verification, timing-safe unknown-account comparison, IP and account failure rate limits, and clear pending/rejected/blocked messages.
- Short-lived JWT **access tokens** (15 minutes by default) held in frontend memory only; `HttpOnly; SameSite=Strict; Path=/api/auth` refresh cookie (`Secure` in production) with rotation, replay rejection and server-side revocation. Tokens carry signed assurance claims (`authTime`, `amr`, `mfaAt`); refresh preserves the original authentication time and can never satisfy recent-auth checks.
- Temporary-password accounts receive a password-change-scoped token only; operational APIs and refresh are blocked until the password is replaced, then all temporary/old sessions are revoked.
- TOTP multi-factor authentication (`otplib`) with QR/manual setup, AES-256-GCM encrypted secrets, one-time recovery-code hashes, restricted short-lived pre-auth challenges, replay/attempt protection, mandatory enrollment for production administrators (optional/configurable for staff and doctors), and atomic `token_version` revocation on enrollment, recovery-code use, disable/reset or security changes. Sensitive actions (password change, email change, admin role/password/MFA actions) require current password + fresh MFA step-up; middleware rejects password-only tokens for MFA-enabled or MFA-required accounts.
- Enumeration-resistant password recovery: optional SMTP delivery (async tracked delivery, uniform generic responses and timing baseline, single-use hashed expiring tokens in URL fragments `/reset-password#token=...`, sanitized delivery-failure logs) plus administrator-assisted temporary-password recovery; password reset revokes sessions but never bypasses MFA.
- Secure email changes: ordinary profile/account updates reject email differences; self-service changes require password + MFA step-up, email new-address ownership via a single-use hashed fragment link (`/confirm-email-change#token=...`), update linked Doctor email, revoke sessions/reset tokens/challenges and notify the old address. When SMTP is disabled, administrators can change an account email only after admin password + MFA step-up.
- Session management: self-service sign out all sessions, administrator session revocation, role-change/MFA-policy/block/password-change/email-change invalidation, and audit coverage for security events.
- Development-only demo login helper is loaded from a backend development-only route and is absent from production bundles/config; production startup rejects demo flags/placeholder secrets and unsafe defaults.
- Current-user endpoint, own-profile update, password change, meaningful 401/403 messages, automatic session-expiry handling and production CSP/HSTS/no-store headers.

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

The **Doctor** role is a scoped clinical workspace: doctors see their own dashboard, assigned/care-related patients, clinical summaries and consultation notes, but cannot access billing, financial fields, user administration or unassigned patients. Role checks exist in both the interface and backend; the backend always reads the current role/status from MySQL rather than trusting token claims.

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
- 21 tables (14 core business tables + security/workflow tables), foreign keys, unique constraints, check constraints, composite indexes, transactions, row-level locking and named advisory locks.

---

## Architecture

Medora HMS uses a strict three-tier architecture with independent deployable applications.

```mermaid
flowchart LR
    Browser["Browser<br/>React 18 SPA"] -->|"HTTPS JSON /api/*<br/>Bearer access token + HttpOnly refresh cookie"| Express["Express REST API<br/>routes → controllers → services → repositories"]
    Express -->|"Parameterised SQL / transactions"| MySQL[("MySQL 8 · InnoDB<br/>21 tables")]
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
│   ├── schema.sql                   # 21 InnoDB tables, constraints, indexes
│   ├── seed.sql                     # fictional demonstration data, relative to CURDATE()
│   └── migrations/                  # non-destructive SQL migrations (photos, Doctor role, consultations, security)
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

- **Node.js 22 LTS or newer** (tested on Node 22.23.5) and npm 10+
- **MySQL 8.0+** (tested on MySQL 8.4.9) running locally or reachable over the network
- Git
- A modern browser (Chrome, Edge, Firefox or Safari)

---

## Quick Start

```bash
# 1. Install backend and frontend dependencies (root convenience scripts)
npm run install:all

# 2. Create backend/.env from backend/.env.example and set your MySQL credentials + JWT secrets
#    (DEMO_CREDENTIALS_ENABLED=true enables the local-only login helper; leave false/omit for production)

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

   **Upgrading an existing database:** run `npm run db:migrate` (from the repository root or `backend/`). It applies the SQL files in `database/migrations/` that are not yet recorded in `schema_migrations`: `001_add_doctor_photo.sql` and `002_seed_demo_doctor_photos.sql` add/link doctor portraits; `003_doctor_role_and_profile_photos.sql` and `004_medical_history_and_consultations.sql` add the Doctor role, profile photos, medical summary fields and consultation tables; `005_seed_demo_doctor_account.sql` is intentionally a no-op retained for migration-history compatibility (ordinary migrations never create demo credentials); and `006_security_privacy_workflow_hardening.sql` adds notification resource metadata, optimistic clinical-summary versioning and clinical change history; `007_notification_patient_context.sql` records each notification's original patient context for reassignment-safe Doctor authorization; `008_production_security_hardening.sql` adds forced password-change/MFA fields, MFA recovery codes, `auth_challenges` and `password_reset_tokens`; and `009_email_change_verification.sql` adds the hashed `email_change_tokens` table. No table is dropped or truncated, existing rows and custom photos are preserved, and the command is safe to repeat. Fresh installs via `db:init`, `db:seed` or `schema.sql`/`seed.sql` already include the schema, demo doctor photos and development demo accounts. To add the documented development Doctor demo login explicitly to an existing development database, run `npm run seed-demo-doctor` (refuses production unless `ALLOW_DEMO_SEED=true` is set intentionally and never duplicates/overwrites accounts).

5. Or initialize manually with the MySQL client:

   ```bash
   mysql -u root -p -e "CREATE DATABASE medora_hms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
   mysql -u root -p medora_hms < database/schema.sql
   mysql -u root -p medora_hms < database/seed.sql
   ```

**Empty database behaviour:** you can run `schema.sql` without `seed.sql` (e.g. `npm run db:schema`). The application then starts with zero records: dashboards show zeros/empty states, and the first administrator must be created with `npm run create-admin -- ...`. `schema.sql` starts with `DROP TABLE IF EXISTS` statements so a **manual** `mysql < database/schema.sql` on an existing database will erase its tables — use `db:init` (safe) or a new database name unless you intend a reset.

**Schema overview (21 tables):** core tables `users`, `departments`, `doctors`, `patients`, `appointments`, `cabins`, `admissions`, `operations`, `invoices`, `invoice_items`, `invoice_payments`, `activity_logs`, `revoked_tokens`, `notifications`; clinical extensions `consultations`, `consultation_revisions`, `patient_clinical_history`; and security/workflow tables `auth_challenges`, `user_mfa_recovery_codes`, `password_reset_tokens`, `email_change_tokens` plus `schema_migrations`. See `docs/System_Design.md` for the ER diagram and 3NF analysis.

---

## Environment Configuration

Never commit real secrets. `.gitignore` excludes `.env` and local environment files; only `.env.example` files are tracked.

### Backend — `backend/.env` (copy from `backend/.env.example`)

Key variables (full production rules and examples are in [`docs/Security_Configuration_Guide.md`](docs/Security_Configuration_Guide.md) and `deploy/env/backend.production.env.example`):

| Variable | Example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test` or `production`; production does not auto-load `.env` and enforces strict validation |
| `PORT` | `4000` | API port |
| `API_HOST` | `0.0.0.0` dev/test; `127.0.0.1` production default | Bind address; production rejects wildcard/public addresses and allows loopback, RFC1918/private IPv6 or explicit private/container hostnames |
| `APP_URL` | `http://localhost:5173` | Trusted HTTPS origin used for password-reset and email-change fragment links (`/reset-password#token=...`, `/confirm-email-change#token=...`); no path/query/fragment/credentials |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated allowed CORS/cookie origins (HTTPS in production, no wildcards) |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | local dev values | Production requires non-empty password and a least-privilege account (not root); `DB_SSL=true` with optional `DB_SSL_CA_PATH` is required for remote DB hosts |
| `DB_TEST_NAME` | `medora_hms_test` | Isolated test database (dropped/recreated by tests) |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | independent random strings | ≥32 chars/high entropy in production; rejects placeholders, repeated/periodic patterns and equal secrets |
| `JWT_ACCESS_EXPIRES_MINUTES` / `JWT_REFRESH_EXPIRES_DAYS` | `15` / `7` | Token lifetimes |
| `BCRYPT_ROUNDS` | `12` | 10–15 required in production |
| `COOKIE_SECURE` | `true` in production | Must be true in production |
| `TRUST_PROXY` | `0` (use `1` behind one Nginx hop) | Trusted proxy hops; wildcard proxy trust rejected |
| `UPLOAD_ROOT` | `backend/uploads` (prod e.g. `/var/lib/medora-hms/uploads`) | Persistent upload storage |
| `REGISTRATION_ENABLED` | `true` dev / `false` prod default | Public self-registration policy |
| `DEMO_CREDENTIALS_ENABLED` | `true` local dev only | Never allowed in production; controls dev-only login helper |
| `API_DOCS_ENABLED` | `true` dev/test | Swagger/OpenAPI are always disabled in production |
| `MFA_REQUIRED_ROLES` | empty dev/test | Production always requires `admin`; recommended full-MFA policy `admin,staff,doctor` |
| `MFA_ENCRYPTION_KEY` | 64 hex chars (`openssl rand -hex 32`) | Required when MFA is required (always in production); rejects placeholder, all-zero, repeated-byte and <16-distinct-byte keys |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | Email reset token expiry (5–240 minutes) |
| `EMAIL_CHANGE_TTL_MINUTES` | `30` | Email-change verification token expiry (5–240 minutes) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | unset locally | Optional; fully unset disables email recovery and self-service email change. Host + from required together, valid port/boolean, partial/invalid config rejected; TLS enforced (`secure` or STARTTLS) |
| `LOG_LEVEL` | `info` | Structured JSON logging (`error|warn|info|debug`) |

Generate secrets with `openssl rand -hex 48` (JWT) and `openssl rand -hex 32` (MFA key). Production startup rejects weak/placeholder/periodic/equal JWT secrets, empty DB password, root/shared DB users, remote DB without TLS, insecure cookies/HTTPS settings, invalid `APP_URL`/`CLIENT_URL`, wildcard/public `API_HOST`, missing/weak/all-zero MFA key, partial SMTP config and unsafe demo/seed flags.

### Frontend — `frontend/.env` (optional; copy from `frontend/.env.example`)

| Variable | Default | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | In development, Vite proxies `/api` and `/uploads` to `http://localhost:4000` (see `vite.config.ts`). Production is served same-origin through Nginx; do not place secrets in `VITE_*` variables. |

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
| `npm run create-admin -- --name "…" --email "…"` | Production-safe bootstrap of the first administrator (hidden password prompt or protected `ADMIN_PASSWORD_FILE`; `--password` rejected) |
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
npm run create-admin -- --name "Hospital IT Lead" --email "lead@hospital.example"
# Enter the strong password twice at the hidden prompt (never pass --password).
```

The CLI validates the password policy, confirms the password without echoing, rejects duplicates and `--password` arguments, hashes with bcrypt, creates an active `admin`, writes a `user.bootstrap_admin` audit entry and stores no default credentials. For automation, `ADMIN_PASSWORD_FILE` may point to a mode-600 file; remove it afterwards.

In production, use `npm run db:schema` (empty schema only; demo seeding entrypoints hard-refuse production) then `npm run db:migrate`, followed by `npm run create-admin -- ...`. The first production administrator signs in and must enroll TOTP MFA before full access is issued; see [`docs/Administrator_Setup_Guide.md`](docs/Administrator_Setup_Guide.md).

---

## Testing

All automated tests use the isolated `medora_hms_test` database (dropped/recreated at test start; truncated before each functional test) and an isolated upload directory (`backend/uploads-test`). Normal test mode bypasses rate limiters for determinism; dedicated tests exercise the real limiter and forgot-password route with `RATE_LIMIT_TEST_ENFORCE=true`.

```bash
cd backend
npm test                 # 18 suites · 146 tests
npm run test:unit        # 12 suites · 76 unit tests
npm run test:functional  # 6 suites  · 70 functional API tests

cd ../frontend
npm test                 # 17 tests (15 resolver + 2 auth-flow)
npm run typecheck
npm run build
npm run check:production-assets

cd ..
npm run test:ops         # 9 backup/restore safety tests
bash scripts/verify-backup-restore.sh   # real disposable MySQL round trip
```

**Latest executed results (23–24 December 2026, local macOS environment):**

| Suite type | Suites | Tests | Passed | Failed |
| --- | ---: | ---: | ---: | ---: |
| Backend unit tests | 12 | 76 | 76 | 0 |
| Backend functional API tests | 6 | 70 | 70 | 0 |
| Frontend tests (resolver + auth flow) | — | 17 | 17 | 0 |
| Operational backup/restore safety tests | — | 9 | 9 | 0 |
| **Total** | **24** | **172** | **172** | **0** |

The original baseline (61 unit + 44 functional + 15 frontend) remains present and passing; assertions changed only where old behaviour was insecure (generic profile/user email edits are now rejected and exercised through the secure flows). New coverage includes session assurance/`authTime`, refresh non-escalation, atomic MFA revocation, concurrent challenge/reset single-use, password+MFA step-up for password/role/reset/email actions, verified self-service and admin-assisted email changes, enumeration-resistant recovery and log redaction, config validators (MFA/JWT/URL/SMTP/`API_HOST`), Nginx sanitized log format, authenticated backup encryption, fail-closed restore and packaging.

Additional verification performed:

- Backend `npm run typecheck`, `npm run build`, `npm audit` — passed; **0 vulnerabilities**.
- Frontend `npm run typecheck`, `npm run build`, `npm run check:production-assets`, `npm audit` — passed; 87 built files contain no demo credentials/hints; **0 vulnerabilities**.
- Database isolation checks: migration `009` applied to a legacy schema snapshot containing synthetic rows (rows preserved, 4 security tables created, repeated run applied 0), fresh `db:init` created 21 tables/0 users, and the populated development database applied only `009` with counts unchanged (7 users, 18 patients, 12 doctors, 36 appointments, 14 invoices, 9 recorded migrations).
- Production smoke on a disposable DB/user and built API bound to `127.0.0.1`: fresh schema/migrations, seed refusal, config rejections (including all-zero MFA key, public `API_HOST`, partial SMTP), CLI bootstrap and mandatory admin MFA enrollment passed (`PRODUCTION_SMOKE_OK`).
- Isolated encrypted backup/restore verification passed (`BACKUP_RESTORE_VERIFICATION_PASSED` with encrypted v2 artifacts, checksum, upload-byte and overwrite-guard checks). `scripts/tests/backup-safety.test.mjs` covers corruption/wrong key/tampered archives, fail-closed DB inspection, unsafe tar entries, legacy v1 explicit compatibility and partial restore reporting. **Actual Linux execution was not possible here** (macOS, no Docker/Podman); the GNU/Linux permission branch is covered by a simulated branch test and must be confirmed on the target Ubuntu host.
- Clean release package created with `node scripts/package-release.mjs --output-dir <temp>` (354 files, SHA-256 verified) and independently verified with `scripts/verify-release-package.sh` (`npm ci` in both apps, typecheck, build, asset scan → `CLEAN_RELEASE_PACKAGE_VERIFIED`); the archive excludes `.env`, `node_modules`, `.git`, uploads, backups, logs, keys, dumps and macOS metadata.
- Browser QA in Chrome (Playwright) with synthetic records cleaned up: 15/15 form/validation steps across all 14 `zodResolver` components (using a temporary linked QA Doctor), 5/5 temporary-password/MFA enrollment/recovery UI steps (including the new password-confirmation MFA setup dialog), 2/2 admin controlled Change email dialog + profile SMTP-disabled guard, 4/4 doctor workspace steps, 2/2 recovery screens, and production-build CSP checks across login/dashboard/doctors/billing/invoice-print/profile/admin pages with 0 errors.
- Detailed evidence, executed commands and remaining limitations: [`docs/Final_Pre_Deployment_Audit.md`](docs/Final_Pre_Deployment_Audit.md), [`docs/Production_Readiness_Report.md`](docs/Production_Readiness_Report.md) and [`docs/Pre_Deployment_Audit.md`](docs/Pre_Deployment_Audit.md).

The finalized academic test report is in [`docs/Test_Report.md`](docs/Test_Report.md).

---

## Swagger / API Documentation

- Interactive Swagger UI: **http://localhost:4000/api/docs** (development/test only)
- Raw OpenAPI JSON: **http://localhost:4000/api/docs.json** (development/test only)
- Source: [`backend/openapi.yaml`](backend/openapi.yaml) (OpenAPI 3.0.3 — 69 paths, 95 operations, updated schemas/security endpoints; Swagger/OpenAPI are disabled in production and return 404)

In development Swagger UI, call `POST /api/auth/login`, copy the returned `accessToken`, click **Authorize** and paste it to try protected endpoints. See `docs/Security_Configuration_Guide.md` for the login/MFA/restricted-token contract changes.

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

- **Password storage/policy:** bcrypt hashes (`bcryptjs`, 12 rounds by default); password state never exposed. Policy is 8–72 characters with at least one uppercase, lowercase, digit and special character; multi-byte inputs over bcrypt's 72-byte limit are rejected, never silently truncated.
- **Environment isolation:** development demonstration data/login helper only; test uses `medora_hms_test` + `uploads-test`; production never auto-loads `.env`, requires explicit high-entropy secrets/HTTPS/MFA key, validates SMTP/URLs/`API_HOST` (loopback default `127.0.0.1`, wildcard/public rejected), disables Swagger and demo helpers, refuses unsafe flags, and initializes schema-only with hard production seed refusal. Clean release packaging excludes local secrets, uploads, logs, keys, dumps, `node_modules`, `.git` and build metadata.
- **Provisioning:** secure interactive `create-admin` (hidden password + confirmation, protected password file option, no CLI password arguments, no default password, audit log). Temporary passwords force a scoped first-login change before normal APIs or refresh work.
- **Multi-factor authentication:** TOTP with QR/manual enrollment, AES-256-GCM encrypted secrets, hashed single-use recovery codes, short-lived restricted challenges with attempt/replay protection and single-use transaction consumption, mandatory production admin enrollment, atomic `token_version` invalidation on enrollment/recovery/disable/reset, `amr`/`authTime` assurance enforcement on every request, and password + fresh TOTP step-up for sensitive actions (MFA changes, password change, email change, admin role/password/MFA actions).
- **Tokens/sessions:** HS256 JWTs with issuer/audience checks, separate access/refresh secrets, 15-minute access token, rotated refresh token in `HttpOnly; SameSite=Strict; Path=/api/auth` cookie (`Secure` in production), in-memory frontend access token only, server-side revocation/`token_version`, per-request DB status/role/MFA-policy checks, and signed assurance claims (`authTime`, `amr`, `mfaAt`) preserved across refresh. `requireRecentAuth` checks actual `authTime` only, so refresh cannot bypass re-authentication.
- **CSRF/CORS:** custom `X-Requested-With: medora-web` header plus Origin allowlist for cookie endpoints, strict SameSite cookie, restricted credentialed CORS.
- **Authorization/privacy:** server-side RBAC and Doctor care-scope checks preserved; patient/staff photos authenticated with no-store responses; staff/doctor restrictions on clinical/financial fields covered by tests.
- **Recovery:** email reset links use hashed single-use expiring tokens in URL fragments (`/reset-password#token=...`), async tracked delivery with uniform generic responses/timing for known and unknown emails, rate limiting and trusted `APP_URL`; delivery failures are logged sanitized and never change public status. Administrator-assisted reset requires admin password + MFA step-up, issues a one-time temporary password requiring first-login change. MFA remains enforced after password reset.
- **Email changes:** ordinary profile/account updates reject email edits. Self-service requires current password + MFA step-up, sends a single-use hashed fragment link to the new address, synchronizes linked Doctor email, invalidates sessions/reset tokens/challenges, notifies the old address, and enforces uniqueness inside the transaction. With SMTP disabled, admin-assisted email change requires admin password + MFA step-up; when SMTP is enabled admin direct bypass is refused.
- **Input/API security:** parameterised SQL with allowlisted sort columns, Zod validation server-side, strict schemas for privilege-sensitive endpoints, production generic errors (no stack/SQL/path leakage), structured JSON logging with secret-key redaction, and internal-only redirect targets.
- **Rate limiting:** login per IP/account (10/15 min failed), registration (10/h), forgot-password (5/15 min), reset submit (10/15 min), email-change confirmation (10/15 min), MFA verify (10/15 min + 5-attempt challenge cap), refresh (120/15 min), sensitive actions (60/15 min), API (5,000/15 min). Single API instance requirement documented for multi-instance deployments.
- **Headers/CSP/logging:** Helmet strict API CSP + HSTS in production + DENY framing/nosniff/referrer policy + no-store API responses; Nginx example adds a tested frontend CSP compatible with MUI inline styles, local fonts, charts, blob profile photos, QR data URLs and printing, denies sensitive extensions, disables server tokens and uses a sanitized access-log format without query strings, Referer, Authorization or Cookie. Structured logger redacts secret keys and sanitizes URLs/tokens/emails/error messages; sensitive token links use URL fragments and `no-referrer`.
- **Uploads:** server-side magic-byte/MIME validation, 5 MB limit, dimension checks, JPEG 512×512 re-encoding, random server filenames, path/traversal guards, post-commit cleanup and initials fallback; rejects SVG/HTML/executables. Patient/staff photos are authenticated; doctor professional directory images are served only from the managed random-name folder (documented boundary).
- **Backups:** encrypted format v2 uses authenticated AES-256-GCM with scrypt and key-file permission checks (macOS/Linux platforms), verified plaintext-free staging, atomic publish, cleanup on failure, SHA-256 manifest and retention. Production requires encryption; dev unencrypted requires explicit `BACKUP_ALLOW_UNENCRYPTED=true`. Restore fails closed on DB inspection errors and validates manifest/checksum/decryption/archive types before mutations, requires explicit overwrite/production/upload confirmations, reports partial restores honestly, and supports legacy v1 OpenSSL CBC only with `--allow-legacy-v1`.
- **Admin safeguards:** cannot block own account, cannot reset own password/MFA through admin endpoints, cannot demote/block the final active administrator; admin security actions (role change, password reset, MFA reset, assisted email change) require the admin's current password and fresh TOTP step-up when MFA is enabled; demo/seed scripts hard-refuse production runtime.

---

## Deployment Information

Medora HMS is prepared for a Linux VPS deployment with HTTPS/Nginx in front of the Express API and private MySQL. **No actual deployment, push or commit was performed as part of this workspace.**

- Deployment configuration templates: [`deploy/`](deploy/) — Nginx site + security headers, systemd unit, MySQL least-privilege account example, production environment template.
- Full runbook: [`docs/Production_Deployment_Guide.md`](docs/Production_Deployment_Guide.md)
- Security configuration and auth contract changes: [`docs/Security_Configuration_Guide.md`](docs/Security_Configuration_Guide.md)
- Administrator setup / MFA recovery: [`docs/Administrator_Setup_Guide.md`](docs/Administrator_Setup_Guide.md)
- Backup/restore: [`docs/Backup_and_Recovery_Guide.md`](docs/Backup_and_Recovery_Guide.md)

Production checklist:

1. Provision MySQL 8 privately with separate least-privilege runtime and migration accounts (never root) and TLS for remote hosts; initialize an empty schema with `npm run db:schema && npm run db:migrate`.
2. Create the first administrator with `npm run create-admin -- --name ... --email ...` (hidden password prompt) and complete mandatory TOTP MFA enrollment at first sign-in.
3. Generate independent high-entropy JWT secrets and a dedicated `MFA_ENCRYPTION_KEY`; keep production env outside Git and outside the frontend bundle. Set `COOKIE_SECURE=true`, HTTPS `APP_URL`/`CLIENT_URL`, `API_HOST=127.0.0.1`, `TRUST_PROXY=1` behind a single Nginx hop, `MFA_REQUIRED_ROLES=admin,staff,doctor` for PHI-grade policy, and leave `REGISTRATION_ENABLED=false` unless required. Avoid partial SMTP configuration.
4. Build backend/frontend from lockfiles; run `npm run check:production-assets`; serve the frontend from Nginx with the provided CSP/security headers; proxy `/api` and managed `/uploads` to `127.0.0.1:4000`; run the API as non-root with systemd and persistent `UPLOAD_ROOT`.
5. Configure SMTP only if self-service email password recovery and self-service email changes are desired; otherwise both remain safely disabled and administrator-assisted reset/email-change workflows are used.
6. Schedule authenticated encrypted (AES-256-GCM v2) backups of MySQL + uploads with `BACKUP_ENCRYPTION_KEY_FILE`, copy them off-server, store the backup and MFA encryption keys separately, and perform periodic restore drills into isolated databases/temp upload dirs. Verify the Linux permission branch and Nginx/systemd/TLS/firewall on the target Ubuntu host.
7. Package with `npm run package:release` and verify with `scripts/verify-release-package.sh` before transfer; keep a single API instance unless a shared rate-limit store is added; review remaining limitations in [`docs/Final_Pre_Deployment_Audit.md`](docs/Final_Pre_Deployment_Audit.md) before handling any real patient data.

---

## Documentation & Screenshots

| Document | Contents |
| --- | --- |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Specification: overview, problem, objectives, scope, roles, functional and non-functional requirements, use case diagram and specifications, glossary. Editable `docs/SRS.docx` also included. |
| [`docs/System_Design.md`](docs/System_Design.md) | Three-tier architecture, ER diagram, 3NF normalisation analysis, API specification, authentication workflow, UI wireframes, key implementation details, security and deployment design. Editable `docs/System_Design.docx` also included. |
| [`docs/Test_Report.md`](docs/Test_Report.md) | Test plan, 41 unit tests, 27 functional test cases with expected/observed results, browser QA matrix, defects found/fixed with severity, limitations. Editable `docs/Test_Report.docx` also included. |
| [`docs/Presentation_Outline.md`](docs/Presentation_Outline.md) | Slide-by-slide outline, 10-minute live demonstration script, potential defense questions and answers. Editable `docs/Medora_HMS_Presentation.pptx` also included. |
| [`docs/Production_Deployment_Guide.md`](docs/Production_Deployment_Guide.md) | Linux VPS/Nginx/HTTPS/systemd/MySQL deployment runbook, verification and rollback. |
| [`docs/Administrator_Setup_Guide.md`](docs/Administrator_Setup_Guide.md) | Secure administrator provisioning, first-login MFA, staff/doctor management, recovery and break-glass procedure. |
| [`docs/Security_Configuration_Guide.md`](docs/Security_Configuration_Guide.md) | Environment variable rules, production validations, auth contract changes, MFA/password recovery/session semantics, headers and rate limits. |
| [`docs/Backup_and_Recovery_Guide.md`](docs/Backup_and_Recovery_Guide.md) | Encrypted backup/restore tooling, retention/off-site strategy, key recovery and verification evidence. |
| [`docs/Pre_Deployment_Audit.md`](docs/Pre_Deployment_Audit.md) | First project-wide security/readiness audit, control matrix, executed commands/results and residual risks. |
| [`docs/Final_Pre_Deployment_Audit.md`](docs/Final_Pre_Deployment_Audit.md) | Follow-up audit remediation evidence (items 1–10, A–W), final executed commands/results, Linux limitation and staging recommendation. |
| [`docs/Production_Readiness_Report.md`](docs/Production_Readiness_Report.md) | Final implementation report, file/feature inventory, verification, limitations and deployment recommendation. |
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

- **Payments are recorded, not processed:** no payment gateway integration; partial payments, refunds and credit notes are not implemented.
- **Single currency (CNY ¥)**; amounts stored as exact `DECIMAL(12,2)` with no conversion.
- **Single hospital / single timezone**; in-app notifications only (except optional password-reset email delivery). SMTP configuration/delivery depends on an external provider.
- **Single API instance assumption for rate limiting:** in-memory counters require a shared store (e.g. Redis) before horizontal scaling.
- **Doctor directory photos remain public professionally:** managed `/uploads/doctors/` assets with random server names preserve existing UI/tests; patient/staff photos are authenticated/no-store. Fresh production databases contain no demo photos.
- **Audit tamper evidence:** API insert-only/admin read-only, but not cryptographically chained/WORM-protected against a database administrator.
- **Password minimum remains 8** for compatibility with existing accounts/tests; stronger passphrases are recommended and the 72-byte bcrypt limit is enforced.
- **Hosting/external services not provisioned:** Nginx/systemd/TLS/live MySQL TLS/SMTP/off-site backup storage configurations are provided as templates and tested in local harnesses; live VPS installation, real SMTP deliverability and off-site restore drills require owner setup. Actual Linux execution of the backup permission branch was not available in this macOS workspace (no Docker/Podman); it was verified through a simulated platform/stat test and must be confirmed on the target Ubuntu host.
- **Real-world compliance:** not certified for hospital/PHI production use; independent security assessment, privacy/healthcare compliance review, operational monitoring and incident response are required.
- **Testing scope:** 172 automated tests (146 backend, 17 frontend, 9 operations) plus Chrome browser QA and production smoke; no sustained load testing, third-party penetration test or multi-browser matrix was executed. Authenticator interoperability was tested with RFC-compatible generated codes, not every physical app. Clean release packaging and isolated backup/restore were verified locally.
- **Remaining hardening ideas:** shared rate-limit store, audit hash chaining/external log shipping, granular permissions/approvals, CI/CD pipeline, containerized deployment, background job monitoring.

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
