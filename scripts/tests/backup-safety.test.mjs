import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { encryptFile, decryptFile, verifyFile, readKeyMaterial } from '../backup-crypto.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPTS = path.join(ROOT, 'scripts');

function tempDir(prefix = 'medora-ops-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function writeExecutable(file, content) {
  fs.writeFileSync(file, content, { mode: 0o755 });
}
function createKey(dir, material, fileName = 'backup.key') {
  const key = path.join(dir, fileName);
  fs.writeFileSync(key, material ?? `${crypto.randomBytes(48).toString('base64')}\n`, { mode: 0o600 });
  return key;
}
function createTarGzFromDir(sourceDir, archive) {
  execFileSync('tar', ['-czf', archive, '-C', sourceDir, '.']);
}
function createTarWithEntries(archive, entries) {
  // Minimal ustar builder for adversarial entries (path traversal, links, devices).
  const blocks = [];
  for (const entry of entries) {
    const header = Buffer.alloc(512, 0);
    header.write(entry.name, 0, 100, 'utf8');
    header.write('0000644\0', 100, 8, 'utf8');
    header.write('0000000\0', 108, 8, 'utf8');
    header.write('0000000\0', 116, 8, 'utf8');
    header.write('00000000000\0', 124, 12, 'utf8');
    header.write('00000000000\0', 136, 12, 'utf8');
    header.fill(0x20, 148, 156);
    header.write(entry.type ?? '0', 156, 1, 'utf8');
    if (entry.linkname) header.write(entry.linkname, 157, 100, 'utf8');
    header.write('ustar\0', 257, 6, 'utf8');
    header.write('00', 263, 2, 'utf8');
    let sum = 0;
    for (const byte of header) sum += byte;
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'utf8');
    blocks.push(header);
    if (entry.content) {
      const data = Buffer.from(entry.content);
      blocks.push(data);
      const pad = (512 - (data.length % 512)) % 512;
      if (pad) blocks.push(Buffer.alloc(pad, 0));
    }
  }
  blocks.push(Buffer.alloc(1024, 0));
  fs.writeFileSync(archive, Buffer.concat(blocks));
}
async function makeBackupFixture(base, options = {}) {
  const uploadDir = path.join(base, 'uploads-src');
  fs.mkdirSync(path.join(uploadDir, 'doctors'), { recursive: true });
  fs.writeFileSync(path.join(uploadDir, 'doctors', 'photo.jpg'), 'synthetic-photo');
  const backupDir = path.join(base, 'backup');
  fs.mkdirSync(backupDir, { recursive: true });
  const rawSql = path.join(backupDir, 'database.sql');
  fs.writeFileSync(rawSql, options.sql ?? '-- synthetic SQL restore marker\nSELECT 1;\n');
  const rawTar = path.join(backupDir, 'uploads.tar.gz');
  if (options.customTarEntries) createTarWithEntries(rawTar, options.customTarEntries);
  else createTarGzFromDir(uploadDir, rawTar);
  const key = options.key ?? createKey(base);
  const encrypted = options.encrypted !== false;
  let dbFile = 'database.sql';
  let uploadsFile = 'uploads.tar.gz';
  let encryption = null;
  if (encrypted) {
    await encryptFile(rawSql, path.join(backupDir, 'database.sql.enc'), key);
    await encryptFile(rawTar, path.join(backupDir, 'uploads.tar.gz.enc'), key);
    fs.rmSync(rawSql);
    fs.rmSync(rawTar);
    dbFile = 'database.sql.enc';
    uploadsFile = 'uploads.tar.gz.enc';
    encryption = { algorithm: 'aes-256-gcm', format: 'medora-hms-backup-v2', kdf: 'scrypt' };
  }
  const dbPath = path.join(backupDir, dbFile);
  const uploadsPath = path.join(backupDir, uploadsFile);
  const manifest = {
    formatVersion: 2,
    application: 'Medora HMS',
    database: 'medora_hms_source_test',
    timestamp: '20261223T000000Z',
    createdAt: '2026-12-23T00:00:00Z',
    encrypted,
    encryption,
    databaseFile: dbFile,
    uploadsFile,
    databaseSha256: sha256(dbPath),
    uploadsSha256: sha256(uploadsPath),
    ...(options.manifestPatch ?? {}),
  };
  fs.writeFileSync(path.join(backupDir, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
  return { backupDir, key, dbPath, uploadsPath, manifest, sql: options.sql ?? '-- synthetic SQL restore marker\nSELECT 1;\n' };
}
function fakeMysqlBin(dir, mode, logFile) {
  const binDir = path.join(dir, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  writeExecutable(path.join(binDir, 'mysql'), `#!/usr/bin/env bash
set -euo pipefail
echo "ARGS:$*" >> ${JSON.stringify(logFile)}
if [[ "$*" == *"SELECT SCHEMA_NAME"* ]]; then
  case ${JSON.stringify(mode)} in
    exists_fail) echo "simulated inspection failure" >&2; exit 1 ;;
    unexpected) echo "UnexpectedOtherDb"; exit 0 ;;
    existing|count_fail|count_invalid) echo "\${FAKE_TARGET_DB}"; exit 0 ;;
    success|*) exit 0 ;;
  esac
fi
if [[ "$*" == *"SELECT COUNT(*)"* ]]; then
  case ${JSON.stringify(mode)} in
    count_fail) echo "simulated count permission failure" >&2; exit 1 ;;
    count_invalid) echo "not-a-number"; exit 0 ;;
    existing) echo "2"; exit 0 ;;
    *) echo "0"; exit 0 ;;
  esac
fi
if [[ "$*" == *"CREATE DATABASE"* ]]; then
  echo "CREATE" >> ${JSON.stringify(logFile)}
  exit 0
fi
if [[ "$*" == *"INFORMATION_SCHEMA"* ]]; then exit 0; fi
if [[ ! -t 0 ]]; then
  cat > ${JSON.stringify(logFile)}.sql
  echo "RESTORE_SQL" >> ${JSON.stringify(logFile)}
fi
exit 0
`);
  return binDir;
}
function runRestore({ backupDir, key, targetDb, uploadDir, extraArgs = [], env = {}, fakeMode = 'success', uploadsDirArg }) {
  const base = tempDir('medora-restore-test-');
  const logFile = path.join(base, 'mysql.log');
  const binDir = fakeMysqlBin(base, fakeMode, logFile);
  const args = [path.join(SCRIPTS, 'restore.sh'), '--backup', backupDir, '--database', targetDb, '--confirm-database', targetDb, '--uploads-dir', uploadsDirArg ?? uploadDir, ...extraArgs];
  const result = spawnSync('bash', args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH}`,
      DB_HOST: '127.0.0.1',
      DB_PORT: '3306',
      DB_USER: 'test',
      DB_PASSWORD: '',
      DB_NAME: 'medora_hms_source_test',
      FAKE_TARGET_DB: targetDb,
      ...(key ? { BACKUP_ENCRYPTION_KEY_FILE: key } : {}),
      ...env,
    },
  });
  const log = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
  return { ...result, log, logFile, base };
}

test('crypto validates keys and fails closed on tampering/wrong key', async () => {
  const dir = tempDir();
  try {
    assert.throws(() => readKeyMaterial(createKey(dir, 'a'.repeat(64))), /too weak|repetitive/);
    assert.throws(() => readKeyMaterial(createKey(dir, 'short')), /at least 32/);
    const key = createKey(dir);
    const wrong = createKey(dir, `${crypto.randomBytes(48).toString('base64')}\n`, 'wrong.key');
    const input = path.join(dir, 'input.bin');
    const encrypted = path.join(dir, 'input.bin.enc');
    const output = path.join(dir, 'output.bin');
    fs.writeFileSync(input, crypto.randomBytes(4096));
    await encryptFile(input, encrypted, key);
    await verifyFile(encrypted, key);
    await decryptFile(encrypted, output, key);
    assert.deepEqual(fs.readFileSync(output), fs.readFileSync(input));
    await assert.rejects(() => decryptFile(encrypted, path.join(dir, 'wrong.bin'), wrong), /authentication failed/);
    const bytes = fs.readFileSync(encrypted);
    bytes[bytes.length - 20] ^= 0xff;
    fs.writeFileSync(encrypted, bytes);
    await assert.rejects(() => verifyFile(encrypted, key), /authentication failed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('platform permission helper uses macOS stat on Darwin and Linux stat -c branch', () => {
  const dir = tempDir();
  try {
    const file = path.join(dir, 'key');
    fs.writeFileSync(file, 'x', { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    const lib = path.join(SCRIPTS, 'lib-backup-common.sh');
    const darwin = spawnSync('bash', ['-c', `source ${JSON.stringify(lib)}; file_permissions_octal ${JSON.stringify(file)}; require_secure_key_permissions ${JSON.stringify(file)} && echo OK`], { encoding: 'utf8' });
    assert.equal(darwin.status, 0, darwin.stderr);
    assert.match(darwin.stdout, /600/);
    const fakeBin = path.join(dir, 'bin');
    fs.mkdirSync(fakeBin);
    writeExecutable(path.join(fakeBin, 'uname'), '#!/usr/bin/env bash\necho Linux\n');
    const realStat = execFileSync('which', ['stat'], { encoding: 'utf8' }).trim();
    writeExecutable(path.join(fakeBin, 'stat'), `#!/usr/bin/env bash\n# Translate GNU-style invocation to the host stat for branch simulation.\nif [[ "$1" == "-c" ]]; then\n  if /usr/bin/stat -c '%a' "$3" >/dev/null 2>&1; then exec /usr/bin/stat "$@"; fi\n  exec ${JSON.stringify(realStat)} -f '%Lp' "$3"\nfi\nexec ${JSON.stringify(realStat)} "$@"\n`);
    const linux = spawnSync('bash', ['-c', `PATH=${JSON.stringify(fakeBin)}:$PATH; source ${JSON.stringify(lib)}; file_permissions_octal ${JSON.stringify(file)}; require_secure_key_permissions ${JSON.stringify(file)} && echo OK`], { encoding: 'utf8' });
    assert.equal(linux.status, 0, linux.stderr);
    assert.match(linux.stdout, /600/);
    fs.chmodSync(file, 0o644);
    const insecure = spawnSync('bash', ['-c', `source ${JSON.stringify(lib)}; require_secure_key_permissions ${JSON.stringify(file)}`], { encoding: 'utf8' });
    assert.notEqual(insecure.status, 0);
    assert.match(insecure.stderr, /600 or 400/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('failed backup leaves no plaintext, staging directory or published archive', () => {
  const dir = tempDir();
  try {
    const fakeBin = path.join(dir, 'bin');
    fs.mkdirSync(fakeBin);
    writeExecutable(path.join(fakeBin, 'mysql'), '#!/usr/bin/env bash\nexit 0\n');
    writeExecutable(path.join(fakeBin, 'mysqldump'), '#!/usr/bin/env bash\necho "-- partial plaintext secret dump" >&2\nexit 1\n');
    const key = createKey(dir);
    const uploadRoot = path.join(dir, 'uploads');
    fs.mkdirSync(uploadRoot);
    fs.writeFileSync(path.join(uploadRoot, 'test.txt'), 'synthetic');
    const backupDir = path.join(dir, 'backups');
    const result = spawnSync('bash', [path.join(SCRIPTS, 'backup.sh')], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}`, DB_HOST: '127.0.0.1', DB_PORT: '3306', DB_USER: 'test', DB_PASSWORD: '', DB_NAME: 'medora_test', UPLOAD_ROOT: uploadRoot, BACKUP_DIR: backupDir, BACKUP_ENCRYPTION_KEY_FILE: key },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /mysqldump failed/);
    assert.equal(fs.existsSync(backupDir) ? fs.readdirSync(backupDir).length : 0, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('backup refuses insecure key permissions and production unencrypted backups', () => {
  const dir = tempDir();
  try {
    const uploadRoot = path.join(dir, 'uploads');
    fs.mkdirSync(uploadRoot);
    const baseEnv = { ...process.env, DB_HOST: '127.0.0.1', DB_PORT: '3306', DB_USER: 'test', DB_PASSWORD: '', DB_NAME: 'medora_test', UPLOAD_ROOT: uploadRoot, BACKUP_DIR: path.join(dir, 'backups') };
    const insecureKey = path.join(dir, 'key');
    fs.writeFileSync(insecureKey, crypto.randomBytes(48).toString('base64'));
    fs.chmodSync(insecureKey, 0o644);
    const insecureResult = spawnSync('bash', [path.join(SCRIPTS, 'backup.sh')], { encoding: 'utf8', env: { ...baseEnv, BACKUP_ENCRYPTION_KEY_FILE: insecureKey } });
    assert.notEqual(insecureResult.status, 0);
    assert.match(insecureResult.stderr, /600 or 400/);
    const prodResult = spawnSync('bash', [path.join(SCRIPTS, 'backup.sh')], { encoding: 'utf8', env: { ...baseEnv, NODE_ENV: 'production' } });
    assert.notEqual(prodResult.status, 0);
    assert.match(prodResult.stderr, /BACKUP_ENCRYPTION_KEY_FILE is required/);
    const devResult = spawnSync('bash', [path.join(SCRIPTS, 'backup.sh')], { encoding: 'utf8', env: baseEnv });
    assert.notEqual(devResult.status, 0);
    assert.match(devResult.stderr, /BACKUP_ALLOW_UNENCRYPTED=true/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('legacy v1 CBC backups require explicit compatibility flag and restore when authorized', async () => {
  const base = tempDir();
  try {
    const fixture = await makeBackupFixture(base, { encrypted: false });
    const sqlEnc = path.join(fixture.backupDir, 'database.sql.enc');
    const upsEnc = path.join(fixture.backupDir, 'uploads.tar.gz.enc');
    const rawSql = path.join(fixture.backupDir, 'database.sql');
    const rawUps = path.join(fixture.backupDir, 'uploads.tar.gz');
    execFileSync('openssl', ['enc', '-aes-256-cbc', '-salt', '-pbkdf2', '-iter', '200000', '-pass', `file:${fixture.key}`, '-in', rawSql, '-out', sqlEnc]);
    execFileSync('openssl', ['enc', '-aes-256-cbc', '-salt', '-pbkdf2', '-iter', '200000', '-pass', `file:${fixture.key}`, '-in', rawUps, '-out', upsEnc]);
    fs.rmSync(rawSql); fs.rmSync(rawUps);
    const manifestPath = path.join(fixture.backupDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      formatVersion: 1,
      application: 'Medora HMS',
      database: 'medora_hms_source_test',
      timestamp: '20261223T000000Z',
      encrypted: true,
      databaseFile: 'database.sql.enc',
      uploadsFile: 'uploads.tar.gz.enc',
      databaseSha256: sha256(sqlEnc),
      uploadsSha256: sha256(upsEnc),
    }));
    const legacyNoFlag = runRestore({ ...fixture, targetDb: 'medora_hms_restore_legacy_test', uploadDir: path.join(base, 'legacy-up-1') });
    assert.notEqual(legacyNoFlag.status, 0);
    assert.match(legacyNoFlag.stderr, /Legacy v1 encrypted backup detected/);
    assert.equal(legacyNoFlag.log, '');
    const legacyWithFlag = runRestore({ ...fixture, targetDb: 'medora_hms_restore_legacy_test', uploadDir: path.join(base, 'legacy-up-2'), extraArgs: ['--allow-legacy-v1'] });
    assert.equal(legacyWithFlag.status, 0, legacyWithFlag.stderr);
    assert.match(legacyWithFlag.stdout, /Restore complete/);
    assert.equal(fs.readFileSync(path.join(base, 'legacy-up-2', 'doctors', 'photo.jpg'), 'utf8'), 'synthetic-photo');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('restore fails closed on failed database existence or table-count checks without mutating', async () => {
  const base = tempDir();
  try {
    const fixture = await makeBackupFixture(base);
    const existsFail = runRestore({ ...fixture, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'uploads-exists-fail'), fakeMode: 'exists_fail' });
    assert.notEqual(existsFail.status, 0);
    assert.match(existsFail.stderr, /unable to inspect target database/);
    assert.doesNotMatch(existsFail.log, /CREATE|RESTORE_SQL/);
    const countFail = runRestore({ ...fixture, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'uploads-count-fail'), fakeMode: 'count_fail' });
    assert.notEqual(countFail.status, 0);
    assert.match(countFail.stderr, /unable to verify target database table count/);
    assert.doesNotMatch(countFail.log, /CREATE|RESTORE_SQL/);
    const countInvalid = runRestore({ ...fixture, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'uploads-count-invalid'), fakeMode: 'count_invalid' });
    assert.notEqual(countInvalid.status, 0);
    assert.match(countInvalid.stderr, /unexpected table-count response/);
    assert.doesNotMatch(countInvalid.log, /CREATE|RESTORE_SQL/);
    const unexpected = runRestore({ ...fixture, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'uploads-unexpected'), fakeMode: 'unexpected' });
    assert.notEqual(unexpected.status, 0);
    assert.match(unexpected.stderr, /unexpected database existence response/);
    assert.doesNotMatch(unexpected.log, /CREATE|RESTORE_SQL/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('restore rejects invalid manifests, corrupted/wrong-key artifacts and unsafe archives before DB access', async () => {
  const base = tempDir();
  try {
    const badManifestBase = path.join(base, 'bad-manifest');
    fs.mkdirSync(badManifestBase);
    const badManifest = await makeBackupFixture(badManifestBase, { manifestPatch: { formatVersion: 99 } });
    const badManifestResult = runRestore({ ...badManifest, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'up-1') });
    assert.notEqual(badManifestResult.status, 0);
    assert.match(badManifestResult.stderr, /manifest validation failed/);
    assert.equal(badManifestResult.log, '');

    const wrongKeyBase = path.join(base, 'wrong-key');
    fs.mkdirSync(wrongKeyBase);
    const wrongKeyFixture = await makeBackupFixture(wrongKeyBase);
    const wrongKey = createKey(wrongKeyBase, undefined, 'wrong.key');
    const wrongKeyResult = runRestore({ ...wrongKeyFixture, key: wrongKey, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'up-2') });
    assert.notEqual(wrongKeyResult.status, 0);
    assert.match(wrongKeyResult.stderr, /decryption\/authentication failed|wrong key/);
    assert.equal(wrongKeyResult.log, '');

    const tamperedBase = path.join(base, 'tampered');
    fs.mkdirSync(tamperedBase);
    const tampered = await makeBackupFixture(tamperedBase);
    const bytes = fs.readFileSync(tampered.dbPath);
    bytes[bytes.length - 1] ^= 0xff;
    fs.writeFileSync(tampered.dbPath, bytes);
    const manifestPath = path.join(tampered.backupDir, 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.databaseSha256 = sha256(tampered.dbPath);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    const tamperedResult = runRestore({ ...tampered, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, 'up-3') });
    assert.notEqual(tamperedResult.status, 0);
    assert.match(tamperedResult.stderr, /authentication failed|corrupt/i);
    assert.equal(tamperedResult.log, '');

    for (const [label, entries] of [
      ['symlink', [{ name: 'evil-link', type: '2', linkname: '/etc/passwd' }]],
      ['hardlink', [{ name: 'evil-hard', type: '1', linkname: 'target' }]],
      ['traversal', [{ name: '../evil.txt', content: 'x' }]],
      ['absolute', [{ name: '/etc/evil.txt', content: 'x' }]],
      ['device', [{ name: 'evil-dev', type: '3' }]],
    ]) {
      const unsafeBase = path.join(base, `unsafe-${label}`);
      fs.mkdirSync(unsafeBase);
      const unsafeFixture = await makeBackupFixture(unsafeBase, { customTarEntries: entries });
      const unsafeResult = runRestore({ ...unsafeFixture, targetDb: 'medora_hms_restore_safety_test', uploadDir: path.join(base, `up-unsafe-${label}`) });
      assert.notEqual(unsafeResult.status, 0, `${label} should be rejected`);
      assert.match(unsafeResult.stderr, /archive.*(failed|safety|unsafe)|Unsafe|Unsupported/i);
      assert.equal(unsafeResult.log, '', `${label} archive must be rejected before DB access`);
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('restore refuses populated databases without explicit authorization and succeeds in an isolated fresh target', async () => {
  const base = tempDir();
  try {
    const fixture = await makeBackupFixture(base);
    const uploadNew = path.join(base, 'fresh-target', 'uploads');
    const success = runRestore({ ...fixture, targetDb: 'medora_hms_restore_fresh_test', uploadDir: uploadNew, fakeMode: 'success' });
    assert.equal(success.status, 0, success.stderr);
    assert.match(success.stdout, /Restore complete/);
    assert.match(success.log, /CREATE/);
    assert.match(success.log, /RESTORE_SQL/);
    assert.equal(fs.readFileSync(path.join(uploadNew, 'doctors', 'photo.jpg'), 'utf8'), 'synthetic-photo');

    const uploadExisting = path.join(base, 'existing-target', 'uploads');
    const guarded = runRestore({ ...fixture, targetDb: 'medora_hms_restore_populated_test', uploadDir: uploadExisting, fakeMode: 'existing' });
    assert.notEqual(guarded.status, 0);
    assert.match(guarded.stderr, /never overwritten silently/);
    assert.doesNotMatch(guarded.log, /RESTORE_SQL/);
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('failed upload extraction after database restore reports partial restore honestly', async () => {
  const base = tempDir();
  try {
    const fixture = await makeBackupFixture(base);
    const fakeBin = path.join(base, 'fake-tar-bin');
    fs.mkdirSync(fakeBin);
    const realTar = execFileSync('which', ['tar'], { encoding: 'utf8' }).trim();
    writeExecutable(path.join(fakeBin, 'tar'), `#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == "-xzf" ]]; then
    echo "simulated extraction failure" >&2
    exit 1
  fi
done
exec ${JSON.stringify(realTar)} "$@"
`);
    const restoreBase = tempDir('medora-restore-partial-');
    const logFile = path.join(restoreBase, 'mysql.log');
    const binDir = fakeMysqlBin(restoreBase, 'success', logFile);
    const targetUpload = path.join(base, 'partial-target', 'uploads');
    const result = spawnSync('bash', [path.join(SCRIPTS, 'restore.sh'), '--backup', fixture.backupDir, '--database', 'medora_hms_restore_partial_test', '--confirm-database', 'medora_hms_restore_partial_test', '--uploads-dir', targetUpload], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${fakeBin}:${binDir}:${process.env.PATH}`, DB_HOST: '127.0.0.1', DB_PORT: '3306', DB_USER: 'test', DB_PASSWORD: '', DB_NAME: 'medora_hms_source_test', BACKUP_ENCRYPTION_KEY_FILE: fixture.key },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /PARTIAL RESTORE/);
    assert.match(fs.readFileSync(logFile, 'utf8'), /RESTORE_SQL/);
    assert.equal(fs.existsSync(targetUpload), false);
    fs.rmSync(restoreBase, { recursive: true, force: true });
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
