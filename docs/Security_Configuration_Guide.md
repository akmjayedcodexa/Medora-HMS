# Medora HMS — Security Configuration Guide

This guide documents environment configuration, token/session assurance, step-up rules, email/password recovery, rate limiting, logging and deployment security. Never commit real secrets; templates contain placeholders only.

## 1. Environment variables

| Variable | Dev/test default | Production rule |
| --- | --- | --- |
| `NODE_ENV` | `development` (tests set `test`) | Must be `production`; production does not auto-load `backend/.env` |
| `PORT` | `4000` | 1–65535 |
| `API_HOST` | `0.0.0.0` dev/test | Defaults to `127.0.0.1` in production; must be loopback (`127.0.0.1`, `localhost`, `::1`), RFC1918 private IPv4, private IPv6 (`fc00::/7`) or explicit private/container hostname; wildcard/`0.0.0.0`/`::`/public IP rejected |
| `APP_URL` | `http://localhost:5173` | HTTPS origin only; no credentials, query, fragment or sub-path; used for reset/email-change links |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated origins; production requires HTTPS; no wildcard/credentials/path/query/fragment |
| `DB_HOST/PORT/USER/PASSWORD/NAME` | local `root` empty password | `DB_PASSWORD` non-empty; `DB_USER` must not be `root/admin/mysql/sys`; remote `DB_HOST` requires `DB_SSL=true` |
| `DB_SSL`, `DB_SSL_CA_PATH` | `false` / unset | Hub uses `rejectUnauthorized: true` with optional pinned CA (`ssl-ca` also passed to backup/restore MySQL clients) |
| `DB_SERVER_PUBLIC_KEY_PATH` | unset | Optional pinned RSA public key for non-TLS loopback MySQL 8.4 `caching_sha2_password`; not used for remote production (TLS required) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | required (`test-...` fixtures) | ≥32 chars, ≥12 distinct chars, not placeholder/repeated/periodic (e.g. repeated short pattern), and distinct |
| `JWT_ACCESS_EXPIRES_MINUTES`, `JWT_REFRESH_EXPIRES_DAYS` | `15`, `7` | Bounded lifetimes; preserve short-lived access tokens |
| `BCRYPT_ROUNDS` | `12` (tests `4`) | Production 10–15 |
| `COOKIE_SECURE` | `false` (test/development) | Must be true in production |
| `TRUST_PROXY` | `0`/false | Set `1` behind one Nginx hop; accepts hop count or Express trusted-proxy value; rejects `*`/`all`; `true` maps to 1 hop |
| `UPLOAD_ROOT` | `backend/uploads` (test `uploads-test`) | Persistent absolute path outside web root |
| `REGISTRATION_ENABLED` | `true` (production default `false`) | Backend enforces; UI hides registration when disabled |
| `DEMO_CREDENTIALS_ENABLED` | `false` (local `.env` may set `true`) | Must not be true in production; dev helper route not mounted in production |
| `API_DOCS_ENABLED` | `true` dev/test | Production always disabled (404) |
| `MFA_REQUIRED_ROLES` | empty dev/test (production always includes `admin`) | Can add `staff`, `doctor`; recommended full-MFA production: `admin,staff,doctor` |
| `MFA_ENCRYPTION_KEY` | optional/test fixture | Required when any role requires MFA (always production); 32 random bytes as 64 hex or base64; rejects placeholders, all-zero, repeated-byte and low-entropy (<16 distinct bytes) keys |
| `MFA_ISSUER` | `Medora HMS` | Authenticator display issuer |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | 5–240 |
| `EMAIL_CHANGE_TTL_MINUTES` | `30` | 5–240 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | unset | Fully unset = valid (email features disabled); partial config rejected (`SMTP_HOST`+`SMTP_FROM` required, port 1–65535, secure boolean); transport enforces TLS (`secure` or `requireTLS`) |
| `LOG_LEVEL` | `info` (test `error`) | `error|warn|info|debug`; JSON structured redacting logger |

