# Medora HMS — Production Deployment Guide

This guide covers a single-host Linux VPS deployment (Ubuntu 22.04/24.04 recommended) with Nginx, HTTPS, private MySQL 8 and systemd. Nothing is deployed automatically, no provider is assumed, and the commands match the files in this repository.

> The repository's local `.env`, demonstration data, demo accounts and uploaded demo portraits are for local development only. Production starts from an explicit environment, a schema-only database and a freshly provisioned administrator.

## 1. Architecture

```
Browser
  -> HTTPS (Nginx, TLS 1.2/1.3, port 443)
  -> React production static build (same origin) + /api + managed /uploads proxy
  -> Express API (Node.js 22 LTS, systemd, API_HOST=127.0.0.1:4000)
  -> Private MySQL 8 database (least-privilege runtime account; TLS for remote DB)
```

Only ports 22 (restricted admin source if possible), 80 and 443 should be exposed at the firewall. The API port `4000` binds to `127.0.0.1` by default in production and must not be exposed publicly. MySQL 3306 must be bound to loopback/private network only.

The reference deployment runs one API process because rate limiting uses an in-memory store. Do not run multiple API instances without adding a shared rate-limit store.

## 2. Environment separation

| Environment | `NODE_ENV` | Database | Uploads | Demo seeding / login helper |
| --- | --- | --- | --- | --- |
| Development | `development` | `medora_hms` | `backend/uploads` | Demo seed; helper only when `DEMO_CREDENTIALS_ENABLED=true` |
| Test | `test` | `medora_hms_test` | `backend/uploads-test` | Disposable fixtures only |
| Production | `production` | Dedicated production DB | Persistent path such as `/var/lib/medora-hms/uploads` | Never seeded; demo helper route not mounted; flags rejected |

Production does not auto-load `backend/.env`; values come from systemd `EnvironmentFile`/process environment. Production startup rejects placeholder/weak/periodic/repeated JWT secrets, equal secrets, empty `DB_PASSWORD`, root/shared `DB_USER`, remote DB without TLS, `COOKIE_SECURE=false`, non-HTTPS `APP_URL`/`CLIENT_URL`, missing/weak `MFA_ENCRYPTION_KEY`, all-interface `API_HOST`, partial SMTP configuration, `ALLOW_DEMO_SEED=true` and `DEMO_CREDENTIALS_ENABLED=true`.

## 3. Prerequisites (Ubuntu)

```bash
sudo apt update
sudo apt install -y nginx mysql-client tar openssl curl ca-certificates
# Install Node.js 22 LTS and npm from your organisation's approved NodeSource/VOLTA mirror.
node --version   # >= 22
npm --version
```

On the database host install MySQL Server 8.0/8.4. Add a dedicated non-root Linux service user:

```bash
sudo useradd --system --home /opt/medora-hms --shell /usr/sbin/nologin medora
sudo install -d -o medora -g medora -m 750 /var/lib/medora-hms/uploads /var/log/medora-hms
```

## 4. Obtain a clean release package

From the source repository run:

```bash
npm run package:release
```

The command creates `release/medora-hms-source-<timestamp>.tar.gz` plus `.sha256`. It excludes real `.env` files, `node_modules`, `.git`, `.DS_Store`, `__MACOSX`, local runtime uploads, test artifacts, backups, logs, keys/certificates and local database dumps. Demo registered uploads are not packaged, and no seed script runs automatically. Verify a package independently with:

```bash
bash scripts/verify-release-package.sh release/medora-hms-source-<timestamp>.tar.gz
```

Transfer the archive to `/opt/medora-hms`, verify SHA-256, and extract as the deployment user. The archive contains lockfiles; install dependencies on the server with:

```bash
cd /opt/medora-hms/backend && npm ci
cd /opt/medora-hms/frontend && npm ci
```

Alternatively install directly from a reviewed checkout (never copy a developer `.env`, `.git` directory, `node_modules`, or local uploads into production).

## 5. Database provisioning and migrations

