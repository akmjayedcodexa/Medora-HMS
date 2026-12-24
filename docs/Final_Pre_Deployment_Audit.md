# Medora HMS — Final Pre-Deployment Audit

Audit date: 2026-12-23/24. Scope: current working tree (uncommitted follow-up hardening on top of `c349f72`), backend/frontend source, migrations, test suites, backup/restore tooling, deployment templates, production configuration validation and clean packaging. This is a software security/deployment audit, not certification for real-world clinical use.

## A. Executive summary

All remaining findings from the independent follow-up audit were addressed with targeted changes while preserving the existing Medora HMS UI, workflows, roles, API workflows, development data and academic deliverables. Authentication now carries and enforces assurance level (`amr`) and actual authentication time (`authTime`); MFA activation atomically revokes earlier sessions and issues only verified sessions; recent-auth checks cannot be satisfied by refresh; email changes require password + MFA step-up and ownership verification (or controlled administrator assistance); password recovery is enumeration-resistant with async generic responses; request/secret logging is sanitized and reset/email tokens use URL fragments; backups are authenticated AES-256-GCM with Linux/macOS-correct permissions, atomic publish and cleanup; restore fails closed with complete manifest/checksum/decryption/archive validation; production config rejects weak keys/URLs/SMTP/bind issues; and clean release packaging is reproducible.

Final verification executed in this environment: **146 backend tests** (76 unit + 70 functional), **17 frontend tests**, **9 operational backup/restore safety tests** (172 automated checks), clean-package install/build verification (`354` files, `CLEAN_RELEASE_PACKAGE_VERIFIED`), production bootstrap smoke (`PRODUCTION_SMOKE_OK`), migrations on legacy/fresh/dev databases, real isolated backup/restore, browser QA across forms/security/roles/CSP. All executed checks passed; both npm audits report 0 vulnerabilities. Linux VPS installation itself was not available for execution (macOS environment, no Docker/Podman); GNU/Linux permission branch was simulated with mocked `uname`/`stat` and must be confirmed on the target Ubuntu host, where the script selects `stat -c '%a'`.

Decision recommendation: **READY FOR CONTROLLED STAGING DEPLOYMENT** (with owner-provided host secrets/TLS/SMTP and final host checks). Not claimed ready for real-world hospital/PHI production without independent security/privacy assessment and live infrastructure validation.

## B–E. Previously identified issues, root causes, fixes and file impact

