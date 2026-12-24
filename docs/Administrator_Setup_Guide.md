# Medora HMS — Administrator Setup Guide

## 1. Development and demonstration accounts

Local development uses `database/seed.sql` through `npm run db:init`. Seeded accounts are fictional; demo seeding is never automatic in production and the CLI refuses production seeding. The login page demo helper is mounted/loaded only when `NODE_ENV=development` and `DEMO_CREDENTIALS_ENABLED=true`. Production build asset scanning verifies known demo credentials/hints are absent.

## 2. Creating the first production administrator

Use the interactive CLI with the production environment and migration/provisioning DB account:

```bash
cd /opt/medora-hms/backend
npm run create-admin -- --name "Hospital IT Lead" --email admin@your-domain.example
```

The CLI:

1. Accepts full name and a validated email (prompts for missing values).
2. Prompts twice for a strong password without echoing it.
3. Validates the password policy (8–72 bytes, with uppercase, lowercase, number and special character) and confirmation.
4. Rejects duplicate accounts.
5. Hashes with bcrypt using `BCRYPT_ROUNDS`.
6. Creates an active self-approved administrator and records `user.bootstrap_admin` in the audit log.
7. Prints only public account fields — never the password or hash.

`--password`/`--password=...` are rejected. There is no default password and no unauthenticated web setup endpoint.

### Protected automated provisioning

Use a protected file rather than command-line arguments:

```bash
sudo install -m 600 /dev/null /run/medora-admin-password
# Write the strong password using your secret tooling, then:
ADMIN_PASSWORD_FILE=/run/medora-admin-password \
  npm run create-admin -- --name "Hospital IT Lead" --email admin@your-domain.example
# Remove/shred the password file immediately.
```

The file must be a regular file with mode `600` or `400`. Piped stdin (password + confirmation lines) also works for automation and is never echoed.

## 3. First login and mandatory MFA

In production, administrators must enroll TOTP MFA before receiving a full session:

1. Sign in with the new administrator email/password.
2. The login flow returns a restricted short-lived enrollment token (no access token/cookie) and shows **Set up two-factor authentication** with QR + manual base32 key.
3. Scan with Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app and enter the 6-digit code.
4. The backend verifies the code, atomically increments `token_version` (invalidating any pre-enrollment password-only tokens), activates MFA and issues a fresh session with `password + mfa` assurance and ten one-time recovery codes.
5. Save the recovery codes offline; they are displayed only once and stored only as SHA-256 hashes.

Enrollment from **My profile** (optional MFA for staff/doctors) requires a recent sign-in (`authTime` within 10 minutes), the current password before viewing the setup key, and the current password + new TOTP code to activate. On activation the old session and refresh token are invalidated and a fresh MFA-verified session is issued.

Production always requires MFA for administrators. For systems handling sensitive patient information, set `MFA_REQUIRED_ROLES=admin,staff,doctor` (the recommended full-MFA production template); otherwise staff/doctor MFA is optional.

## 4. Staff, Doctor and Administrator management

Only authenticated administrators can use **Staff & access**. Staff and Doctors cannot create or modify accounts.

### Standard accounts

**Staff & access → Add staff**: choose role `staff` or `admin`, name and email; initial password optional. If left blank a strong temporary password is generated and shown once. Temporary-password accounts can only access the scoped password-change endpoint until the user replaces it at first sign-in; all earlier sessions are revoked and a fresh sign-in is required.

### Doctor accounts

Create the clinical doctor record first in **Doctors**, then link it via **Staff & access → Add staff** role `doctor` (or `npm run create-doctor-account -- --doctor-id ...`). One user maps to one clinical doctor; linked accounts keep the Doctor role. Editing full name synchronizes both records; changing email updates both records via the verified/administrator-assisted email workflow below.

### Approvals, block/unblock and role changes

- Pending registrations (when `REGISTRATION_ENABLED=true`) can be approved/rejected.
- Blocking revokes sessions via `token_version`; self-blocking and blocking/demoting the final active administrator are refused.
- Changing a role requires the acting administrator's current password and, when their MFA is enabled, a fresh 6-digit TOTP code. A successful role change increments the target's `token_version`, invalidating existing sessions/challenges.
- Unblocking restores sign-in but not previously issued tokens.

### Administrator-assisted security actions

Available from the active account's overflow menu, each requires the acting administrator's current password and (if the administrator has MFA enabled) a fresh TOTP code:

