#!/usr/bin/env bash
# Medora HMS — fail-closed, guarded restoration of a timestamped backup.
# Artifacts, manifest, checksums, authenticated decryption and archive entries
# are validated BEFORE any database or upload destination is modified.
set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
# shellcheck source=scripts/lib-backup-common.sh
source "${SCRIPT_DIR}/lib-backup-common.sh"
CRYPTO_SCRIPT="${SCRIPT_DIR}/backup-crypto.mjs"

fail() {
  echo "Restore failed: $*" >&2
  exit 1
}

BACKUP_ARG=""
TARGET_DB=""
CONFIRM_DB=""
UPLOAD_TARGET_RAW=""
CONFIRM_UPLOAD_DIR=""
OVERWRITE_AUTHORIZED=false
ALLOW_LEGACY_V1=false
ALLOW_UNENCRYPTED=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --backup) BACKUP_ARG="${2:-}"; shift 2 ;;
    --database) TARGET_DB="${2:-}"; shift 2 ;;
    --confirm-database) CONFIRM_DB="${2:-}"; shift 2 ;;
    --uploads-dir) UPLOAD_TARGET_RAW="${2:-}"; shift 2 ;;
    --confirm-uploads-dir) CONFIRM_UPLOAD_DIR="${2:-}"; shift 2 ;;
    --overwrite-authorized) OVERWRITE_AUTHORIZED=true; shift ;;
    --allow-legacy-v1) ALLOW_LEGACY_V1=true; shift ;;
    --allow-unencrypted) ALLOW_UNENCRYPTED=true; shift ;;
    -h|--help)
      grep '^# ' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) fail "unknown argument $1" ;;
  esac
done

[[ -n "$BACKUP_ARG" ]] || fail "--backup is required."
[[ -n "$TARGET_DB" ]] || fail "--database is required."
[[ -n "$CONFIRM_DB" ]] || fail "--confirm-database is required and must equal --database."
[[ -n "$UPLOAD_TARGET_RAW" ]] || fail "--uploads-dir is required (use an isolated temporary directory for verification)."
[[ "$TARGET_DB" =~ ^[A-Za-z0-9_]+$ ]] || fail "--database may contain only letters, numbers and underscores."
[[ "$CONFIRM_DB" == "$TARGET_DB" ]] || fail "--confirm-database must exactly match --database."

if [[ "${NODE_ENV:-}" == "production" || "$TARGET_DB" == "medora_hms" ]]; then
  if [[ "${RESTORE_PRODUCTION_AUTHORIZED:-}" != "I_UNDERSTAND_PRODUCTION_RESTORE" ]]; then
    fail "Restoring into production or the primary 'medora_hms' database requires RESTORE_PRODUCTION_AUTHORIZED=I_UNDERSTAND_PRODUCTION_RESTORE in addition to exact confirmations."
  fi
fi

# Resolve and validate upload destination path before any DB changes.
UPLOAD_TARGET="$(node - "$UPLOAD_TARGET_RAW" <<'NODE'
const path = require('path');
const raw = process.argv[2];
if (!raw || raw.includes('\0')) { console.error('Invalid uploads path.'); process.exit(1); }
const abs = path.resolve(raw);
const forbiddenExact = new Set(['/', '/bin', '/boot', '/dev', '/etc', '/home', '/lib', '/lib64', '/opt', '/proc', '/root', '/sbin', '/srv', '/sys', '/usr', '/var', '/var/backups', '/var/lib', '/var/lib/medora-hms', '/var/www', '/tmp', '/private/tmp', '/private/var']);
if (forbiddenExact.has(abs)) { console.error(`Unsafe upload destination: ${abs}`); process.exit(1); }
const forbiddenPrefixes = ['/bin/', '/boot/', '/dev/', '/etc/', '/lib/', '/lib64/', '/proc/', '/root/', '/sbin/', '/sys/', '/usr/'];
if (forbiddenPrefixes.some((prefix) => abs.startsWith(prefix))) {
  console.error(`Upload destination cannot be inside a system directory: ${abs}`);
  process.exit(1);
}
process.stdout.write(abs);
NODE
)" || fail "upload destination validation failed."

if [[ -n "$CONFIRM_UPLOAD_DIR" && "$CONFIRM_UPLOAD_DIR" != "$UPLOAD_TARGET" && "$CONFIRM_UPLOAD_DIR" != "$UPLOAD_TARGET_RAW" ]]; then
  fail "--confirm-uploads-dir must exactly match --uploads-dir."