| # | Issue | Root cause | Fix implemented |
| --- | --- | --- | --- |
| 1 | Password-only access/refresh tokens remained usable after MFA enrollment; assurance level was not modelled | MFA enable did not bump `token_version`; tokens lacked `amr`/`authTime`; middleware only checked `user.mfaEnabled` / role policy | JWT payloads now carry signed `authTime`, `amr`, `mfaAt`; login/new session uses password auth time; MFA login/enrollment verifies restricted challenge and activates/enrolls with atomic `token_version` increment inside the same transaction; all earlier tokens invalid; sessions built from locked transactional snapshots; middleware enforces session assurance; refresh preserves assurance and auth time; restricted tokens remain type/scope-bound. Root-cause files: `utils/jwt.ts`, `services/sessionService.ts`, `services/authService.ts`, `services/mfaService.ts`, `middleware/auth.ts`, `types/auth.ts`, `repositories/userRepository.ts`, controllers/routes/validators. |
| 2 | Recent-auth check relied on JWT `iat`; refresh could make an old session recent | `requireRecentAuth` used `issuedAt`/`iat` | `requireRecentAuth` now checks signed `authTime` only. Sensitive actions (MFA setup password confirmation, password change, email change, admin resets, role changes) require fresh password and when MFA is enabled a fresh TOTP code verified/claimed in a transaction. Refresh preserves original `authTime` (proven by tests). |
| 3 | Email changes allowed via ordinary profile/user update without step-up or verification | `PUT /api/profile` and `PUT /api/users/:id` wrote email directly | Ordinary updates reject email differences. Added `email_change_tokens` (migration `009`), self-service request/confirm endpoints with password+MFA step-up, hashed expiring single-use fragments, new email verification, old-email notification, linked-doctor sync, session/reset/challenge invalidation, duplicate/concurrent transaction checks. Added administrator-assisted workflow (`POST /api/users/:id/email`) with admin password+MFA step-up, allowed only when SMTP is disabled; SMTP enabled forces verification. Frontend minimal dialogs/notice/confirm screen. |
| 4 | Password recovery responses/status differed on SMTP failure and could disclose account existence; async delivery/timing concerns | Forgot handler awaited SMTP and threw 503 only when account existed; reset link token was in query string | Forgot password always returns identical generic status/message for active/nonexistent accounts; delivery scheduled asynchronously and awaited only in tests via tracked background queue; failures logged sanitized and token invalidated without changing public response; 15 ms uniform response baseline; reset links use `/reset-password#token=...` (fragment); frontend reads fragment with query fallback; tests cover known/unknown, delivery failure, single-use/expiry/reuse/concurrency and MFA preservation. |
| 5 | Sensitive tokens could appear in access/app logs | Nginx default format logged request line incl. query; error/email logs could include raw error messages | Reset/email-change links use URL fragments; Nginx template uses sanitized `log_format` (`$request_method $uri $server_protocol`, no query/args/Referer/Auth/Cookie); frontend meta referrer no-referrer; API/HTML no-store; structured logger redacts sensitive keys and sanitizes URLs, tokens, credentials, emails and error messages; tests capture logger/SMTP failure output and assert no secret/token/email appears. |
| 6 | Backup encryption permission check failed on Linux (BSD/macOS `stat -f` used) | Platform-specific `stat` formats mixed in fallback chain | Shared `scripts/lib-backup-common.sh` selects `stat -f '%Lp'` on Darwin and `stat -c '%a'` on Linux (with portable fallback); 600/400 accepted, insecure rejected; mock Linux branch test. |
| 7 | Backup encryption unauthenticated (CBC without MAC), partial staging dirs could be left on failure, no production encryption requirement | OpenSSL CBC + direct final dir writes; no explicit dev unencrypted separation | New Node `scripts/backup-crypto.mjs`: versioned format v2 AES-256-GCM + scrypt KDF, authenticated, verified before publish; legacy CBC only explicit restore flag. Backup validates key/commands/connectivity/uploads before artifacts; private hidden staging; trap cleanup removes plaintext/config/staging; atomic `mv` publish after manifest/checksum verification; production requires key file; dev unencrypted requires explicit `BACKUP_ALLOW_UNENCRYPTED=true`; retention only removes old `medora-hms-*` directories containing manifest; backup clients support TLS options and safe temp defaults file. |
| 8 | Restore swallowed failed DB inspection (`|| true`), could treat failure as empty DB; incomplete archive validation/exit-status masking | Process substitution / `|| true` masked errors; tar checks limited | Restore rewritten fail-closed: artifact/manifest schema/checksum/auth-decryption and tar safety validation all before DB changes; `mysql` existence/table-count commands checked for exit status and output shape, unused/error outputs abort; explicit overwrite/production/upload confirmations; tar rejects absolute/`..`/backslash/symlink/hardlink/device/fifo and non-file entries using regular command outputs (no process substitution masking); upload staging/preservation; partial restore explicitly reported; temp files cleaned on trap; TLS client config. |
| 9 | Production config accepted weak MFA keys, weak/periodic JWT patterns, some invalid URLs, partial SMTP or all-interface binding | Validation gaps; server bound all interfaces | Env validation now rejects all-zero/repeated/low-entropy MFA keys, periodic/repeated JWT secrets, invalid APP_URL/CLIENT_URL (credentials/query/fragment/path/wildcard/non-HTTPS in prod), partial/invalid SMTP (SMTP remains optional when fully unset), all-interface/public production `API_HOST` (default `127.0.0.1` in production, private/loopback/container hostnames allowed); root/shared DB users/remote non-TLS remain rejected. |
| 10 | Clean deployment packaging included local secrets, node_modules, git and runtime artifacts | No reproducible clean-file packaging procedure | Added `scripts/package-release.mjs` (allowlisted source walk, excludes `.env` except examples, node_modules, .git, macOS metadata, dist/coverage, uploads/uploads-test, backups, logs, keys/certs, dumps, archives) with manifest checksum and listing verification; `scripts/verify-release-package.sh` extracts, scans forbidden files, installs via committed lockfiles (`npm ci`) and builds/typechecks/asset-scans independently. |

