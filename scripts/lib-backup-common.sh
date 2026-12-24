#!/usr/bin/env bash
# Shared helpers for Medora HMS backup/restore scripts.

file_permissions_octal() {
  local file="$1"
  local platform
  platform="$(uname -s)"
  case "$platform" in
    Darwin)
      stat -f '%Lp' "$file"
      ;;
    Linux|GNU/Linux)
      stat -c '%a' "$file"
      ;;
    *)
      # Portable fallback for other supported POSIX platforms.
      if stat -c '%a' "$file" >/dev/null 2>&1; then
        stat -c '%a' "$file"
      elif stat -f '%Lp' "$file" >/dev/null 2>&1; then
        stat -f '%Lp' "$file"
      else
        echo "Unsupported platform for permission inspection: $platform" >&2
        return 1
      fi
      ;;
  esac
}

require_secure_key_permissions() {
  local key_file="$1"
  [[ -f "$key_file" ]] || { echo "Encryption key file does not exist: $key_file" >&2; return 1; }
  local perms
  perms="$(file_permissions_octal "$key_file")" || return 1
  # Normalize possible leading zeros / 4-digit values (e.g. 0600 / 100600).
  perms="${perms: -3}"
  case "$perms" in
    600|400)
      return 0
      ;;
    *)
      echo "Encryption key file must have permissions 600 or 400 (found ${perms})." >&2
      return 1
      ;;
  esac
}

sha256_file() {
  local file="$1"
  if command -v node >/dev/null 2>&1; then
    node -e 'const fs=require("fs"),crypto=require("crypto");const h=crypto.createHash("sha256");fs.createReadStream(process.argv[1]).on("data",d=>h.update(d)).on("end",()=>console.log(h.digest("hex"))).on("error",()=>process.exit(1));' "$file"
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  else
    echo "No SHA-256 tool or Node.js available." >&2
    return 1
  fi
}

validate_tar_archive() {
  local archive="$1"
  local work_dir="$2"
  local list_file="${work_dir}/tar-entries.txt"
  local verbose_file="${work_dir}/tar-verbose.txt"
  if ! tar -tzf "$archive" > "$list_file" 2> "${work_dir}/tar-list.err"; then
    echo "Archive validation failed: unable to list archive contents." >&2
    return 1
  fi
  if ! LC_ALL=C tar -tvzf "$archive" > "$verbose_file" 2> "${work_dir}/tar-verbose.err"; then
    echo "Archive validation failed: unable to inspect archive entry metadata." >&2
    return 1
  fi
  node - "$list_file" "$verbose_file" <<'NODE'
const fs = require('fs');
const entries = fs.readFileSync(process.argv[2], 'utf8').split('\n').filter((line, idx, arr) => idx < arr.length - 1 || line.length > 0);
const verbose = fs.readFileSync(process.argv[3], 'utf8').split('\n').filter((line, idx, arr) => idx < arr.length - 1 || line.length > 0);
if (entries.length === 0) { console.error('Archive is empty.'); process.exit(1); }
if (entries.length !== verbose.length) { console.error('Archive listing metadata does not match entries.'); process.exit(1); }
for (let i = 0; i < entries.length; i += 1) {
  const entry = entries[i];
  const typeChar = verbose[i][0];
  if (typeChar !== '-' && typeChar !== 'd') {
    console.error(`Unsafe archive entry type "${typeChar}" for ${entry}`);
    process.exit(1);
  }
  if (!entry || entry.startsWith('/') || entry.includes('\\') || /(^|\/)\.\.(\/|$)/.test(entry) || entry.includes('\u0000')) {
    console.error(`Unsafe archive entry path: ${entry}`);
    process.exit(1);
  }
}
NODE
}
