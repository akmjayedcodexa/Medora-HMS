#!/usr/bin/env node
// Build a clean, reproducible source release archive from the current working tree.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let outputDir = path.join(REPO_ROOT, 'release');
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--output-dir' && args[i + 1]) {
    outputDir = path.resolve(args[i + 1]);
    i += 1;
  } else if (args[i] === '-h' || args[i] === '--help') {
    console.log('Usage: node scripts/package-release.mjs [--output-dir <dir>]');
    process.exit(0);
  } else {
    console.error(`Unknown argument: ${args[i]}`);
    process.exit(2);
  }
}

const EXCLUDED_DIR_NAMES = new Set(['.git', 'node_modules', '__MACOSX', 'dist', 'build', 'coverage', '.vite', 'release', 'backups', 'uploads-test', '.idea', 'test-results']);
const EXCLUDED_RELATIVE_PREFIXES = [
  'backend/uploads/',
  'backend/uploads',
  'backend/.env',
  'frontend/.env',
  'logs/',
  'tmp/',
];
const EXCLUDED_BASENAMES = new Set(['.DS_Store', 'Thumbs.db', 'junit.xml', '.env.local']);
const EXCLUDED_SUFFIXES = ['.pem', '.key', '.log', '.sql.gz', '.dump', '.bak', '.tmp', '.swp', '.zip', '.tar.gz', '.tgz'];
const REQUIRED_FILES = [
  'package.json',
  'README.md',
  'backend/package.json',
  'backend/package-lock.json',
  'frontend/package.json',
  'frontend/package-lock.json',
  'database/schema.sql',
  'database/migrations/009_email_change_verification.sql',
  'deploy/nginx/medora-hms.conf.example',
  'deploy/systemd/medora-hms-api.service.example',
  'deploy/mysql/medora-runtime-user.sql.example',
  'deploy/env/backend.production.env.example',
  'scripts/backup.sh',
  'scripts/restore.sh',
  'scripts/backup-crypto.mjs',
  'docs/Final_Pre_Deployment_Audit.md',
  'docs/Production_Deployment_Guide.md',
];

function isExcluded(rel) {
  const normalized = rel.split(path.sep).join('/');
  const base = path.posix.basename(normalized);
  if (EXCLUDED_BASENAMES.has(base)) return true;
  if (normalized === 'backend/.env' || normalized === 'frontend/.env') return true;
  if (base.startsWith('.env') && base !== '.env.example' && !base.endsWith('.example')) return true;
  if (EXCLUDED_RELATIVE_PREFIXES.some((prefix) => normalized === prefix.replace(/\/$/, '') || normalized.startsWith(prefix))) return true;
  if (EXCLUDED_SUFFIXES.some((suffix) => base.endsWith(suffix))) return true;
  return false;
}

function walk(dir, prefix = '') {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (EXCLUDED_DIR_NAMES.has(entry.name)) continue;
      if (isExcluded(rel)) continue;
      files.push(...walk(path.join(dir, entry.name), rel));
    } else if (entry.isFile()) {
      if (isExcluded(rel)) continue;
      files.push(rel);
    }
  }
  return files;
}

const files = walk(REPO_ROOT).sort();
for (const required of REQUIRED_FILES) {
  if (!files.includes(required)) {
    console.error(`Release packaging failed: required file missing from package: ${required}`);
    process.exit(1);
  }
}
if (files.some((file) => file.startsWith('.env') || file.includes('/.env'))) {
  console.error('Release packaging failed: real environment file detected in file list.');
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const archivePath = path.join(outputDir, `medora-hms-source-${stamp}.tar.gz`);
if (fs.existsSync(archivePath)) {
  console.error(`Release archive already exists: ${archivePath}`);
  process.exit(1);
}

const fileListPath = path.join(outputDir, `.medora-release-files-${process.pid}.txt`);
fs.writeFileSync(fileListPath, `${files.join('\n')}\n`, { mode: 0o600 });
try {
  const tarResult = spawnSync('tar', ['-czf', archivePath, '-C', REPO_ROOT, '-T', fileListPath], { encoding: 'utf8' });
  if (tarResult.status !== 0) {
    console.error(`Release packaging failed: ${tarResult.stderr || 'tar error'}`);
    process.exit(1);
  }
} finally {
  fs.rmSync(fileListPath, { force: true });
}
fs.chmodSync(archivePath, 0o600);

const listing = spawnSync('tar', ['-tzf', archivePath], { encoding: 'utf8' });
if (listing.status !== 0) {
  console.error('Release packaging failed: unable to verify archive listing.');
  fs.rmSync(archivePath, { force: true });
  process.exit(1);
}
const entries = listing.stdout.split('\n').filter(Boolean);
const forbiddenPatterns = [
  /(^|\/)node_modules(\/|$)/,
  /(^|\/)\.git(\/|$)/,
  /(^|\/)\.DS_Store$/,
  /(^|\/)__MACOSX(\/|$)/,
  /(^|\/)backend\/uploads(\/|$)/,
  /(^|\/)uploads-test(\/|$)/,
  /(^|\/)backups(\/|$)/,
  /(^|\/)(dist|coverage|release)(\/|$)/,
  /(^|\/)\.env(\.local)?$/,
  /\.(pem|key|log|sql\.gz|dump|zip|tgz|bak|tmp)$/,
];
const badEntries = entries.filter((entry) => forbiddenPatterns.some((re) => re.test(entry)) || (path.posix.basename(entry).startsWith('.env') && !path.posix.basename(entry).endsWith('.example')));
if (badEntries.length > 0) {
  console.error(`Release packaging failed: forbidden entries found: ${badEntries.slice(0, 10).join(', ')}`);
  fs.rmSync(archivePath, { force: true });
  process.exit(1);
}
for (const required of REQUIRED_FILES) {
  if (!entries.includes(required)) {
    console.error(`Release packaging failed: required file missing from archive: ${required}`);
    fs.rmSync(archivePath, { force: true });
    process.exit(1);
  }
}
const digest = crypto.createHash('sha256').update(fs.readFileSync(archivePath)).digest('hex');
const checksumPath = `${archivePath}.sha256`;
fs.writeFileSync(checksumPath, `${digest}  ${path.basename(archivePath)}\n`, { mode: 0o600 });
console.log(`Clean release package created: ${archivePath}`);
console.log(`Files: ${entries.length}; SHA-256: ${digest}`);
console.log(`Checksum file: ${checksumPath}`);