fi
if [[ -e "$UPLOAD_TARGET" && ! -d "$UPLOAD_TARGET" ]]; then
  fail "upload destination exists and is not a directory: $UPLOAD_TARGET"
fi
UPLOAD_TARGET_NONEMPTY=false
if [[ -d "$UPLOAD_TARGET" ]] && [[ -n "$(ls -A "$UPLOAD_TARGET")" ]]; then
  UPLOAD_TARGET_NONEMPTY=true
  if [[ "$OVERWRITE_AUTHORIZED" != "true" ]]; then
    fail "Upload destination is not empty. Pass --overwrite-authorized only if you intend to replace it."
  fi
  [[ -n "$CONFIRM_UPLOAD_DIR" ]] || fail "Non-empty upload destination requires --confirm-uploads-dir matching the destination."
fi
if [[ "${NODE_ENV:-}" == "production" || "$TARGET_DB" == "medora_hms" ]] && [[ "$OVERWRITE_AUTHORIZED" == "true" ]] && [[ -n "$CONFIRM_UPLOAD_DIR" && "$CONFIRM_UPLOAD_DIR" != "$UPLOAD_TARGET" ]]; then
  fail "--confirm-uploads-dir must exactly match the resolved destination."
fi

[[ -n "${DB_HOST:-}" ]] || fail "environment variable DB_HOST is required."
[[ -n "${DB_PORT:-}" ]] || fail "environment variable DB_PORT is required."
[[ -n "${DB_USER:-}" ]] || fail "environment variable DB_USER is required."
[[ -n "${DB_NAME:-}" ]] || fail "environment variable DB_NAME is required."
DB_PASSWORD="${DB_PASSWORD:-}"
MYSQL_BIN="${MYSQL_BIN:-mysql}"
command -v "$MYSQL_BIN" >/dev/null 2>&1 || fail "$MYSQL_BIN was not found in PATH."
command -v node >/dev/null 2>&1 || fail "Node.js is required for manifest validation and decryption."
command -v tar >/dev/null 2>&1 || fail "tar was not found in PATH."