As a DBA/root create the database and separate least-privilege accounts using `deploy/mysql/medora-runtime-user.sql.example` as a template (replace every placeholder; never commit passwords). The runtime account gets only `SELECT, INSERT, UPDATE, DELETE`; the migration account handles DDL during maintenance. Enable TLS for remote connectivity (`REQUIRE SSL`, `DB_SSL=true`, optionally `DB_SSL_CA_PATH`). Never connect the application as root.

Create `/etc/medora-hms/backend.env` from `deploy/env/backend.production.env.example` with mode `600` owned by `root:medora`. Generate secrets with:

```bash
openssl rand -hex 48   # JWT_ACCESS_SECRET and a different JWT_REFRESH_SECRET
openssl rand -hex 32   # MFA_ENCRYPTION_KEY
```

Initialize a fresh database using the **schema-only** process (no demonstration data):

```bash
cd /opt/medora-hms/backend
# Load production environment variables into this shell (example: set -a; . /etc/medora-hms/migration.env; set +a)
npm run db:schema
npm run db:migrate
```

`db:schema` applies `database/schema.sql` only to an empty database. `db:migrate` applies numbered, idempotent, non-destructive migrations (`001`–`009`) and records them in `schema_migrations`. Migration `009_email_change_verification.sql` adds the hashed email-change verification table. Neither script seeds demo data; demo seed scripts hard-refuse production.

For an existing populated production database: take and verify a backup first (`docs/Backup_and_Recovery_Guide.md`), then run only `npm run db:migrate`. Existing rows and relationships are preserved.

Production backends also require the least-privilege runtime account; `DB_USER=root/admin/mysql/sys` is rejected.

## 6. Build the applications

```bash
cd /opt/medora-hms/backend && npm run build
cd /opt/medora-hms/frontend && npm run build
cd /opt/medora-hms/frontend && npm run check:production-assets
```

The frontend uses same-origin `/api` (`VITE_API_URL=/api`) and must not contain secrets or demo credentials. The asset scanner verifies production JS/HTML/CSS for known demo passwords/hints.

## 7. Provision the first administrator and enroll MFA

See `docs/Administrator_Setup_Guide.md`. Briefly:

```bash
cd /opt/medora-hms/backend
npm run create-admin -- --name "Hospital IT Lead" --email admin@your-domain.example
```

Enter the strong password twice at the hidden prompt (never use `--password`; optional protected `ADMIN_PASSWORD_FILE` with mode 600 is supported). On first production sign-in, mandatory TOTP MFA enrollment is required before any full session is issued. Save the ten recovery codes offline immediately.

## 8. Nginx, HTTPS and media routing

Copy and adapt:

- `deploy/nginx/medora-hms.conf.example` → `/etc/nginx/sites-available/medora-hms`
- `deploy/nginx/medora-security-headers.conf.example` → `/etc/nginx/snippets/medora-security-headers.conf`

Key properties:

- HTTP→HTTPS redirect, TLS 1.2/1.3, `server_tokens off`, HSTS and CSP compatible with Material UI/Emotion inline styles, local fonts, charts, QR data URLs, authenticated `blob:` photos and invoice printing.
- Same-origin `/api` and managed `/uploads` proxy to `127.0.0.1:4000`; SPA fallback serves `index.html`; hashed assets cached; HTML `no-store`.
- `client_max_body_size 6m` (backend enforces its 5 MB photo limit).
- Dotfiles and sensitive extensions (`.env`, `.pem`, `.key`, `.sql`, `.log`, dumps) denied.
- Access log uses `medora_sanitized` format with `$request_method $uri $server_protocol` and omits query strings, `Referer`, `Authorization` and `Cookie` so recovery/verification tokens cannot reach access logs.
- `X-Forwarded-For` is overwritten with `$remote_addr` (not appended) for a single trusted proxy; configure `TRUST_PROXY=1` in the API. Do not expose the API socket directly to clients or trust X-Forwarded-For from untrusted sources.

Enable and test:

```bash
sudo ln -s /etc/nginx/sites-available/medora-hms /etc/nginx/sites-enabled/medora-hms
sudo nginx -t && sudo systemctl reload nginx
```

Use your ACME client (e.g. Certbot) for TLS certificates and renewal; keep the HTTP-01 challenge location.

## 9. Backend systemd service

Install/adapt `deploy/systemd/medora-hms-api.service.example`:

```bash
sudo cp deploy/systemd/medora-hms-api.service.example /etc/systemd/system/medora-hms-api.service
# Adjust User/Group, paths and ExecStart (/usr/bin/node or your Node 22 path)
sudo systemctl daemon-reload
sudo systemctl enable --now medora-hms-api
sudo systemctl status medora-hms-api --no-pager
```

The service runs as non-root `medora`, uses `/etc/medora-hms/backend.env`, restarts on failure, applies systemd sandboxing and only writes to persistent upload/log paths. Backend listens on `API_HOST` (default `127.0.0.1` in production). Structured JSON logs go to journald; manage retention with `journalctl`/journald configuration, or use logrotate if shipping to files. Never log passwords, tokens, cookies, MFA secrets or recovery codes.

## 10. Persistent uploads

Set `UPLOAD_ROOT=/var/lib/medora-hms/uploads` in production and keep it outside the static web root. Patient and staff photos are streamed only through authenticated API endpoints (`/api/patients/:id/photo`, `/api/users/:id/photo`); doctor directory images are limited to `/uploads/doctors/` with random server-generated filenames. Back up and restore `UPLOAD_ROOT` together with MySQL.

## 11. Backups, firewall and operations

- Configure encrypted scheduled backups of MySQL and uploads with `scripts/backup.sh` and keep the encryption key separately from archives (`docs/Backup_and_Recovery_Guide.md`). Production requires `BACKUP_ENCRYPTION_KEY_FILE`; backups are authenticated AES-256-GCM (format v2) and publish atomically.
- Use an off-site/offline copy and test restores into disposable databases/temp upload directories. Never run restore tests against the production database.
- Firewall: expose only 80/443 publicly (and 22 from trusted admin addresses); leave 4000 bound to loopback/private interface; restrict 3306 to application hosts only. Example with UFW: `sudo ufw allow 80/tcp`, `sudo ufw allow 443/tcp`, `sudo ufw allow from <admin-ip> to any port 22 proto tcp`, `sudo ufw enable`.
- Configure SMTP only if self-service email password recovery and self-service email changes are wanted; otherwise both remain safely disabled and administrators use the assisted workflows.

## 12. Post-deployment verification

```bash
curl -fsS https://hms.example.org/api/health
curl -sI https://hms.example.org/ | grep -i 'content-security-policy\|strict-transport-security'
curl -s https://hms.example.org/api/auth/config      # registrationEnabled=false, emailPasswordRecoveryEnabled=false without SMTP
curl -s -o /dev/null -w '%{http_code}\n' https://hms.example.org/api/docs   # 404 in production
```

Then verify:

1. Admin login returns mandatory MFA enrollment, QR/manual key works, and no access token is issued before completion.
2. Demo credentials cannot sign in; no demo records exist.
3. `/api/health` 200; `/api/docs` 404; security headers present; API responses `Cache-Control: no-store`.
4. Create staff/doctor accounts, test first-login password change, block/unblock and session revocation.
5. If SMTP configured, test password reset and email-change links; tokens must be in URL fragments (not query logs) and single-use.
6. Trigger an encrypted backup, copy off-site, and restore it into an isolated test database/temp uploads directory.
7. Review `journalctl -u medora-hms-api` and Nginx logs for errors without sensitive values.

## 13. Update and rollback

1. Take and verify an encrypted backup before updates.
2. Deploy the new clean release directory alongside the previous release; run `npm ci`, `npm run build`, `npm run db:migrate` (additive migrations only).
3. Restart `medora-hms-api` and reload Nginx only if config changed; verify health and smoke tests.
4. Roll back application code by repointing the release symlink/path and restarting. Database migrations are additive; do not reverse them destructively. If recovery is required, follow the guarded restore procedure into a dedicated database and get owner approval for cutover.

## 14. Hosting inputs still required from the owner

Domain/DNS and TLS certificate/ACME account; production MySQL host/network/TLS CA and separate runtime/migration credentials; unique JWT secrets and `MFA_ENCRYPTION_KEY`; SMTP credentials/from address if email features are desired; encrypted off-site backup storage and key custody; monitoring/log shipping; and final privacy/compliance/security sign-off before real patient data is processed.