Modified files (high level):
- Backend: `src/config/env.ts`, `src/config/mysqlConnection.ts` (new), `src/config/db.ts`, `src/server.ts`, `src/utils/jwt.ts`, `src/utils/logSanitizer.ts` (new), `src/utils/logger.ts`, `src/utils/mailService.ts`, `src/types/auth.ts`, `src/types/express.d.ts`, `src/middleware/auth.ts`, `src/middleware/rateLimiters.ts`, `src/services/{authService,mfaService,userService,passwordResetService,emailChangeService,stepUpService,sessionService}.ts`, `src/repositories/{userRepository,authChallengeRepository,mfaRecoveryRepository,passwordResetRepository,emailChangeRepository}.ts`, controllers/routes/validators for auth/profile/users, scripts `dbInit.ts`/`migrate.ts`/`createDoctorAccount.ts`/`createAdmin.ts`; tests setup/helpers/new test files.
- Database: `database/schema.sql`, `database/migrations/009_email_change_verification.sql` (new); existing migrations 001–008 unchanged.
- Frontend: `index.html`, `src/App.tsx`, `src/contexts/AuthContext.tsx`, `src/services/{api,auth}.ts`, `src/utils/authFlow.ts` (new), `src/pages/auth/{LoginPage,RegisterPage,ResetPasswordPage,ForgotPasswordPage,ConfirmEmailChangePage}.tsx`, `src/pages/profile/ProfilePage.tsx`, `src/pages/admin/UsersPage.tsx`, `src/pages/billing/BillingPage.tsx`, new `tests/securityFlows.test.mjs`, `package.json`.
- Operations: `scripts/backup.sh`, `scripts/restore.sh`, `scripts/verify-backup-restore.sh`, `scripts/backup-crypto.mjs` (new), `scripts/lib-backup-common.sh` (new), `scripts/package-release.mjs` (new), `scripts/verify-release-package.sh` (new), `scripts/tests/backup-safety.test.mjs` (new), `.gitignore`, root `package.json`, deployment templates (`deploy/nginx/*`, `deploy/env/*`), docs.
- Existing tests updated only where old assertions encoded now-forbidden insecure behavior: `hms.functional.test.ts` FT-10 profile email change, `extensions.functional.test.ts` doctor account email synchronization path; all test cases retained, assertion strength preserved/increased (email change now must be rejected on generic update and performed via verified endpoint). New test files add coverage.

## F. Database migrations

`database/migrations/009_email_change_verification.sql` is additive/idempotent and creates `email_change_tokens` (`id`, `user_id` FK CASCADE, `new_email`, `token_hash` unique, `expires_at`, `used_at`, `requested_ip`, `created_at`, indexes). `database/schema.sql` updated for fresh installs; historical migrations 001–008 unchanged. Migration verification:
- Legacy disposable DB (schema from `git show HEAD:database/schema.sql`, synthetic user id 42 + department id 7): `migrate.ts` applied 001–009, preserved both rows, created 4 security tables (including `email_change_tokens`), recorded 9 migrations; second run applied 0.
- Fresh disposable DB via `dbInit.ts`: 21 tables, 0 users.
- Development DB: `npm run db:migrate` applied `009` only; counts unchanged (7 users, 18 patients, 12 doctors, 36 appointments, 14 invoices, 9 recorded migrations).

## G. Existing functionality preservation

