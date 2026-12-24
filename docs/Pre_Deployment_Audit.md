# Medora HMS — Pre-Deployment Security & Readiness Audit

Audit date: 2026-12-23/24 (local development host). Scope: entire repository, development/test/production configuration, frontend and backend builds, MySQL schema/migrations, uploads, backup/restore tooling and browser flows. This audit does not certify real-world healthcare compliance; an independent security/privacy assessment and operational controls remain required before any real patient data is processed.

## 1. Baseline verification

- Existing D-1/D-2/D-3 deliverables (`docs/SRS*`, `docs/System_Design*`, `docs/Test_Report*`, diagrams/screenshots, presentation) were not modified.
- Starting repository status was clean at commit `c349f72` (plus prior resolver commit `5cef64b` in history).
- Baseline automated tests before additions: **105 backend** (61 unit + 44 functional) and **15 frontend** = 120. All 105 existing backend tests and all 15 frontend tests were retained and pass unchanged; new tests were added in new files.
- Existing local development database `medora_hms` and records were preserved (7 users, 18 patients, 12 doctors, 36 appointments, 14 invoices before and after migration `008`). No development data reset/truncation was performed. QA artifacts/records created during verification were removed by exact tag/ID.

## 2. Implementation audit by requirement

| Area | Implemented controls | Verification evidence |
| --- | --- | --- |
| Environment separation | `NODE_ENV` validation; production does not load `.env`; production schema-only init; hard CLI production refusal for demo seed scripts; test DB guard (`medora_hms_test` only); isolated `uploads-test`; production rejects demo flags/weak config | Production smoke; `dbInit`/`auditHardening` unit tests; migration/fresh init checks |
| Administrator provisioning | Interactive hidden-password CLI, confirmation, policy validation, duplicate rejection, bcrypt, active admin + audit, no CLI password argument, protected `ADMIN_PASSWORD_FILE`, no default credentials/web endpoint | Unit validation test; functional `provisionAdmin` test; production CLI smoke incl. weak/duplicate/`--password` rejection and first sign-in MFA enrollment |
| Production demo credential removal | Frontend demo credentials removed from source; dev-only lazy component fetched from a development-only backend route; route absent in production; production asset scan; fresh production DB has zero users | `npm run check:production-assets` (85 files clean); production `/api/auth/dev/demo-accounts` absent; demo login 401; production data counts verified |
| Registration policy | `REGISTRATION_ENABLED` default false production/true dev+test; backend rejects disabled registration with 403; config endpoint consumed by login/register UI | Functional registration-policy test; production smoke 403; UI hides/redirects registration |
| Temporary passwords / first-login change | `must_change_password`; scoped password-change access token; normal APIs and refresh blocked; change endpoint requires current+new+confirmation; token version bump + session revocation; admin reset and generated doctor CLI passwords set flag | Functional temp-password flow; production CLI smoke; browser QA forced-change screen |
| Password policy | Shared 8–72 character strong policy; bcrypt 72-byte limit checked (`isStrongPassword`), no truncation; configurable bcrypt cost (10–15 prod); visibility toggles retained | Existing password tests; new provisioning tests; validators unchanged |
| MFA | TOTP (`otplib` 13.6, RFC 6238) + QR (`qrcode`); AES-256-GCM secret encryption; pending setup expiry; 10 hashed single-use recovery codes; restricted short-lived challenges; DB challenge consumption + attempts; TOTP step replay guard; recent-auth + password/TOTP for changes; admin/production mandatory admin policy; recovery revokes earlier sessions | 8 new MFA/security unit tests + MFA functional tests (enroll, login invalid/valid, replay, recovery, expiry, attempts, regenerate, disable, admin reset, mandatory policy, MFA-preserving password reset); browser QA enrollment/login/recovery; production smoke mandatory enrollment |
| Password recovery | Email recovery hash-only single-use tokens with expiry/generic response/rate limit/APP_URL link/session revocation, disabled without SMTP with honest 503; assisted reset with admin re-auth, temporary password, forced change, audit, sessions revoked; MFA never bypassed | Functional email reset tests (disabled, generic response, token/hash, invalid/reused/expired, delivery failure, MFA stays required, session invalidation); reset screens; forgot-password rate limiter test |
| Session hardening | Existing JWT/refresh rotation/revocation/status/token-version/CSRF preserved; role changes invalidate; MFA policy blocks existing sessions; recovery-code use revokes sessions; self/admin session revocation; no localStorage tokens; restricted tokens can't access normal APIs | Existing auth/token tests + new role-change/revocation/MFA-policy tests; browser QA logout/protected routes |
| Authorization & privacy | Existing RBAC/doctor care scope/financial & clinical redaction preserved; new admin/profile endpoints guarded; session/security actions require admin + password/recent auth; registration/forgot responses avoid enumeration | All 44 original functional tests + 13 new functional tests; doctor browser workspace/restricted route QA |
| Input/SQL/XSS/CSRF/redirect/errors | Zod validation on new endpoints; parameterized SQL incl. new payment-method filter; allowlisted sort columns; Helmet strict API CSP + frameguard; Nginx CSP tested with real build; production not-found/internal error generic; login redirect restricted to internal single-slash paths | OpenAPI ref check (83 refs resolved); CSP browser run on production build; code review; existing validation tests |
| Rate limiting & proxy | Per-IP login/register/forgot/reset/MFA/refresh/sensitive/API limiters + per-account login limiter; MFA challenge 5-attempt cap; `TRUST_PROXY` validation; Nginx overwrites `X-Forwarded-For`; shared-store limitation documented | Unit real-limiter factory test; functional real forgot-password rate-limit test; existing login tests; production smoke config |
| API docs/health | Swagger disabled in production (404 verified); dev docs serve UI/JSON; OpenAPI updated with all 69 paths/95 operations, new schemas, roles/filters; health minimal | Dev docs HTTP 200 + title; production docs 404 smoke; internal `$ref` validation |
| File/upload security | Existing signature/MIME/size/dimension checks, JPEG re-encode, managed filenames/path validation, atomic DB/cleanup and auth-protected patient/user photos preserved; doctor professional images remain limited to managed random-name directory; no SVG/HTML/executables | Existing 3 photo test suites + functional tests; browser CSP image load; established boundary documented |
| Database/migrations | Idempotent additive migration `008`; schema.sql updated; migrations recorded in `schema_migrations`; fresh schema 20 tables / 0 users; existing-data migration preserved; least-privilege runtime script; DB TLS/public-key config; invoice payment-method filtering moved server-side | Migrate old-schema disposable DB twice (1 legacy row preserved, 3 tables/4 cols added, 8 migrations recorded, second run 0 applied); fresh schema disposable DB (20 tables, 0 users); dev migration preserved counts; billing filter functional test |
| Production config | Templates include all variables; production validations for required secrets/entropy/equality/DB password/cookie/HTTPS origins/DB user/DB remote TLS/MFA key/demo flags/partial SMTP; production server refuses ALLOW_DEMO_SEED | Production smoke rejects 7 unsafe configurations; startup produces health/CSP/HSTS/no-store headers |
| Hosting/deploy | `deploy/nginx/*` (HTTPS redirect, TLS, SPA fallback, `/api` + `/uploads`, body limits, caching, CSP/headers), `deploy/systemd/*` (non-root, restart, SIGTERM drain, hardening), `deploy/mysql/*` (least privilege), `deploy/env/*` | Static config review + production build CSP/browser test; Nginx/systemd not run on a live VPS in this environment |
| Backup/recovery | Timestamped encrypted optional backups of DB + uploads + manifest hashes; temp 600 MySQL configs; retention; restore checksum/path guards; explicit overwrite/production authorizations; key recovery guidance | `scripts/verify-backup-restore.sh` passed with disposable DBs/temp uploads (encrypted, 4 rows / 3 files matched, overwrite guard triggered) |
| Audit/logging | Audit coverage for admin bootstrap, login success/failure, temp password change, MFA events, password reset request/completion, session revocation, role/account changes, assisted reset; structured JSON logger redacts sensitive keys; no secrets in logs verified | Functional audit assertions; CLI/UI log inspection; production smoke asserts password absent from logs |
| Dependencies | `otplib`, `qrcode`, `nodemailer` stable releases added; lockfiles updated; audits re-run; no force upgrades | Both `npm audit`: 0 vulnerabilities |