Validation helpers are exported for unit tests (`validateClientOrigins`, `validateAppUrl`, `isStrongProductionSecret`, `validateSmtpEnvironment`, `validateApiHost`, `parseMfaEncryptionKey`, `parseRequiredRoles`). Generate secrets with `openssl rand -hex 48` and `openssl rand -hex 32`.

## 2. Token assurance and actual authentication time

Access and refresh tokens carry signed assurance metadata in addition to `role/type/tv/jti`:

- `authTime`: epoch seconds of actual successful primary password authentication or approved step-up; **not** token issuance/refresh time.
- `amr`: array containing `'password'`, and `'mfa'` or `'recovery_code'` after successful MFA completion.
- `mfaAt`: epoch seconds of the last successful MFA verification for the session (when applicable).

Rules:

- Password login sets `authTime=now`, `amr=['password']`. For MFA-enabled accounts or roles requiring enrollment, login returns only a short-lived restricted challenge (`mfa_login` 5 min or `mfa_enrollment` 10 min) — never access/refresh tokens.
- Completing MFA login/enrollment verifies the restricted challenge, consumes its DB row (`auth_challenges`), increments token version for enrollment, and builds the session from the **locked transactional user snapshot** with `authTime` from the password challenge, `amr` including `mfa`/`recovery_code`, and `mfaAt=now`. Recovery-code use also increments `token_version`.
- Profile MFA enable requires current password + valid new TOTP, increments `token_version` in the same transaction as `mfa_enabled`, invalidates every earlier access/refresh token/challenge, and returns a fresh verified session (new cookie/access token). The client replaces its in-memory token; pre-enrollment tokens return 401.
- Refresh rotation locks the user, verifies active status/token version/password-change/MFA policy/assurance, atomically claims old refresh `jti`, and issues new tokens **preserving `authTime`, `amr`, `mfaAt`** from the verified refresh token. Refresh never resets `authTime`.
- `authenticate` enforces assurance level on every request: an MFA-enabled account or mandatory-MFA role cannot use a password-only token (`403 MFA_REQUIRED` / `MFA_ENROLLMENT_REQUIRED`), even if token version matched. Restricted tokens never authenticate normal APIs.
- `requireRecentAuth(maxAge)` checks `authTime` only; a refreshed token with an old `authTime` gets `403 REAUTH_REQUIRED`. Fresh login or legitimate password+MFA step-up is required.
- Concurrent security changes cannot produce a session from stale state: MFA enable/login verification/enrollment completion/refresh lock the user row and check expected `token_version`/challenge validity inside the transaction; sessions use that snapshot rather than a post-commit reread. Challenge consumption and TOTP/recovery usage are atomic and single-use; five failed MFA attempts invalidate the challenge.

## 3. Step-up authentication for sensitive actions

Sensitive operations verify the current password again and, when MFA is enabled, a fresh 6-digit TOTP code (replay-protected via `mfa_last_used_step` and consumed in the same transaction). These work even after token refresh because they re-verify credentials rather than relying on `iat`:

- Enable/disable MFA and regenerate recovery codes (profile).
- Change own password (`PATCH /api/profile/password`, optional `mfaCode` field becomes required when MFA enabled).
- Self-service email change request (`POST /api/profile/email-change`), administrator email change, administrator password/MFA reset, and administrator role changes (`PUT /api/users/:id` when role changes).
- MFA setup from Profile additionally requires recent actual authentication (`requireRecentAuth` on `/api/profile/mfa/setup`) and current password body; login-driven enrollment instead uses the restricted login challenge.

Passwords/TOTP codes are never stored in tokens; TOTP success is tracked with replay protection. Disable/reset/session revocation invalidate challenges and increment token versions where needed.

## 4. Email address changes