- Original baseline cases all retained and passing: 61 unit + 44 functional + 15 frontend remain present; new tests added without deleting/weakening baseline.
- Existing UI design system/colour/layout/pages unchanged; new controls reuse Medora alerts/dialogs/buttons.
- Authorization boundaries preserved; Doctor access remains care-scoped; staff clinical/financial redactions preserved. All original privacy/RBAC tests pass.
- Development database not reset/reseeded; QA records cleaned up; academic D-1/D-2/D-3/D-4 files unchanged.

## H. New automated tests

- **Backend unit (`securityHardening.test.ts`, 15 tests total in file, 7 new follow-up):** config validation for MFA key strength, JWT secret strength, production URLs, SMTP optional/partial/invalid, bind address safety, log sanitizer/logger redaction, Nginx sanitized log format, plus existing crypto/TOTP/rate-limiter tests.
- **Backend functional (`securityFollowup.functional.test.ts`, 13 new tests):** MFA pre-enrollment token invalidation/new verified session/refresh assurance; refresh authTime preservation + `REAUTH_REQUIRED` after refresh; MFA-enabled password change step-up/revocation; concurrent MFA verify single success + challenge invalidation on security change; admin MFA step-up for role change, password reset, MFA reset; self email change disabled without SMTP/admin blocked with SMTP; admin-assisted email change linked doctor sync/session/reset-token invalidation; self-service verified email change (fragment link, hashes, MFA preservation, old-email notice, cleanup/audit); email tokens superseded/expired/duplicate/concurrent confirmation; concurrent password reset single use; password reset enumeration/SMTP failure log redaction.
- **Backend functional (`productionSecurity.functional.test.ts`, updated 13 tests):** all prior coverage retained and adapted to new secure contracts.
- **Frontend tests:** existing 15 resolver tests + 2 new auth-flow tests (fragment/query token extraction, internal-only redirect validation) = **17**.
- **Operational tests (`scripts/tests/backup-safety.test.mjs`):** **9** tests for crypto key/tamper/wrong key, platform permission branch (Darwin + simulated GNU/Linux), failed backup cleanup, insecure permissions/production unencrypted refusal, fail-closed DB inspection failures, invalid manifest/wrong key/corruption/unsafe archives (symlink/hardlink/traversal/absolute/device), populated DB guard/fresh restore success, legacy v1 explicit compatibility, partial upload failure reporting.

## I. Exact commands executed

```bash
# Backend
cd backend
npm test
npm run test:unit
npm run test:functional
npm run typecheck
npm run build
npm audit
# Frontend
cd ../frontend
npm test
npm run typecheck
npm run build
npm run check:production-assets
npm audit
# Operations
cd ..
npm run test:ops
for f in scripts/*.sh; do bash -n "$f"; done
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD= bash scripts/verify-backup-restore.sh
bash scripts/package-release.mjs
bash scripts/verify-release-package.sh release/medora-hms-source-<timestamp>.tar.gz
# Plus migration legacy/fresh/dev checks, production smoke script (disposable DB/user/env), and browser QA scripts.
```

Browser QA was run with local Playwright/Chrome against dev servers (or production build for CSP), always with synthetic QA records removed by exact IDs:
- `qa-production-auth.js` updated for new password-confirm MFA setup dialog: 5/5 steps (dev-only helper, temp-password change, profile MFA enrollment, MFA challenge login, recovery-code login).
- `qa-security-ui.js`: 2/2 steps (admin controlled Change email dialog; Profile email-change guard with SMTP disabled).
- `qa-resolver-components-adapted.js`: 15/15 steps across all 14 resolver forms, using a temporary linked QA Doctor because local developer doctor DOC-1001 had been renamed earlier (local data, not code).
- `qa-doctor-workspace.js`: 4/4 doctor dashboard/restricted route/clinical summary/consultation steps (cleanup verified zero QA leftovers).
- `qa-password-pages.js`: 2/2 forgot-disabled and reset-invalid-token screens.
- `qa-production-csp.js`: HTTPS static/proxy harness with Nginx CSP served the production build; login/dashboard/doctors/billing/invoice print/profile/admin users loaded with MUI styling/fonts/10 doctor photos and 0 errors.
- Legacy broad scripts still containing hard-coded old doctor identity fail only at that stale credential step; admin/staff/form/role flows they cover pass and doctor flows are verified by the temporary linked Doctor QA above. No application regression found.

