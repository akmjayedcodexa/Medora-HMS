#!/usr/bin/env bash
# Isolated backup/restore verification. Creates disposable *_test databases and
# temporary upload directories only; never touches medora_hms or production data.
# Requires MySQL admin credentials in DB_HOST, DB_PORT, DB_USER, DB_PASSWORD.
set -Eeuo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
MYSQL_BIN="${MYSQL_BIN:-mysql}"
SRC_DB="medora_hms_backup_src_test"
DST_DB="medora_hms_backup_dst_test"

[[ "$SRC_DB" == *_test && "$DST_DB" == *_test ]] || { echo "Refusing non-test database names." >&2; exit 1; }
: "${DB_HOST:?DB_HOST is required}"
: "${DB_PORT:?DB_PORT is required}"
: "${DB_USER:?DB_USER is required}"
DB_PASSWORD="${DB_PASSWORD:-}"
command -v "$MYSQL_BIN" >/dev/null 2>&1 || { echo "mysql client not found: $MYSQL_BIN" >&2; exit 1; }
command -v mysqldump >/dev/null 2>&1 || { echo "mysqldump not found in PATH." >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "openssl not found." >&2; exit 1; }

TMPBASE="$(mktemp -d "${TMPDIR:-/tmp}/medora-backup-verify.XXXXXX")"
ADMIN_CNF="$TMPBASE/admin.cnf"
UPLOAD_SRC="$TMPBASE/uploads-source"
UPLOAD_DST="$TMPBASE/uploads-restored"
UPLOAD_GUARD="$TMPBASE/uploads-guard"
KEY_FILE="$TMPBASE/backup.key"
BACKUP_DIR="$TMPBASE/backups"
ARCHIVE=""

cleanup() {
  if [[ -n "${ADMIN_CNF:-}" && -f "$ADMIN_CNF" ]]; then
    "$MYSQL_BIN" --defaults-extra-file="$ADMIN_CNF" -e "DROP DATABASE IF EXISTS \`$SRC_DB\`; DROP DATABASE IF EXISTS \`$DST_DB\`;" >/dev/null 2>&1 || true
  fi
  rm -rf "$TMPBASE"
}
trap cleanup EXIT

escape_ini() {
  local v="$1"; v="${v//\\/\\\\}"; v="${v//\"/\\\"}"; printf '%s' "$v"
}
{
  printf '[client]\nhost=%s\nport=%s\nuser=%s\n' "$(escape_ini "$DB_HOST")" "$DB_PORT" "$(escape_ini "$DB_USER")"
  [[ -n "$DB_PASSWORD" ]] && printf 'password="%s"\n' "$(escape_ini "$DB_PASSWORD")"
} > "$ADMIN_CNF"
chmod 600 "$ADMIN_CNF"

admin_mysql() { "$MYSQL_BIN" --defaults-extra-file="$ADMIN_CNF" "$@"; }

echo 'Preparing disposable source/destination test databases…'
admin_mysql -e "DROP DATABASE IF EXISTS \`$SRC_DB\`; DROP DATABASE IF EXISTS \`$DST_DB\`; CREATE DATABASE \`$SRC_DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
admin_mysql "$SRC_DB" < "${REPO_ROOT}/database/schema.sql"
admin_mysql "$SRC_DB" -e "INSERT INTO departments (id,name,code) VALUES (1,'Backup Test Dept','BKP'); INSERT INTO doctors (id,doctor_code,full_name,license_number,department_id,specialization,qualifications,phone,joined_date) VALUES (1,'DOC-BK1','Backup Test Doctor','LIC-BK1',1,'GP','MBBS','+86 25 5555 0000','2020-01-01'); INSERT INTO patients (id,patient_code,full_name,date_of_birth,gender,phone,address,blood_group) VALUES (1,'PT-BK1','Backup Test Patient','1990-01-01','female','+86 138 0000 0000','Backup Street','O+'); INSERT INTO users (id,full_name,email,password_hash,role,status) VALUES (1,'Backup Test Admin','backup.admin@example.test','\$2a\$04\$abcdefghijklmnopqrstuvxyzABCDEFGHIJKLMNOPQRSTUVWXYZ01234','admin','active');"