- **Reset password**: generates a one-time strong temporary password shown once, sets first-login change required, revokes the target's sessions/reset tokens/challenges, and audits `user.password_reset_by_admin`.
- **Reset MFA**: clears encrypted TOTP secret and recovery codes, revokes sessions/challenges/email-change tokens, and audits `user.mfa_reset`. Target must re-enroll (mandatory for production administrators). Self-target is refused.
- **Change email**: available only while SMTP/email delivery is disabled; requires administrator step-up, updates the sign-in email and linked doctor email, revokes target sessions, invalidates password-reset/email-change tokens and challenges, and audits `user.email_changed_by_admin`. When SMTP is enabled the administrator cannot bypass ownership verification; the account holder must verify the new address from Profile settings.
- **Revoke sessions**: invalidates all active sessions/challenges (audited `user.sessions_revoked`).

## 5. User self-service security settings

In **My profile**:

- **Password change**: requires current password and, when MFA is enabled, a fresh authenticator code. All sessions are invalidated; sign in again.
- **MFA management**: after MFA enrollment, regenerate recovery codes or disable optional MFA only after current password + valid TOTP. Disabling is refused when MFA is required by role policy. Disable/regeneration/recovery use invalidate affected sessions/challenges.
- **Email change**: when SMTP is configured, entering a different email opens a confirmation dialog requiring current password and (if enabled) MFA code. A single-use hashed token is emailed to the new address as a URL fragment (`/confirm-email-change#token=...`). The old email stays active until confirmed. Confirmation updates the email (and linked doctor email), revokes all sessions, invalidates password-reset tokens/challenges, and notifies the old address. When SMTP is disabled, Profile shows a controlled message directing the user to administrator assistance.
- **Sign out all sessions**: valid session required; increments token version and clears cookie.

If a session's actual authentication time is older than the recent-auth window (e.g. after token refreshes), recent-auth-guarded operations return `REAUTH_REQUIRED`; the user should sign in again (token refresh never makes a session "recent").

## 6. Password recovery

### Email recovery (optional SMTP)

Enabled only when `SMTP_HOST` and `SMTP_FROM` are configured. `POST /api/auth/forgot-password` returns the same generic message/status for existing and nonexistent syntactically valid emails, schedules delivery asynchronously, uses a 15 ms response baseline, stores only SHA-256 token hashes, expires tokens (`PASSWORD_RESET_TTL_MINUTES`, default 30), supersedes older tokens, and writes tokens in fragment URLs (`/reset-password#token=...`) so Nginx/access logs never see them. Delivery failures are logged internally without revealing account existence; the token is invalidated. If SMTP is not configured, requests receive `503 PASSWORD_RECOVERY_UNAVAILABLE` (global disabled state, no enumeration).

A successful reset updates the password, revokes all sessions, invalidates reset/email-change tokens and pending challenges, but **does not disable MFA**. MFA is still required at next sign-in.

### Administrator-assisted recovery

When SMTP is unavailable (or email recovery is disabled), use **Reset password** in Staff & access as described above. This workflow always works and requires administrator step-up.

## 7. MFA recovery and emergency break-glass

1. User signs in with a saved single-use recovery code. Using it consumes the code, revokes all previous sessions, increments token version and audits `auth.mfa_recovery_used`.
2. Another administrator uses **Reset MFA** (requires their password + MFA step-up and recent session) and the user re-enrolls.
3. If no administrator can sign in and recovery codes are lost, perform an approved offline break-glass on the DB host using the migration account after taking a backup:

```sql
UPDATE users
SET mfa_enabled = 0,
    mfa_secret_encrypted = NULL,
    mfa_pending_secret_encrypted = NULL,
    mfa_pending_created_at = NULL,
    mfa_enrolled_at = NULL,
    mfa_last_used_step = NULL,
    token_version = token_version + 1
WHERE email = 'admin@your-domain.example';
DELETE FROM user_mfa_recovery_codes
WHERE user_id = (SELECT id FROM users WHERE email = 'admin@your-domain.example');
UPDATE auth_challenges SET used_at = NOW() WHERE used_at IS NULL
  AND user_id = (SELECT id FROM users WHERE email = 'admin@your-domain.example');
DELETE FROM email_change_tokens WHERE user_id = (SELECT id FROM users WHERE email = 'admin@your-domain.example');
```

Record the incident/action in the hospital's security log. MFA enrollment is still required at next sign-in for production administrators. Never expose a web-based recovery bypass endpoint.

## 8. Audit checklist

Confirm `activity_logs` contains `user.bootstrap_admin`, `auth.login`/`auth.login_failed`, `auth.mfa_enrolled`/`auth.mfa_verified`/`auth.mfa_failed`/`auth.mfa_recovery_used`, `auth.mfa_disabled`, `profile.email_change_requested`/`profile.email_changed`, `user.email_changed_by_admin`, `user.password_reset_by_admin`, `user.mfa_reset`, session revocations and role changes. No passwords, hashes, JWTs, reset/verification tokens, TOTP secrets, recovery codes or verification codes are recorded.