Email addresses control sign-in and recovery, so they are not changed by ordinary `PUT /api/profile` or `PUT /api/users/:id` (these return `409 EMAIL_CHANGE_REQUIRES_SEPARATE_FLOW` / `EMAIL_CHANGE_REQUIRES_DEDICATED_FLOW` if email differs; profile still updates full name/photo/avatar).

- **Self-service (SMTP configured):** `POST /api/profile/email-change` requires current password + MFA step-up when enabled, rejects duplicates/same email, stores a SHA-256 hash of a 32-byte random token in `email_change_tokens` with `EMAIL_CHANGE_TTL_MINUTES` expiry, supersedes previous tokens, and emails a fragment link `${APP_URL}/confirm-email-change#token=...` to the new address. `POST /api/auth/confirm-email-change` (rate-limited) validates single-use/expiry/active account, checks uniqueness inside the transaction, updates `users.email` and linked `doctors.email`, consumes the token, increments `token_version`, and invalidates password-reset tokens, other email-change tokens and auth challenges. The old address receives a notification email (if delivery is available). The user must sign in again; MFA state remains enabled. Concurrent confirmations succeed at most once; taken/duplicate addresses conflict (`409 EMAIL_IN_USE`). Delivery failure invalidates the issued token and returns `503 EMAIL_CHANGE_DELIVERY_FAILED` without claiming success.
- **Administrator-assisted (SMTP disabled):** `POST /api/users/:id/email` is admin-only, requires admin password + MFA step-up when admin MFA is enabled, updates the user/linked doctor email, revokes target sessions and invalidates reset/email-change tokens/challenges, and audits `user.email_changed_by_admin`. When SMTP is configured this endpoint refuses (`409 EMAIL_CHANGE_VERIFICATION_REQUIRED`) so ownership cannot be bypassed. Users cannot set their own email directly; when SMTP is disabled Profile explains to contact an administrator.

## 5. MFA details

- `otplib` 13.6 RFC 6238 TOTP (SHA-1, 6 digits, 30s period, ±1 step window) + `qrcode` data URL. Secrets encrypted with AES-256-GCM (`v1.iv.tag.ciphertext`) using `MFA_ENCRYPTION_KEY` and fixed AAD; pending setup secrets encrypted and expire after 10 minutes.
- Ten 64-bit recovery codes shown once on enable/regenerate, stored only as SHA-256 hashes in `user_mfa_recovery_codes`, single-use with `used_at`.
- Mandatory production admin enrollment; optional staff/doctor unless configured. Admin MFA cannot be disabled while required by policy. MFA cannot be bypassed through refresh, optional flags, direct API requests or password reset.
- Lockout safeguards: challenge attempts max 5; route/IP `mfaLimiter`; TOTP step replay guard; factor changes require recent auth + password/TOTP; admin resets require admin step-up; recovery use revokes earlier sessions.

## 6. Password recovery

- **Email path (SMTP configured):** `POST /api/auth/forgot-password` rate-limited 5/15 min/IP, generic `200` message for all syntactically valid emails, async delivery tracked internally with failure logging that does not change public status/body/account enumeration, constant 15 ms baseline, hashed 32-byte single-use expiring tokens. Reset link uses fragment (`/reset-password#token=...`) so tokens never appear in HTTP access logs. `POST /api/auth/reset-password` atomically consumes a valid token, enforces different password, revokes all sessions, invalidates reset/email-change tokens/challenges, and audits; MFA remains required at next login. Invalid/expired/reused/concurrent-losing tokens all return `400 INVALID_RESET_TOKEN` with same message.
- **SMTP disabled:** forgot endpoint returns `503 PASSWORD_RECOVERY_UNAVAILABLE` for everyone; UI shows disabled state. Administrator-assisted temporary-password reset remains available.
- **SMTP partially configured/invalid:** startup/validator rejects. SMTP credentials are never transmitted without TLS (`secure` for SMTPS, `requireTLS` for STARTTLS).

