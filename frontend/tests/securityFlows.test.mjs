import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let vite;
before(async () => {
  vite = await createServer({
    root,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
    optimizeDeps: { noDiscovery: true },
  });
});
after(async () => {
  await vite?.close();
});

test('auth tokens are read from URL fragments first with query fallback', async () => {
  const { extractAuthToken } = await vite.ssrLoadModule('/src/utils/authFlow.ts');
  const token = 'a'.repeat(64);
  assert.equal(extractAuthToken(`#token=${token}`, ''), token);
  assert.equal(extractAuthToken('', `token=${token}`), token);
  assert.equal(extractAuthToken('#token=fragment-token', `token=query-token`), 'fragment-token');
  assert.equal(extractAuthToken('#other=1', ''), '');
  assert.equal(extractAuthToken('', 'reset=1'), '');
});

test('login return-to redirects reject external and protocol-relative targets', async () => {
  const { safeInternalRedirect } = await vite.ssrLoadModule('/src/utils/authFlow.ts');
  assert.equal(safeInternalRedirect('/patients?tab=medical'), '/patients?tab=medical');
  assert.equal(safeInternalRedirect('/'), '/');
  assert.equal(safeInternalRedirect(undefined), '/');
  assert.equal(safeInternalRedirect(''), '/');
  assert.equal(safeInternalRedirect('https://evil.example/phish'), '/');
  assert.equal(safeInternalRedirect('//evil.example/phish'), '/');
  assert.equal(safeInternalRedirect('/\\evil.example'), '/');
  assert.equal(safeInternalRedirect('javascript:alert(1)'), '/');
});
