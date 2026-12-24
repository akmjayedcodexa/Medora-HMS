#!/usr/bin/env bash
# Medora HMS — timestamped, authenticated-encrypted MySQL + uploads backup.
#
# Required environment: DB_HOST, DB_PORT, DB_USER, DB_NAME.
# Optional: DB_PASSWORD, DB_SSL=true, DB_SSL_CA_PATH, UPLOAD_ROOT,
#           BACKUP_DIR, BACKUP_RETENTION_DAYS, BACKUP_ENCRYPTION_KEY_FILE,
#           MYSQL_BIN, MYSQLDUMP_BIN.
# Production (NODE_ENV=production) REQUIRES BACKUP_ENCRYPTION_KEY_FILE.
# Non-production unencrypted backups require explicit BACKUP_ALLOW_UNENCRYPTED=true.
set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
# shellcheck source=scripts/lib-backup-common.sh
source "${SCRIPT_DIR}/lib-backup-common.sh"

fail() {
  echo "Backup failed: $*" >&2
  exit 1
}

require_env() {
  [[ -n "${!1:-}" ]] || fail "environment variable $1 is required."
}
require_env DB_HOST
require_env DB_PORT
require_env DB_USER
require_env DB_NAME

DB_PASSWORD="${DB_PASSWORD:-}"
UPLOAD_ROOT="${UPLOAD_ROOT:-${REPO_ROOT}/backend/uploads}"
BACKUP_DIR="${BACKUP_DIR:-${REPO_ROOT}/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
MYSQL_BIN="${MYSQL_BIN:-mysql}"
MYSQLDUMP_BIN="${MYSQLDUMP_BIN:-mysqldump}"
CRYPTO_SCRIPT="${SCRIPT_DIR}/backup-crypto.mjs"