## J–U. Actual results

| Area | Command | Result |
| --- | --- | --- |
| Backend unit | `npm run test:unit` | **12 suites, 76 tests passed** |
| Backend functional | `npm run test:functional` | **6 suites, 70 tests passed** |
| Backend full | `npm test` | **18 suites, 146/146 passed** |
| Frontend | `npm test` | **17/17 passed** |
| Operational backup tests | `npm run test:ops` | **9/9 passed** |
| Backend TS | `npm run typecheck` | Passed |
| Frontend TS | `npm run typecheck` | Passed |
| Backend build | `npm run build` | Passed |
| Frontend build | `npm run build` | Passed (87 files) |
| Backend audit | `npm audit` | 0 vulnerabilities |
| Frontend audit | `npm audit` | 0 vulnerabilities |
| Production asset scan | `npm run check:production-assets` | Passed (87 files, no demo credentials/hints) |
| Backup real round trip | `verify-backup-restore.sh` | `BACKUP_RESTORE_VERIFICATION_PASSED (rows=4, uploaded_files=3, encrypted=true, overwrite_guard=true)` |
| Shell syntax | `bash -n scripts/*.sh` | All passed |
| Migration legacy/fresh/dev | see §F | Passed (9 migrations, preserved rows, 21 tables fresh) |
| Production smoke | disposable DB/user, built API port 4199 | `PRODUCTION_SMOKE_OK`: bound 127.0.0.1, docs 404, registration disabled, demo login 401, config rejections incl. all-zero MFA key/public API_HOST/partial SMTP, CLI bootstrap/duplicate/weak/`--password` checks, mandatory admin MFA enrollment, encrypted secret, zero demo rows |
| Clean package build | `node scripts/package-release.mjs --output-dir <temp>` + `bash scripts/verify-release-package.sh <archive>` | Created 354-file archive (SHA-256 verified, no secrets/runtime artifacts); clean extraction + `npm ci` + typecheck/build/asset scan → `CLEAN_RELEASE_PACKAGE_VERIFIED` |

## V. Remaining limitations and hosting checks not executable here

- **Actual Linux execution of backup permission branch**: current workstation is macOS and no Docker/Podman is installed. GNU/Linux branch (`uname -s` → `stat -c '%a'`) was verified through a mocked platform/`stat` helper in the test suite; actual Ubuntu execution of `backup.sh`/`restore.sh` should be part of staging acceptance (`bash -n` already passed). No claim of actual Linux command execution is made.
- **Live VPS checks**: Nginx config syntax (`nginx -t`), systemd service start, TLS certificate/handshake, UFW/firewall, MySQL private network/TLS, actual off-site transfer and production restore drill remain owner/hosting tasks. Local HTTPS CSP harness and disposable local DB backup/restore/tests passed.
- **Real SMTP provider**: tested with injected capture/failure transport, not an external SMTP service.
- **Single API instance**: in-memory rate limiting; multi-instance needs shared store.
- **Doctor directory images** remain publicly accessible managed random-name assets (existing behavior/tests); patient/staff photos are authenticated/no-store. Fresh production package/database has no demo uploads.
- **Audit log tamper evidence** is insert-only via API/admin read-only, not cryptographic WORM against DB administrators.
- **Password minimum remains 8** for backward compatibility; bcrypt 72-byte limit enforced, passphrases recommended.
- **No real-world hospital/regulatory certification**; independent security/privacy/operational assessment required before PHI use.
- No Git commit, push or deployment performed.

## W. Final recommendation

**READY FOR CONTROLLED STAGING DEPLOYMENT.** All code-level authentication, recovery, email-change, logging, backup/restore, config and packaging blockers from the independent follow-up audit are fixed and covered by passing automated/browser verification. Complete the documented Linux/Nginx/systemd/TLS/SMTP/off-site-backup checks with owner-provided infrastructure and secrets before any public production release; do not process real patient data without independent security and healthcare compliance review.