## 3. Automated test inventory & results

| Suite | Command | Result |
| --- | --- | --- |
| Backend unit | `cd backend && npm run test:unit` | **12 suites, 69 tests passed** (61 original + 8 new) |
| Backend functional | `cd backend && npm run test:functional` | **5 suites, 57 tests passed** (44 original + 13 new) |
| Backend full | `cd backend && npm test` | **17 suites, 126 tests passed** |
| Frontend resolver regression | `cd frontend && npm test` | **15 tests passed** |
| Backend type check | `cd backend && npm run typecheck` | Passed |
| Backend build | `cd backend && npm run build` | Passed |
| Frontend type check | `cd frontend && npm run typecheck` | Passed |
| Frontend build | `cd frontend && npm run build` | Passed |
| Production asset scan | `cd frontend && npm run check:production-assets` | Passed (85 files; no demo credentials/hints) |
| Backend audit | `cd backend && npm audit` | 0 vulnerabilities |
| Frontend audit | `cd frontend && npm audit` | 0 vulnerabilities |

New tests: `backend/tests/unit/securityHardening.test.ts` covers config helper validation (booleans, production MFA roles, encryption keys, admin input validation), AES-256-GCM encryption/tamper, recovery-code entropy/hash, TOTP generation/replay, and a real rate-limiter middleware test. `backend/tests/functional/productionSecurity.functional.test.ts` covers registration policy/config, bootstrap admin provisioning, scoped temp password flow, assisted recovery/session revocation/role change, MFA enrollment/challenge/replay/recovery/regeneration/disable/admin reset, mandatory admin MFA policy, email reset disabled/enabled/single-use/expired/delivery failure with MFA preserved, server-side invoice payment-method filtering, and real route-level forgot-password rate limiting.