mkdir -p "$UPLOAD_SRC/doctors" "$UPLOAD_SRC/patients" "$UPLOAD_SRC/users"
printf 'doctor-photo-bytes' > "$UPLOAD_SRC/doctors/doctor-test.jpg"
printf 'patient-photo-bytes' > "$UPLOAD_SRC/patients/patient-test.jpg"
printf 'user-photo-bytes' > "$UPLOAD_SRC/users/user-test.jpg"
openssl rand -base64 48 > "$KEY_FILE"
chmod 600 "$KEY_FILE"

echo 'Running encrypted backup…'
DB_HOST="$DB_HOST" DB_PORT="$DB_PORT" DB_USER="$DB_USER" DB_PASSWORD="$DB_PASSWORD" \
DB_NAME="$SRC_DB" UPLOAD_ROOT="$UPLOAD_SRC" BACKUP_DIR="$BACKUP_DIR" \
BACKUP_ENCRYPTION_KEY_FILE="$KEY_FILE" BACKUP_RETENTION_DAYS=30 \
bash "${SCRIPT_DIR}/backup.sh" > "$TMPBASE/backup.log"
ARCHIVE="$(find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d | head -1)"
[[ -n "$ARCHIVE" && -f "$ARCHIVE/manifest.json" ]] || { echo 'Backup manifest missing.' >&2; exit 1; }
if grep -rq 'Backup Test Patient' "$ARCHIVE"; then
  echo 'Encrypted backup archive leaked plaintext SQL.' >&2; exit 1
fi

echo 'Restoring into isolated destination database and temporary upload directory…'
DB_HOST="$DB_HOST" DB_PORT="$DB_PORT" DB_USER="$DB_USER" DB_PASSWORD="$DB_PASSWORD" \
DB_NAME="$SRC_DB" BACKUP_ENCRYPTION_KEY_FILE="$KEY_FILE" \
bash "${SCRIPT_DIR}/restore.sh" --backup "$ARCHIVE" --database "$DST_DB" --confirm-database "$DST_DB" --uploads-dir "$UPLOAD_DST" > "$TMPBASE/restore.log"

COUNTS="$(admin_mysql -N -B "$DST_DB" -e "SELECT (SELECT COUNT(*) FROM users),(SELECT COUNT(*) FROM departments),(SELECT COUNT(*) FROM doctors),(SELECT COUNT(*) FROM patients);")"
[[ "$COUNTS" == $'1\t1\t1\t1' ]] || { echo "Restored row counts unexpected: $COUNTS" >&2; exit 1; }
cmp "$UPLOAD_SRC/doctors/doctor-test.jpg" "$UPLOAD_DST/doctors/doctor-test.jpg"
cmp "$UPLOAD_SRC/patients/patient-test.jpg" "$UPLOAD_DST/patients/patient-test.jpg"
cmp "$UPLOAD_SRC/users/user-test.jpg" "$UPLOAD_DST/users/user-test.jpg"

echo 'Verifying existing-database overwrite guard…'
mkdir -p "$UPLOAD_GUARD"
if DB_HOST="$DB_HOST" DB_PORT="$DB_PORT" DB_USER="$DB_USER" DB_PASSWORD="$DB_PASSWORD" \
  DB_NAME="$SRC_DB" BACKUP_ENCRYPTION_KEY_FILE="$KEY_FILE" \
  bash "${SCRIPT_DIR}/restore.sh" --backup "$ARCHIVE" --database "$DST_DB" --confirm-database "$DST_DB" --uploads-dir "$UPLOAD_GUARD" > "$TMPBASE/guard.log" 2>&1; then
  echo 'Restore overwrite guard failed to block an existing database.' >&2; exit 1
fi
grep -q 'never overwritten silently' "$TMPBASE/guard.log"

echo 'BACKUP_RESTORE_VERIFICATION_PASSED (rows=4, uploaded_files=3, encrypted=true, overwrite_guard=true)'