if [[ "$BACKUP_ARG" == /* ]]; then
  BACKUP_DIR="$BACKUP_ARG"
else
  BACKUP_DIR="${REPO_ROOT}/backups/${BACKUP_ARG}"
  [[ -d "$BACKUP_DIR" ]] || BACKUP_DIR="${PWD}/${BACKUP_ARG}"
fi
[[ -d "$BACKUP_DIR" ]] || fail "Backup directory not found: $BACKUP_DIR"
[[ -f "${BACKUP_DIR}/manifest.json" && ! -L "${BACKUP_DIR}/manifest.json" ]] || fail "Backup manifest.json is missing or is a symbolic link."

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/medora-restore.XXXXXX")" || fail "cannot create secure staging directory."
chmod 700 "$WORK_DIR"
UPLOAD_STAGE=""
CONFIG_FILE=""
cleanup() {
  if [[ -n "$CONFIG_FILE" && -f "$CONFIG_FILE" ]]; then rm -f "$CONFIG_FILE"; fi
  if [[ -n "$UPLOAD_STAGE" && -d "$UPLOAD_STAGE" ]]; then rm -rf "$UPLOAD_STAGE"; fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

# Validate manifest completely; write trusted fields as separate lines.
if ! node - "$BACKUP_DIR" > "${WORK_DIR}/manifest.fields" <<'NODE'
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
const manifestPath = path.join(dir, 'manifest.json');
if (!fs.existsSync(manifestPath) || fs.lstatSync(manifestPath).isSymbolicLink()) throw new Error('Manifest missing or symlink');
const raw = fs.readFileSync(manifestPath, 'utf8');
if (raw.length > 20000) throw new Error('Manifest too large');
const m = JSON.parse(raw);
if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('Invalid manifest object');
const version = m.formatVersion;
if (version !== 1 && version !== 2) throw new Error('Unsupported backup format version');
if (typeof m.encrypted !== 'boolean') throw new Error('Manifest encrypted flag invalid');
if (typeof m.database !== 'string' || !/^[A-Za-z0-9_]+$/.test(m.database)) throw new Error('Manifest database invalid');
const safeName = /^[A-Za-z0-9._-]+$/;
if (typeof m.databaseFile !== 'string' || !safeName.test(m.databaseFile) || m.databaseFile.includes('..')) throw new Error('Invalid database archive name');
if (typeof m.uploadsFile !== 'string' || !safeName.test(m.uploadsFile) || m.uploadsFile.includes('..')) throw new Error('Invalid uploads archive name');
if (typeof m.databaseSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(m.databaseSha256)) throw new Error('Invalid database checksum');
if (typeof m.uploadsSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(m.uploadsSha256)) throw new Error('Invalid uploads checksum');
if (version === 2) {
  if (m.encrypted) {
    const e = m.encryption;
    if (!e || e.algorithm !== 'aes-256-gcm' || e.format !== 'medora-hms-backup-v2' || e.kdf !== 'scrypt') throw new Error('Invalid authentication encryption metadata');
  } else if (m.encryption !== null && m.encryption !== undefined) {
    throw new Error('Unexpected encryption metadata on unencrypted backup');
  }
}
process.stdout.write([String(version), String(m.encrypted), m.database, m.databaseFile, m.uploadsFile, m.databaseSha256.toLowerCase(), m.uploadsSha256.toLowerCase()].join('\n') + '\n');
NODE
then
  fail "manifest validation failed."
fi
FORMAT_VERSION="$(sed -n '1p' "${WORK_DIR}/manifest.fields")"
MANIFEST_ENCRYPTED="$(sed -n '2p' "${WORK_DIR}/manifest.fields")"
MANIFEST_DATABASE="$(sed -n '3p' "${WORK_DIR}/manifest.fields")"
DB_FILE="$(sed -n '4p' "${WORK_DIR}/manifest.fields")"
UPLOADS_FILE="$(sed -n '5p' "${WORK_DIR}/manifest.fields")"
DB_SHA="$(sed -n '6p' "${WORK_DIR}/manifest.fields")"
UPLOADS_SHA="$(sed -n '7p' "${WORK_DIR}/manifest.fields")"
[[ -n "$FORMAT_VERSION" && -n "$DB_FILE" && -n "$UPLOADS_FILE" ]] || fail "manifest fields are incomplete."

DB_PATH="${BACKUP_DIR}/${DB_FILE}"
UPLOADS_PATH="${BACKUP_DIR}/${UPLOADS_FILE}"
[[ -f "$DB_PATH" && ! -L "$DB_PATH" ]] || fail "database backup artifact is missing or is a symbolic link."
[[ -f "$UPLOADS_PATH" && ! -L "$UPLOADS_PATH" ]] || fail "uploads backup artifact is missing or is a symbolic link."
[[ "$(sha256_file "$DB_PATH")" == "$DB_SHA" ]] || fail "database backup checksum mismatch."
[[ "$(sha256_file "$UPLOADS_PATH")" == "$UPLOADS_SHA" ]] || fail "uploads backup checksum mismatch."

SQL_PATH=""
TAR_PATH=""
if [[ "$MANIFEST_ENCRYPTED" == "true" ]]; then
  [[ -n "${BACKUP_ENCRYPTION_KEY_FILE:-}" ]] || fail "backup is encrypted; set BACKUP_ENCRYPTION_KEY_FILE."
  require_secure_key_permissions "$BACKUP_ENCRYPTION_KEY_FILE" || fail "encryption key file permissions are invalid."
  if [[ "$FORMAT_VERSION" == "2" ]]; then
    node "$CRYPTO_SCRIPT" validate-key "$BACKUP_ENCRYPTION_KEY_FILE" >/dev/null || fail "encryption key is invalid."
    node "$CRYPTO_SCRIPT" decrypt "$DB_PATH" "${WORK_DIR}/database.sql" "$BACKUP_ENCRYPTION_KEY_FILE" >/dev/null || fail "database backup decryption/authentication failed (wrong key or corrupted backup)."
    node "$CRYPTO_SCRIPT" decrypt "$UPLOADS_PATH" "${WORK_DIR}/uploads.tar.gz" "$BACKUP_ENCRYPTION_KEY_FILE" >/dev/null || fail "uploads backup decryption/authentication failed (wrong key or corrupted backup)."
  else
    [[ "$ALLOW_LEGACY_V1" == "true" ]] || fail "Legacy v1 encrypted backup detected. Re-run with --allow-legacy-v1 only for a verified legacy archive."
    command -v openssl >/dev/null 2>&1 || fail "openssl is required for legacy v1 backups."
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${BACKUP_ENCRYPTION_KEY_FILE}" -in "$DB_PATH" -out "${WORK_DIR}/database.sql" >/dev/null 2>&1 || fail "legacy database backup decryption failed."
    openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass "file:${BACKUP_ENCRYPTION_KEY_FILE}" -in "$UPLOADS_PATH" -out "${WORK_DIR}/uploads.tar.gz" >/dev/null 2>&1 || fail "legacy uploads backup decryption failed."
  fi
  SQL_PATH="${WORK_DIR}/database.sql"
  TAR_PATH="${WORK_DIR}/uploads.tar.gz"
else
  [[ "$ALLOW_UNENCRYPTED" == "true" ]] || fail "Unencrypted backup refused. Re-run with --allow-unencrypted only if you explicitly accept unencrypted storage."
  SQL_PATH="$DB_PATH"
  TAR_PATH="$UPLOADS_PATH"
fi
[[ -s "$SQL_PATH" ]] || fail "decrypted database backup is empty."
[[ -s "$TAR_PATH" ]] || fail "decrypted uploads archive is empty."
chmod 600 "$SQL_PATH" "$TAR_PATH"

# Validate every upload archive entry BEFORE touching any database/upload destination.
if ! validate_tar_archive "$TAR_PATH" "$WORK_DIR"; then
  fail "uploads archive failed safety validation."
fi

# Secure MySQL client configuration (credentials never in process arguments).
escape_ini_value() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '%s' "$value"
}
CONFIG_FILE="${WORK_DIR}/mysql-client.cnf"
{
  printf '[client]\n'
  printf 'host=%s\n' "$(escape_ini_value "$DB_HOST")"
  printf 'port=%s\n' "$DB_PORT"
  printf 'user=%s\n' "$(escape_ini_value "$DB_USER")"
  if [[ -n "$DB_PASSWORD" ]]; then
    printf 'password="%s"\n' "$(escape_ini_value "$DB_PASSWORD")"
  fi
  if [[ "${DB_SSL:-false}" == "true" ]]; then
    printf 'ssl-mode=VERIFY_IDENTITY\n'
    if [[ -n "${DB_SSL_CA_PATH:-}" ]]; then
      [[ -f "${DB_SSL_CA_PATH}" ]] || fail "DB_SSL_CA_PATH does not exist."
      printf 'ssl-ca=%s\n' "$(escape_ini_value "$DB_SSL_CA_PATH")"
    fi
  fi
} > "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"

# Fail-closed target database inspection: a failed or unexpected response is
# NEVER interpreted as an empty/nonexistent database.
set +e
EXISTS_RAW="$("$MYSQL_BIN" --defaults-extra-file="$CONFIG_FILE" --batch --skip-column-names -e "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='${TARGET_DB}'" 2>"${WORK_DIR}/db-exists.err")"
EXISTS_RC=$?
set -e
if [[ $EXISTS_RC -ne 0 ]]; then
  fail "unable to inspect target database (connectivity or privileges); no database changes were made."
fi
EXISTS_VALUE="$(printf '%s' "$EXISTS_RAW" | tr -d '\r\n')"
DB_EXISTS=false
TABLE_COUNT=0
if [[ -z "$EXISTS_VALUE" ]]; then
  DB_EXISTS=false
elif [[ "$EXISTS_VALUE" == "$TARGET_DB" ]]; then
  DB_EXISTS=true
  set +e
  COUNT_RAW="$("$MYSQL_BIN" --defaults-extra-file="$CONFIG_FILE" --batch --skip-column-names -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='${TARGET_DB}'" 2>"${WORK_DIR}/db-count.err")"
  COUNT_RC=$?
  set -e
  if [[ $COUNT_RC -ne 0 ]]; then
    fail "unable to verify target database table count; no database changes were made."
  fi
  COUNT_VALUE="$(printf '%s' "$COUNT_RAW" | tr -d '\r\n')"
  if [[ ! "$COUNT_VALUE" =~ ^[0-9]+$ ]]; then
    fail "unexpected table-count response while inspecting target database; no database changes were made."
  fi
  TABLE_COUNT=$((10#$COUNT_VALUE))
else
  fail "unexpected database existence response; no database changes were made."
fi

if [[ "$DB_EXISTS" == "true" && "$TABLE_COUNT" -gt 0 ]]; then
  if [[ "$OVERWRITE_AUTHORIZED" != "true" || "${RESTORE_OVERWRITE_CONFIRMATION:-}" != "I_UNDERSTAND_RESTORE_OVERWRITE_${TARGET_DB}" ]]; then
    fail "Target database '${TARGET_DB}' already contains ${TABLE_COUNT} tables. Existing databases are never overwritten silently. Provide --overwrite-authorized and RESTORE_OVERWRITE_CONFIRMATION=I_UNDERSTAND_RESTORE_OVERWRITE_${TARGET_DB}."
  fi
fi

# Preflight upload staging directory creation/writability BEFORE restoring DB.
UPLOAD_PARENT="$(dirname "$UPLOAD_TARGET")"
mkdir -p "$UPLOAD_PARENT" || fail "cannot create upload destination parent directory."
[[ -w "$UPLOAD_PARENT" ]] || fail "upload destination parent is not writable."
UPLOAD_STAGE="$(mktemp -d "${UPLOAD_PARENT}/.medora-uploads-stage.XXXXXX")" || fail "cannot create upload staging directory."
chmod 700 "$UPLOAD_STAGE"

if [[ "$DB_EXISTS" != "true" ]]; then
  echo "Creating dedicated database \`${TARGET_DB}\`…"
  if ! "$MYSQL_BIN" --defaults-extra-file="$CONFIG_FILE" -e "CREATE DATABASE \`${TARGET_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci" 2>"${WORK_DIR}/db-create.err"; then
    fail "unable to create target database; no restore was applied."
  fi
fi

echo "Restoring database records into \`${TARGET_DB}\`…"
if ! "$MYSQL_BIN" --defaults-extra-file="$CONFIG_FILE" --default-character-set=utf8mb4 "$TARGET_DB" < "$SQL_PATH" 2>"${WORK_DIR}/sql-restore.err"; then
  fail "database restore failed; target database \`${TARGET_DB}\` may be partially restored. Uploads were not replaced."
fi
rm -f "$CONFIG_FILE"
CONFIG_FILE=""

echo "Extracting uploads into isolated staging directory…"
if ! tar -xzf "$TAR_PATH" -C "$UPLOAD_STAGE" 2>"${WORK_DIR}/upload-extract.err"; then
  fail "upload extraction failed after the database was restored; PARTIAL RESTORE: database \`${TARGET_DB}\` restored, uploads not replaced."
fi
find "$UPLOAD_STAGE" -type d -exec chmod 700 {} +
find "$UPLOAD_STAGE" -type f -exec chmod 600 {} +

if [[ -d "$UPLOAD_TARGET" ]]; then
  if [[ "$UPLOAD_TARGET_NONEMPTY" == "true" ]]; then
    OLD_TARGET="${UPLOAD_TARGET}.pre-restore-$(date -u +%Y%m%dT%H%M%SZ)-$$"
    mv "$UPLOAD_TARGET" "$OLD_TARGET" || fail "could not move existing upload directory aside after database restore; PARTIAL RESTORE: uploads not replaced."
    if ! mv "$UPLOAD_STAGE" "$UPLOAD_TARGET"; then
      mv "$OLD_TARGET" "$UPLOAD_TARGET" 2>/dev/null || true
      fail "could not install restored uploads after database restore; PARTIAL RESTORE: previous uploads restored."
    fi
    UPLOAD_STAGE=""
    echo "Previous upload directory preserved at: $OLD_TARGET"
  else
    rmdir "$UPLOAD_TARGET" || fail "could not replace empty upload directory; PARTIAL RESTORE: uploads not installed."
    if ! mv "$UPLOAD_STAGE" "$UPLOAD_TARGET"; then
      fail "could not install restored uploads after database restore; PARTIAL RESTORE: uploads directory missing."
    fi
    UPLOAD_STAGE=""
  fi
else
  if ! mv "$UPLOAD_STAGE" "$UPLOAD_TARGET"; then
    fail "could not install restored uploads after database restore; PARTIAL RESTORE: uploads not installed."
  fi
  UPLOAD_STAGE=""
fi

echo "Restore complete for database \`${TARGET_DB}\` (source backup database \`${MANIFEST_DATABASE}\`) and uploads at ${UPLOAD_TARGET}."