## 4. Browser/UI verification

- **Temporary-password + MFA auth QA** (`qa-production-auth.js`): 5/5 steps passed, 0 console/page errors:
  - dev-only demo helper rendered from dev route + registration link visible;
  - forced temporary-password change UI and re-login;
  - profile MFA enrollment (QR/manual key + one-time recovery codes);
  - MFA login challenge rejecting invalid code and accepting valid TOTP;
  - single-use recovery-code login;
- **Password recovery screens**: forgot-password disabled-state message with no SMTP and reset-password invalid-token handling both rendered and passed with 0 errors (2/2).
- **All 14 `zodResolver` form/browser flows**: 15/15 steps passed across Login, Register, Users create/edit, Departments, Doctor, Patient, Cabin, Appointment, Operation, Invoice (nested item messages), Admission, Clinical Summary, Consultation and Profile forms, 0 errors. The legacy script hard-coded the previous local demonstration doctor identity (`aisha.rahman@medora.health`); the local developer record DOC-1001 had been renamed before this task, so the run used a temporary linked QA Doctor account (cleaned up afterwards) for the Doctor login/appointment selection. This reflects local data, not a regression.
- **Doctor workspace QA**: 4/4 steps passed (login/dashboard, restricted billing redirect, scoped clinical-summary edit, consultation draft), 0 errors, temporary QA records removed.
- **Production build CSP QA**: HTTPS static server using the Nginx CSP and API proxy loaded the built frontend; admin login, dashboard, doctors (10 doctor photos loaded), billing, invoice print page, profile and Staff & access all rendered with local fonts/MUI styling and **0 errors**.
- **Legacy broad QA scripts** were re-run against the current local data: admin/staff auth/routing/validation/photo/notes/invoice/printing/session steps passed; the two scripts whose final Doctor step hard-coded the renamed local doctor account stopped at that stale credential expectation. Doctor functionality was verified separately with the temporary linked doctor QA above.
- Existing UI design tokens/pages were not redesigned; new security controls reuse Medora panels/alerts/dialogs and existing login layout.

## 5. Database, migration, production & backup verification

- **Migration verification on legacy snapshot**: disposable database from pre-change schema + one legacy user; `migrate.ts` applied 001–008, preserved legacy row, added 3 security tables and 4+ user columns, recorded 8 migrations; second run applied 0.
- **Fresh schema initialization**: disposable empty database `db:schema` (production-style env) created 20 tables and 0 users; `db:migrate` then recorded 8 idempotent migrations.
- **Development migration**: `npm run db:migrate` applied only `008`; counts before/after identical (7/18/12/36/14); dev DB not reset.
- **Production smoke** (disposable DB/user, temporary uploads, production env, built `dist/server.js` on port 4199):
  - schema-only init (20 tables, 0 users), migrations idempotent, demo seed CLI refused, 7 invalid security configs refused at startup;
  - secure CLI created one active admin with bcrypt hash and audit log; weak password, duplicate email and `--password` argument rejected; password absent from logs;
  - `/api/health` 200; `/api/docs` and `/api/docs.json` 404; auth config registration=false, email recovery=false with no demo data; public registration 403 `REGISTRATION_DISABLED`; demo credentials 401;
  - HSTS, CSP, X-Frame-Options DENY, nosniff and `Cache-Control: no-store` present;
  - admin password login returned mandatory MFA enrollment challenge (no token); enrollment start/complete with generated TOTP code issued access token + 10 recovery codes; authorized `/api/users` and `/api/auth/me` returned 200; DB stored encrypted MFA secret; demo/seed record counts zero (1 admin, 0 patients/doctors/appointments).
  - result: `PRODUCTION_SMOKE_OK`.
- **Backup/restore**: `scripts/verify-backup-restore.sh` passed (`BACKUP_RESTORE_VERIFICATION_PASSED (rows=4, uploaded_files=3, encrypted=true, overwrite_guard=true)`). Manual earlier run additionally verified unencrypted warning, restored byte-identical uploads, checksum integrity and encrypted artifact plaintext absence.

