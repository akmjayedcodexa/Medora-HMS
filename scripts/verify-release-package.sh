#!/usr/bin/env bash
# Verify a clean release archive extracts without forbidden files and installs/builds
# independently from committed lockfiles. Does not need any .env or database.
set -Eeuo pipefail
ARCHIVE="${1:-}"
[[ -n "$ARCHIVE" && -f "$ARCHIVE" ]] || { echo "Usage: scripts/verify-release-package.sh <release.tar.gz>" >&2; exit 2; }
WORK="$(mktemp -d "${TMPDIR:-/tmp}/medora-release-verify.XXXXXX")"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT
tar -xzf "$ARCHIVE" -C "$WORK"
if find "$WORK" \( -name '.env' -o -name '.env.local' -o -name '.DS_Store' -o -name '__MACOSX' -o -name 'node_modules' -o -name '.git' -o -name '*.pem' -o -name '*.key' -o -name '*.log' \) -print -quit | grep -q .; then
  echo "Release package verification failed: forbidden file found." >&2
  exit 1
fi
if [[ -e "$WORK/backend/uploads" || -e "$WORK/backend/uploads-test" || -e "$WORK/backups" ]]; then
  echo "Release package verification failed: runtime upload/backup directory found." >&2
  exit 1
fi
echo 'Installing backend dependencies from lockfile in clean package…'
npm --prefix "$WORK/backend" ci --no-audit --no-fund >/dev/null
echo 'Installing frontend dependencies from lockfile in clean package…'
npm --prefix "$WORK/frontend" ci --no-audit --no-fund >/dev/null
npm --prefix "$WORK/backend" run typecheck
npm --prefix "$WORK/backend" run build
npm --prefix "$WORK/frontend" run typecheck
npm --prefix "$WORK/frontend" run build
npm --prefix "$WORK/frontend" run check:production-assets
echo 'CLEAN_RELEASE_PACKAGE_VERIFIED'