[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || fail "DB_NAME may contain only letters, numbers and underscores."
[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || fail "BACKUP_RETENTION_DAYS must be a non-negative integer."
[[ -d "$UPLOAD_ROOT" && -r "$UPLOAD_ROOT" ]] || fail "UPLOAD_ROOT is missing or unreadable: $UPLOAD_ROOT"
command -v "$MYSQLDUMP_BIN" >/dev/null 2>&1 || fail "$MYSQLDUMP_BIN was not found in PATH."
command -v "$MYSQL_BIN" >/dev/null 2>&1 || fail "$MYSQL_BIN was not found in PATH."
command -v node >/dev/null 2>&1 || fail "Node.js is required for backup encryption and integrity verification."
command -v tar >/dev/null 2>&1 || fail "tar was not found in PATH."
[[ -f "$CRYPTO_SCRIPT" ]] || fail "Backup cryptography helper is missing: $CRYPTO_SCRIPT"

ENCRYPTED=false
if [[ -n "${BACKUP_ENCRYPTION_KEY_FILE:-}" ]]; then
  require_secure_key_permissions "$BACKUP_ENCRYPTION_KEY_FILE" || fail "encryption key file permissions are invalid."
  node "$CRYPTO_SCRIPT" validate-key "$BACKUP_ENCRYPTION_KEY_FILE" >/dev/null || fail "encryption key is invalid or too weak."
  ENCRYPTED=true
else
  if [[ "${NODE_ENV:-}" == "production" ]]; then
    fail "BACKUP_ENCRYPTION_KEY_FILE is required for production backups."
  fi
  if [[ "${BACKUP_ALLOW_UNENCRYPTED:-}" != "true" ]]; then
    fail "Encrypted backups require BACKUP_ENCRYPTION_KEY_FILE. For non-production development only, set BACKUP_ALLOW_UNENCRYPTED=true explicitly."
  fi
fi

if [[ "${DB_SSL:-false}" == "true" && -n "${DB_SSL_CA_PATH:-}" && ! -f "${DB_SSL_CA_PATH}" ]]; then
  fail "DB_SSL_CA_PATH does not exist."
fi

mkdir -p "$BACKUP_DIR" || fail "cannot create BACKUP_DIR: $BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true

STAGING=""
CONFIG_FILE=""
cleanup() {
  if [[ -n "$CONFIG_FILE" && -f "$CONFIG_FILE" ]]; then rm -f "$CONFIG_FILE"; fi
  if [[ -n "$STAGING" && -d "$STAGING" ]]; then rm -rf "$STAGING"; fi
}
trap cleanup EXIT

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BASE_NAME="medora-hms-${STAMP}"
if [[ -e "${BACKUP_DIR}/${BASE_NAME}" ]]; then
  BASE_NAME="${BASE_NAME}-$$"
fi
FINAL_DIR="${BACKUP_DIR}/${BASE_NAME}"
[[ ! -e "$FINAL_DIR" ]] || fail "destination backup directory already exists: $FINAL_DIR"

# Staging directory is hidden (never matched by retention) and private.
STAGING="$(mktemp -d "${BACKUP_DIR}/.medora-hms-staging.XXXXXX")" || fail "cannot create secure staging directory."
chmod 700 "$STAGING"

escape_ini_value() {
  local value="$1"
  value="${value//\\/\\\\}"
  value="${value//\"/\\\"}"
  printf '%s' "$value"
}

CONFIG_FILE="${STAGING}/mysql-client.cnf"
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
      printf 'ssl-ca=%s\n' "$(escape_ini_value "$DB_SSL_CA_PATH")"
    fi
  fi
} > "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"

# Validate MySQL connectivity/database access before creating any plaintext dump.
if ! "$MYSQL_BIN" --defaults-extra-file="$CONFIG_FILE" --batch --skip-column-names -e 'SELECT 1' "$DB_NAME" >/dev/null 2>"${STAGING}/mysql-check.err"; then
  fail "MySQL connectivity/database check failed for \`${DB_NAME}\`."
fi

RAW_SQL="${STAGING}/database.sql"
RAW_UPLOADS="${STAGING}/uploads.tar.gz"
FINAL_SQL="$RAW_SQL"
FINAL_UPLOADS="$RAW_UPLOADS"

echo "Backing up MySQL database \`${DB_NAME}\` (credentials kept out of arguments)…"
if ! "$MYSQLDUMP_BIN" --defaults-extra-file="$CONFIG_FILE" \
  --single-transaction --quick --routines --triggers --events \
  --hex-blob --default-character-set=utf8mb4 --no-tablespaces \
  "$DB_NAME" > "$RAW_SQL" 2>"${STAGING}/mysqldump.err"; then
  fail "mysqldump failed."
fi
rm -f "$CONFIG_FILE"
CONFIG_FILE=""
[[ -s "$RAW_SQL" ]] || fail "database dump is unexpectedly empty."

echo "Archiving uploads from ${UPLOAD_ROOT}…"
if ! tar -czf "$RAW_UPLOADS" -C "$UPLOAD_ROOT" . 2>"${STAGING}/tar.err"; then
  fail "uploads archive creation failed."
fi
[[ -s "$RAW_UPLOADS" ]] || fail "uploads archive is unexpectedly empty."

if [[ "$ENCRYPTED" == "true" ]]; then
  echo "Encrypting backup artifacts with authenticated AES-256-GCM…"
  SQL_ENC="${RAW_SQL}.enc"
  UPLOADS_ENC="${RAW_UPLOADS}.enc"
  node "$CRYPTO_SCRIPT" encrypt "$RAW_SQL" "$SQL_ENC" "$BACKUP_ENCRYPTION_KEY_FILE" || fail "database archive encryption failed."
  rm -f "$RAW_SQL"
  node "$CRYPTO_SCRIPT" encrypt "$RAW_UPLOADS" "$UPLOADS_ENC" "$BACKUP_ENCRYPTION_KEY_FILE" || fail "uploads archive encryption failed."
  rm -f "$RAW_UPLOADS"
  # Authenticate/verify both ciphertexts before publishing the completed backup.
  node "$CRYPTO_SCRIPT" verify "$SQL_ENC" "$BACKUP_ENCRYPTION_KEY_FILE" || fail "database archive integrity verification failed."
  node "$CRYPTO_SCRIPT" verify "$UPLOADS_ENC" "$BACKUP_ENCRYPTION_KEY_FILE" || fail "uploads archive integrity verification failed."
  FINAL_SQL="$SQL_ENC"
  FINAL_UPLOADS="$UPLOADS_ENC"
fi

[[ -s "$FINAL_SQL" && -s "$FINAL_UPLOADS" ]] || fail "final backup artifacts are missing or empty."
chmod 600 "$FINAL_SQL" "$FINAL_UPLOADS"
SQL_SHA="$(sha256_file "$FINAL_SQL")" || fail "unable to checksum database archive."
UPLOADS_SHA="$(sha256_file "$FINAL_UPLOADS")" || fail "unable to checksum uploads archive."

CREATED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
ENCRYPTION_JSON="null"
if [[ "$ENCRYPTED" == "true" ]]; then
  ENCRYPTION_JSON='{"algorithm":"aes-256-gcm","format":"medora-hms-backup-v2","kdf":"scrypt"}'
fi
cat > "${STAGING}/manifest.json" <<EOF
{
  "formatVersion": 2,
  "application": "Medora HMS",
  "database": "${DB_NAME}",
  "timestamp": "${STAMP}",
  "createdAt": "${CREATED_AT}",
  "encrypted": ${ENCRYPTED},
  "encryption": ${ENCRYPTION_JSON},
  "databaseFile": "$(basename "$FINAL_SQL")",
  "uploadsFile": "$(basename "$FINAL_UPLOADS")",
  "databaseSha256": "${SQL_SHA}",
  "uploadsSha256": "${UPLOADS_SHA}"
}
EOF
chmod 600 "${STAGING}/manifest.json"
rm -f "${STAGING}/mysql-client.cnf"

# Verify manifest and artifacts before atomic publish.
node -e '
const fs=require("fs"),path=require("path");
const dir=process.argv[1]; const m=JSON.parse(fs.readFileSync(path.join(dir,"manifest.json"),"utf8"));
if (m.formatVersion!==2 || (m.encrypted !== true && m.encrypted !== false)) process.exit(1);
for (const [name,hash] of [[m.databaseFile,m.databaseSha256],[m.uploadsFile,m.uploadsSha256]]) {
  if (typeof name !== "string" || !/^[A-Za-z0-9._-]+$/.test(name) || name.includes("..")) process.exit(1);
  if (typeof hash !== "string" || !/^[a-f0-9]{64}$/.test(hash)) process.exit(1);
  const st=fs.statSync(path.join(dir,name));
  if (!st.isFile() || st.size===0) process.exit(1);
}
' "$STAGING" || fail "manifest validation failed."
[[ "$(sha256_file "$FINAL_SQL")" == "$SQL_SHA" ]] || fail "database artifact integrity verification failed."
[[ "$(sha256_file "$FINAL_UPLOADS")" == "$UPLOADS_SHA" ]] || fail "uploads artifact integrity verification failed."

# Atomic publish only after every previous step succeeded.
mv "$STAGING" "$FINAL_DIR" || fail "unable to publish completed backup directory."
STAGING=""
echo "Backup complete: ${FINAL_DIR}"
echo "Database archive: $(basename "$FINAL_SQL") (SHA-256 ${SQL_SHA})"
echo "Uploads archive:  $(basename "$FINAL_UPLOADS") (SHA-256 ${UPLOADS_SHA})"
if [[ "$ENCRYPTED" != "true" ]]; then
  echo "WARNING: backup is unencrypted (explicit non-production development option)." >&2
fi

# Retention: only remove old completed medora-hms-* directories containing a manifest.
if [[ "$RETENTION_DAYS" -gt 0 ]]; then
  while IFS= read -r old_dir; do
    [[ -n "$old_dir" && "$old_dir" != "$FINAL_DIR" ]] || continue
    [[ -f "${old_dir}/manifest.json" ]] || continue
    rm -rf "$old_dir" || echo "Warning: could not prune old backup directory: $old_dir" >&2
  done < <(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name 'medora-hms-*' -mtime +"$RETENTION_DAYS" -print 2>/dev/null)
fi