## 7. Logging and secret handling

- Backend has no request/body logger; error handler logs only method/query-stripped path + sanitized error. Structured JSON logger redacts keys matching password/token/secret/authorization/cookie/code/hash and sanitizes URLs, long token-like strings, credential assignments and email addresses in values/error messages. SMTP/database/library errors are converted via `sanitizeErrorForLog` before logging (tested).
- Nginx template uses `log_format medora_sanitized` with `$request_method $uri $server_protocol` — no query string, `$http_referer`, `$http_authorization` or `$http_cookie`. Recovery/verification links use URL fragments; frontend `Referrer-Policy: no-referrer` and `<meta name="referrer" content="no-referrer">`; API responses and Nginx HTML are `no-store`. Nginx denies `.env/.pem/.key/.sql/.log/.bak/.tmp` static extensions and dotfiles; `server_tokens off`.
- Never log passwords, hashes, JWTs, cookies, reset/verification tokens, TOTP secrets, recovery codes or DB/backup secrets. Backup scripts use temporary mode-600 MySQL option files and remove them on exit; key material is validated/read only by Node crypto/OpenSSL helpers and never printed.

## 8. Rate limiting, proxy and API exposure

Limits (production/development; normal tests bypass, security tests force real enforcement):

| Limiter | Limit |
| --- | --- |
| Login per IP failed | 10 / 15 min |
| Login per account/email failed | 10 / 15 min |
| Registration | 10 / hour |
| Forgot password | 5 / 15 min |
| Reset password submit | 10 / 15 min |
| Email-change confirmation | 10 / 15 min |
| MFA verify failed | 10 / 15 min + 5-attempt challenge cap |
| Refresh | 120 / 15 min |
| Sensitive security actions | 60 / 15 min |
| General API | 5000 / 15 min |

`API_HOST` defaults to `127.0.0.1` in production so the API is never directly exposed; Nginx proxies `/api`/`/uploads` and overwrites `X-Forwarded-For` with `$remote_addr`. Set `TRUST_PROXY=1` for that single hop; never trust arbitrary client-supplied forwarding headers. Counters are in-memory: one API instance only; multi-instance requires a shared store. `/api/health` is minimal; Swagger `/api/docs*` is not mounted in production.

## 9. Headers/CSP and uploads

API Helmet sets strict CSP (`default-src 'none'`), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, HSTS in production and `Cache-Control: no-store` on `/api`. Nginx adds frontend-compatible CSP (`style-src 'self' 'unsafe-inline'` for MUI/Emotion, local fonts, `img-src 'self' data: blob:` for QR/protected photos, printed invoice support). Developer/test Swagger gets its own relaxed CSP only outside production.

Uploads retain magic-byte/MIME validation, 5 MB and dimension limits, JPEG 512×512 re-encode, server-generated names, path/traversal checks and post-commit cleanup. Patient/staff photos are authenticated no-store API streams; doctor professional images remain limited to managed `/uploads/doctors/` (documented boundary).

## 10. Backup/restore configuration

Backups use Node AES-256-GCM (format v2, scrypt key derivation, authenticated, verified before atomic publish) with platform-correct key permission checks (`stat -f %Lp` on Darwin, `stat -c %a` on Linux; 600/400 accepted, insecure rejected). Production requires `BACKUP_ENCRYPTION_KEY_FILE`; non-production unencrypted backups require explicit `BACKUP_ALLOW_UNENCRYPTED=true`. Restore validates manifest/checksums/decryption/archive entries and fails closed on DB inspection errors; existing populated DB needs explicit overwrite/production authorization. See `docs/Backup_and_Recovery_Guide.md`.

## 11. Pre-deployment checks

```bash
cd backend && npm run typecheck && npm run build && npm audit
cd ../frontend && npm run typecheck && npm run build && npm run check:production-assets && npm audit
```
