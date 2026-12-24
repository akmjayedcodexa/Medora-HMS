# Medora HMS — Backup and Recovery Guide

## 1. What is protected

`scripts/backup.sh` captures:

1. **MySQL business records** — consistent `mysqldump` snapshot (`--single-transaction --routines --triggers --events --hex-blob`).
2. **Uploads** — tar.gz of `UPLOAD_ROOT` (doctor/patient/user profile photos).
3. **Manifest** — `formatVersion: 2` JSON with database name, UTC timestamp, encryption metadata, archive names and SHA-256 checksums. No credentials/keys.

Related files:

- `scripts/backup-crypto.mjs` — authenticated AES-256-GCM (format v2, scrypt KDF, verified before publish).
- `scripts/lib-backup-common.sh` — platform-correct permission checks, SHA-256, safe tar listing.
- `scripts/restore.sh` — fail-closed guarded restore.
- `scripts/verify-backup-restore.sh` — encrypted round-trip against disposable MySQL test DBs/temp uploads.
- `scripts/tests/backup-safety.test.mjs` — automated failure/corruption/traversal/fail-closed tests.

## 2. Prerequisites and credentials

- Bash, `mysqldump`/`mysql` clients (MySQL 8 compatible), `tar`, Node.js 22+, `openssl` (for legacy v1 compatibility only), `corerutils`/`coreutils` (`stat`, `mktemp`), `lsof` optional.
- Provide DB credentials via environment variables (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_NAME`, optional `DB_PASSWORD`). Scripts write a temporary mode-600 MySQL defaults file and remove it on exit/trap; credentials never appear in command arguments, logs or filenames.
- `BACKUP_ENCRYPTION_KEY_FILE` is a regular file with mode `600` or `400` and at least 32 characters of non-repetitive key material (e.g. `openssl rand -base64 48 > /etc/medora-hms/backup.key && chmod 600 ...`). **Store this key separately from the backups.**
- `UPLOAD_ROOT` defaults to `backend/uploads`; production e.g. `/var/lib/medora-hms/uploads`.
- Remote MySQL via TLS: set `DB_SSL=true`, optionally `DB_SSL_CA_PATH=/etc/medora-hms/mysql-ca.pem`; backup/restore write `ssl-mode=VERIFY_IDENTITY` and `ssl-ca` into the temporary client config. For local non-TLS loopback backup/restore clients, use your MySQL client's configured authentication; the Node application also supports `DB_SERVER_PUBLIC_KEY_PATH` for local pinned-key auth.

## 3. Backup behavior and policy

```bash
cd /opt/medora-hms
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=medora_backup DB_NAME=medora_hms
export DB_PASSWORD='...'    # inject via secure environment, not shell history on shared hosts
export UPLOAD_ROOT=/var/lib/medora-hms/uploads
export BACKUP_DIR=/var/backups/medora-hms
export BACKUP_RETENTION_DAYS=30
export BACKUP_ENCRYPTION_KEY_FILE=/etc/medora-hms/backup.key
export NODE_ENV=production

bash scripts/backup.sh
```

- **Production (`NODE_ENV=production`) requires `BACKUP_ENCRYPTION_KEY_FILE`.** The script validates key file permissions (platform-correct: Darwin `stat -f '%Lp'`, Linux `stat -c '%a'`), key material and required commands, MySQL connectivity/database access and upload path **before** creating any plaintext dump.
- Output is built in a hidden private staging directory (`BACKUP_DIR/.medora-hms-staging.XXXXXX`), mode 700. Encryption uses AES-256-GCM with random salt/IV, scrypt-derived key, authenticated tag and verification; plaintext SQL/tar are removed immediately after encryption and before publish.
- Manifest and artifact checksums are verified; only then is the staging directory atomically renamed to `BACKUP_DIR/medora-hms-YYYYMMDDTHHMMSSZ`. Any failure cleans staging, temporary configs and plaintext files; no partial `medora-hms-*` directory is published.
- Retention prunes only `medora-hms-*` directories older than `BACKUP_RETENTION_DAYS` that contain a `manifest.json`; unrelated directories are never touched.
- Unencrypted backups are refused unless `BACKUP_ALLOW_UNENCRYPTED=true` **and** `NODE_ENV` is not production (explicit development-only option). Never use unencrypted backups for production data.

Manifest example (format v2):

```json
{
  "formatVersion": 2,
  "application": "Medora HMS",
  "database": "medora_hms",
  "timestamp": "20261223T120000Z",
  "createdAt": "2026-12-23T12:00:00Z",
  "encrypted": true,
  "encryption": { "algorithm": "aes-256-gcm", "format": "medora-hms-backup-v2", "kdf": "scrypt" },
  "databaseFile": "database.sql.enc",
  "uploadsFile": "uploads.tar.gz.enc",
  "databaseSha256": "…64 hex…",
  "uploadsSha256": "…64 hex…"
}
```

### Scheduling

`/etc/systemd/system/medora-backup.service`:

```ini
[Unit]
Description=Medora HMS encrypted backup
After=mysql.service

[Service]
Type=oneshot
User=medora-backup
Group=medora-backup
EnvironmentFile=/etc/medora-hms/backup.env
ExecStart=/opt/medora-hms/scripts/backup.sh
UMask=0077
```

`/etc/systemd/system/medora-backup.timer`:

```ini
[Unit]
Description=Daily Medora HMS backup

[Timer]
OnCalendar=*-*-* 02:15:00
Persistent=true

[Install]
WantedBy=timers.target
```

`systemctl enable --now medora-backup.timer`. Restrict backup env/key files to the backup service account. A cron job is equivalent if preferred.

### Off-site strategy

Copy the already-encrypted timestamped backup directory to independent storage after each run (for example `rsync` over SSH to an off-site backup host, S3-compatible object storage with versioning/object lock, or offline encrypted media). Apply separate retention (e.g. daily 30 days, weekly 12 weeks, monthly 12 months) and periodically restore a copy in an isolated environment. Never place backup archives in a web root or Git.

## 4. Safe restoration

Restore validates everything **before** changing any database or upload destination:

1. Arguments: `--backup`, `--database`, `--confirm-database` (must match), `--uploads-dir`, optional `--confirm-uploads-dir` (required when replacing a non-empty upload directory), `--overwrite-authorized`, `--allow-legacy-v1`, `--allow-unencrypted`.
2. Production/primary `medora_hms` target also requires `RESTORE_PRODUCTION_AUTHORIZED=I_UNDERSTAND_PRODUCTION_RESTORE`.
3. Upload destination is resolved and validated against system roots; existing non-empty directories require `--overwrite-authorized` and matching `--confirm-uploads-dir`; an isolated staging directory is created before DB restore.
4. Manifest fields, format version, encryption metadata, file names (no path separators/`..`), checksums and regular-file status are validated.
5. Encrypted v2 backups are authenticated/decrypted with `backup-crypto.mjs` (wrong key/tamper/corruption fails closed, temp work mode 700 cleaned on exit). Legacy v1 OpenSSL CBC backups are refused unless `--allow-legacy-v1` is explicitly supplied. Unencrypted backups are refused unless `--allow-unencrypted` is explicit.
6. Uploads tar is inspected for unsafe entries: absolute paths, `..` traversal, backslashes/NUL, symlinks/hardlinks/devices/FIFOs/other non-file/directory types are rejected using reliable process exit status (no swallowed errors/process-substitution masking).
7. MySQL target inspection runs **fail-closed**: any failure or unexpected output from the database existence query or table-count query aborts immediately; a failed query is never interpreted as “empty database.” Existing databases with tables require `--overwrite-authorized` + `RESTORE_OVERWRITE_CONFIRMATION=I_UNDERSTAND_RESTORE_OVERWRITE_<TARGET_DB>`.
8. If the target does not exist it is created; SQL restore failure reports that the database may be partially restored and uploads were not replaced. Uploads are extracted to a staging directory first; failures after DB restore report **PARTIAL RESTORE** explicitly. On success uploads are atomically moved into place (existing non-empty uploads preserved as sibling `.pre-restore-*` when overwrite authorized). Temporary configs/decrypted files/staging are cleaned on exit.

Thus MySQL inspection failure, manifest/checksum/auth failures, and unsafe archives all abort **before** any database mutation.

Example isolated restore:

```bash
export DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=medora_migrator DB_NAME=medora_hms
export DB_PASSWORD='...'
export BACKUP_ENCRYPTION_KEY_FILE=/etc/medora-hms/backup.key

bash scripts/restore.sh \
  --backup /var/backups/medora-hms/medora-hms-20261223T120000Z \
  --database medora_restore_test \
  --confirm-database medora_restore_test \
  --uploads-dir /var/lib/medora-restore-test/uploads
```

Production disaster recovery should first restore into a dedicated isolated database + temporary upload directory for validation/approval, then restore the production database with all explicit authorizations while the API service is stopped. Never run automated/destructive tests against `medora_hms`.

## 5. Verification performed

### Real MySQL isolated round trip

```bash
DB_HOST=127.0.0.1 DB_PORT=3306 DB_USER=root DB_PASSWORD= \
  bash scripts/verify-backup-restore.sh
```

Result:

```
BACKUP_RESTORE_VERIFICATION_PASSED (rows=4, uploaded_files=3, encrypted=true, overwrite_guard=true)
```

This creates/disposes `medora_hms_backup_src_test` / `medora_hms_backup_dst_test` and temp upload dirs, checks no plaintext in encrypted archives, restores, compares row counts and uploaded bytes, and confirms populated-database overwrite guard.

### Failure-safety regression tests (9 tests)

```bash
npm run test:ops   # node --test scripts/tests/*.test.mjs
```

Coverage includes:

- AES-GCM key validation, round trip, wrong-key rejection and tamper authentication failure.
- Platform permission helper on Darwin and simulated GNU/Linux `stat -c` branch; 600 accepted, 644 rejected. **Actual Linux execution was not available in this macOS workspace** (no Docker/Podman); real Linux branch uses `stat -c '%a'` and should be confirmed on the target Ubuntu host.
- Failed backup leaves zero staging/plaintext/published directories.
- Production unencrypted refusal and explicit development opt-in.
- Fail-closed restore on failed database existence check, failed table-count query, invalid count output and unexpected existence output — no DB mutations.
- Invalid manifest, wrong key, matching-checksum tampered ciphertext, and unsafe archives (symlink, hardlink, `..` traversal, absolute path, device entry) rejected before DB access.
- Populated DB overwrite guard and successful fresh isolated restore.
- Legacy v1 CBC backup refused without `--allow-legacy-v1` and restored with explicit flag.
- Failed upload extraction after DB restore reports partial restore honestly and does not create the target upload directory.

## 6. Key recovery and secrets

- `MFA_ENCRYPTION_KEY` is not in backups; store in a vault/sealed offline escrow with documented custodians. Loss means TOTP secrets cannot be decrypted (recovery codes still work; otherwise admin resets/re-enrollment required).
- Store `BACKUP_ENCRYPTION_KEY_FILE` separately from off-site archives; lost key makes encrypted backups unrecoverable.
- Restore `JWT_*`, SMTP credentials and DB credentials from the secrets manager into `/etc/medora-hms/backend.env` (mode 600). Rotate any credential potentially exposed in an incident.
- Document custodians, rotation, restore drills (at least quarterly) and authorization for production overwrite. There is no KMS/HSM integration built in.

## 7. Limitations

- Logical SQL dumps (not physical MySQL backups); backups do not include MySQL server config, TLS certs, SMTP/JWT/MFA secrets or application code.
- Encryption is authenticated AES-256-GCM with scrypt and a key file; secure custody of that key is external.
- `verify-backup-restore.sh` needs disposable DB creation privileges; run only on isolated test infrastructure.
- Legacy v1 CBC support is explicit compatibility only and should be migrated to v2 by taking a fresh encrypted backup.