## 6. Secret scan & Git hygiene

- `.env` and runtime uploads/backups ignored; `backend/.env` untracked.
- No private keys, real SMTP passwords, database passwords or production JWT/MFA keys were added to Git-tracked files or documentation. Templates contain placeholders/empty values only.
- Production frontend bundle scan confirmed no known demo passwords or demo account list/hints.
- No commit, push or deployment was performed; changes remain uncommitted for owner review.

## 7. Remaining risks, limitations and unverified items

1. **Live hosting not provisioned**: Nginx/systemd/MySQL TLS/firewall configuration files are provided and the production frontend CSP was tested via a local HTTPS harness; actual VPS installation, DNS, certificates, systemd execution and Nginx `-t` are owner/hosting-dependent and not executed here.
2. **Real SMTP delivery not exercised**: email reset generation/transport was tested using an injected capture/failure transport; a real SMTP provider's deliverability/credentials require owner configuration and delivery test.
3. **Single API instance**: rate limiting is in-memory and documented for one instance; multi-instance deployment needs a shared rate-limit store.
4. **Doctor photos**: professional doctor directory photos remain served from the managed `/uploads/doctors/` path with server-generated names to preserve existing UI/tests; patient and staff photos are authenticated/no-store. A fresh production DB contains no demo photos.
5. **Audit tamper evidence**: audit logs are insert-only through the API and admin-read-only, but not cryptographically chained/WORM-protected against a database administrator. Use DB privilege separation/backups/external log shipping if stronger guarantees are required.
6. **Password minimum**: retained at 8 characters for compatibility with existing accounts/tests; stronger passphrase guidance is shown, and bcrypt's 72-byte ceiling is enforced without truncation. Consider raising the minimum in a planned credential migration.
7. **MFA authenticator interop**: tested with RFC-compatible otplib-generated codes and standard otpauth/QR URIs; not physically scanned with every authenticator app.
8. **Real-world certification**: automated tests and this audit do not certify HIPAA/other healthcare compliance, complete security or real-world hospital readiness. Independent security assessment, privacy/regulatory review, operational monitoring, incident response and tested disaster recovery are required.
9. **Staging-only legacy helper semantics**: pure guard helpers retained for existing unit tests allow an explicit override in unit-level calls, but the actual `dbInit`/demo-Doctor CLI entrypoints hard-refuse production and the production server refuses `ALLOW_DEMO_SEED=true`. Fresh production initialization is schema-only.

## 8. Acceptance checklist evidence

1. Existing functionality preserved — 105 original backend + 15 frontend tests pass; browser admin/staff/doctor/forms/CSP checks passed.
2. UI design preserved — no redesign; existing token system reused; CSP styling/fonts confirmed.
3. Secure real administrator provisioning — CLI + first-login MFA smoke passed.
4. No demo accounts/records in production — fresh prod DB 0 users/patients/doctors; seed refused; smoke counts verified.
5. Demo credentials absent from production assets — asset scanner 85 files clean.
6. Public registration follows policy — backend 403 + config/UI behavior tested.
7. Temporary-password security enforced — scoped APIs/refresh blocked until change; tested backend + UI.
8. MFA cannot be bypassed via normal APIs — restricted tokens rejected; replay/challenge/recovery/policy tested.
9. Password recovery secure — token hashing/single-use/expiry/generic/rate-limit/SMTP-disabled/assisted tested; MFA preserved.
10. Role permissions preserved — original authz/privacy tests + doctor browser QA.
11. Doctor clinical scope verified — original scope tests + restricted route/assignment QA.
12. Session management/revocation verified — backend tests for rotation/revocation/block/role/recovery/temp/MFA policy.
13. Photos functional/protected — original photo tests + CSP image load; doctor-public boundary documented.
14. Migrations preserve data — legacy snapshot + dev migration checks.
15. Original tests present — counts 61 unit + 44 functional + 15 frontend retained.
16. Executed tests pass — 126 backend + 15 frontend + smoke/browser checks; legacy stale-credential QA note documented.
17. Production builds succeed — backend and frontend builds passed.
18. Dependency audits accurate — both `npm audit` reports 0 vulnerabilities.
19. Deployment configuration available — `deploy/` Nginx/systemd/MySQL/env templates + guides.
20. Backup/restore verified in isolation — verification script passed with encrypted artifacts and guards.
21. Academic deliverables untouched — D-1/D-2/D-3/Presentation/diagrams unchanged.
22. No credentials/secrets added to Git — templates placeholders only; secret scan and asset scan passed.
