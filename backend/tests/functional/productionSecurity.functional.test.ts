import request from 'supertest';
import { createApp } from '../../src/app';
import { closePool, pool } from '../../src/config/db';
import { hashOpaqueValue, recoveryCodeHash } from '../../src/utils/crypto';
import { generateTotpCode } from '../../src/utils/totp';
import {
  setMailTransportForTests,
  waitForPendingMailDeliveries,
  type MailMessage,
} from '../../src/utils/mailService';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';
import { provisionAdmin, validateAdminInput } from '../../src/scripts/createAdmin';

const app = createApp();
const CSRF_HEADER = { 'X-Requested-With': 'medora-web' };

function auth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  if (!raw || raw.length === 0) return '';
  return raw.map((cookie) => cookie.split(';')[0]).join('; ');
}

function loginAs(email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password });
}

async function adminToken(): Promise<string> {
  const res = await loginAs('admin@medora.health', TEST_PASSWORDS.admin);
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

async function staffToken(): Promise<string> {
  const res = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
  expect(res.status).toBe(200);
  return res.body.data.accessToken as string;
}

async function createAccount(admin: string, email: string, password = 'Staff@12345', role: 'staff' | 'admin' = 'staff') {
  const res = await request(app)
    .post('/api/users')
    .set(auth(admin))
    .send({ fullName: `Test ${email.split('@')[0]}`, email, role, password });
  expect(res.status).toBe(201);
  return res.body.data.user;
}

async function enrollMfaFor(
  token: string,
  password = 'Staff@12345',
): Promise<{ secret: string; recoveryCodes: string[]; accessToken: string; cookie: string }> {
  const setup = await request(app).post('/api/profile/mfa/setup').set(auth(token)).send({ currentPassword: password });
  expect(setup.status).toBe(200);
  const secret = setup.body.data.manualKey as string;
  const code = generateTotpCode(secret);
  const enable = await request(app).post('/api/profile/mfa/enable').set(auth(token)).send({ currentPassword: password, code });
  expect(enable.status).toBe(200);
  return {
    secret,
    recoveryCodes: enable.body.data.recoveryCodes as string[],
    accessToken: enable.body.data.accessToken as string,
    cookie: cookieHeader(enable),
  };
}

async function withEnv<T>(vars: Record<string, string>, work: () => Promise<T>): Promise<T> {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = process.env[key];
    process.env[key] = value;
  }
  try {
    return await work();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  setMailTransportForTests(null);
  await waitForPendingMailDeliveries();
  await closePool();
});

beforeEach(async () => {
  await waitForPendingMailDeliveries();
  setMailTransportForTests(null);
  await resetTestData();
});

describe('Registration policy and temporary passwords', () => {
  test('public registration is rejected at the API when disabled and auth config hides demo accounts', async () => {
    await withEnv({ REGISTRATION_ENABLED: 'false' }, async () => {
      const config = await request(app).get('/api/auth/config');
      expect(config.status).toBe(200);
      expect(config.body.data).toEqual({
        registrationEnabled: false,
        emailPasswordRecoveryEnabled: false,
      });
      const register = await request(app).post('/api/auth/register').send({
        fullName: 'Blocked Applicant',
        email: 'blocked.applicant@example.com',
        password: 'Strong@12345',
        confirmPassword: 'Strong@12345',
      });
      expect(register.status).toBe(403);
      expect(register.body.error.code).toBe('REGISTRATION_DISABLED');
      const [rows] = await pool.query<any[]>('SELECT id FROM users WHERE email = ?', ['blocked.applicant@example.com']);
      expect(rows).toHaveLength(0);
    });
    const enabledConfig = await request(app).get('/api/auth/config');
    expect(enabledConfig.body.data.registrationEnabled).toBe(true);
  });

  test('administrator bootstrap service creates one active audited admin and rejects duplicates', async () => {
    const input = validateAdminInput('Bootstrap Admin', 'bootstrap.admin@medora.health', 'Bootstr@pAdmin1', 'Bootstr@pAdmin1');
    const user = await provisionAdmin(input);
    expect(user).toMatchObject({ email: 'bootstrap.admin@medora.health', role: 'admin', status: 'active', mustChangePassword: false, mfaEnabled: false });
    const [rows] = await pool.query<any[]>('SELECT role, status, password_hash AS passwordHash FROM users WHERE email = ?', ['bootstrap.admin@medora.health']);
    expect(rows[0]).toMatchObject({ role: 'admin', status: 'active' });
    expect(rows[0].passwordHash).toMatch(/^\$2[aby]\$/);
    expect(rows[0].passwordHash).not.toContain(input.password);
    const [auditRows] = await pool.query<any[]>("SELECT action FROM activity_logs WHERE action = 'user.bootstrap_admin'");
    expect(auditRows).toHaveLength(1);
    await expect(provisionAdmin({ ...input, fullName: 'Duplicate Admin' })).rejects.toThrow(/already exists/);
    const [countRows] = await pool.query<any[]>('SELECT COUNT(*) AS total FROM users WHERE email = ?', ['bootstrap.admin@medora.health']);
    expect(Number(countRows[0].total)).toBe(1);
  });

  test('temporary passwords are scoped to password change and revoked after completion', async () => {
    const admin = await adminToken();
    const created = await request(app).post('/api/users').set(auth(admin)).send({
      fullName: 'Temp Password User',
      email: 'temp.user@medora.health',
      role: 'staff',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.temporaryPassword).toEqual(expect.any(String));
    expect(created.body.data.user.mustChangePassword).toBe(true);

    const tempPassword = created.body.data.temporaryPassword as string;
    const firstLogin = await loginAs('temp.user@medora.health', tempPassword);
    expect(firstLogin.status).toBe(200);
    expect(firstLogin.body.data.passwordChangeRequired).toBe(true);
    expect(firstLogin.body.data.user.mustChangePassword).toBe(true);
    const scopedToken = firstLogin.body.data.accessToken as string;
    expect(cookieHeader(firstLogin)).toContain('medora_refresh=');

    const blockedMe = await request(app).get('/api/auth/me').set(auth(scopedToken));
    expect(blockedMe.status).toBe(403);
    expect(blockedMe.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    const blockedPatients = await request(app).get('/api/patients').set(auth(scopedToken));
    expect(blockedPatients.status).toBe(403);
    expect(blockedPatients.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const wrongCurrent = await request(app)
      .post('/api/auth/change-required-password')
      .set(auth(scopedToken))
      .send({ currentPassword: 'Wrong@12345', newPassword: 'NewPass@12345', confirmPassword: 'NewPass@12345' });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const changed = await request(app)
      .post('/api/auth/change-required-password')
      .set(auth(scopedToken))
      .send({ currentPassword: tempPassword, newPassword: 'NewPass@12345', confirmPassword: 'NewPass@12345' });
    expect(changed.status).toBe(200);

    const reuseChangeToken = await request(app)
      .post('/api/auth/change-required-password')
      .set(auth(scopedToken))
      .send({ currentPassword: tempPassword, newPassword: 'Another@12345', confirmPassword: 'Another@12345' });
    expect(reuseChangeToken.status).toBe(401);
    expect((await loginAs('temp.user@medora.health', tempPassword)).status).toBe(401);

    const secondLogin = await loginAs('temp.user@medora.health', 'NewPass@12345');
    expect(secondLogin.status).toBe(200);
    expect(secondLogin.body.data.passwordChangeRequired).toBeUndefined();
    expect(secondLogin.body.data.user.mustChangePassword).toBe(false);
    expect((await request(app).get('/api/auth/me').set(auth(secondLogin.body.data.accessToken as string))).status).toBe(200);
  });
});

describe('Administrator-assisted recovery and session management', () => {
  test('administrator can issue a temporary reset password with re-authentication and audit logging', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const target = await createAccount(admin, 'reset.target@medora.health');
    const targetLogin = await loginAs('reset.target@medora.health', 'Staff@12345');
    const oldToken = targetLogin.body.data.accessToken as string;
    const oldCookie = cookieHeader(targetLogin);

    const staffAttempt = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(staff))
      .send({ currentPassword: TEST_PASSWORDS.staff });
    expect(staffAttempt.status).toBe(403);

    const wrongPassword = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(admin))
      .send({ currentPassword: 'WrongAdmin@12345' });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_ADMIN_PASSWORD');

    const reset = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(admin))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(reset.status).toBe(200);
    expect(reset.body.data.temporaryPassword).toEqual(expect.any(String));
    expect(reset.body.data.user.mustChangePassword).toBe(true);

    expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookie).set(CSRF_HEADER)).status).toBe(401);
    const tempLogin = await loginAs('reset.target@medora.health', reset.body.data.temporaryPassword);
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.data.passwordChangeRequired).toBe(true);

    const selfReset = await request(app)
      .post('/api/users/1/reset-password')
      .set(auth(admin))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(selfReset.status).toBe(409);
    expect(selfReset.body.error.code).toBe('CANNOT_RESET_OWN_PASSWORD');

    const [auditRows] = await pool.query<any[]>("SELECT action FROM activity_logs WHERE action = 'user.password_reset_by_admin'");
    expect(auditRows.length).toBeGreaterThanOrEqual(1);

    const revoke = await request(app).post(`/api/users/${target.id}/revoke-sessions`).set(auth(admin));
    expect(revoke.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(tempLogin.body.data.accessToken as string))).status).toBe(401);
  });

  test('users can revoke their own sessions and role changes invalidate existing sessions', async () => {
    const admin = await adminToken();
    const target = await createAccount(admin, 'session.target@medora.health');
    const firstLogin = await loginAs('session.target@medora.health', 'Staff@12345');
    const firstToken = firstLogin.body.data.accessToken as string;
    const firstCookie = cookieHeader(firstLogin);
    const selfRevoke = await request(app).post('/api/profile/sessions/revoke-all').set(auth(firstToken));
    expect(selfRevoke.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(firstToken))).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', firstCookie).set(CSRF_HEADER)).status).toBe(401);

    const secondLogin = await loginAs('session.target@medora.health', 'Staff@12345');
    const secondToken = secondLogin.body.data.accessToken as string;
    const roleChange = await request(app)
      .put(`/api/users/${target.id}`)
      .set(auth(admin))
      .send({ fullName: target.fullName, email: target.email, role: 'admin', currentPassword: TEST_PASSWORDS.admin });
    expect(roleChange.status).toBe(200);
    expect(roleChange.body.data.role).toBe('admin');
    expect((await request(app).get('/api/auth/me').set(auth(secondToken))).status).toBe(401);
  });
});

describe('TOTP multi-factor authentication', () => {
  test('enrolls MFA, invalidates pre-enrollment tokens, verifies challenges and uses single-use recovery codes', async () => {
    const staff = await staffToken();
    const setup = await request(app).post('/api/profile/mfa/setup').set(auth(staff)).send({ currentPassword: TEST_PASSWORDS.staff });
    expect(setup.status).toBe(200);
    expect(setup.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(setup.body.data.manualKey).toMatch(/^[A-Z2-7]+$/);
    const secret = setup.body.data.manualKey as string;
    const [pendingRows] = await pool.query<any[]>('SELECT mfa_pending_secret_encrypted AS pending FROM users WHERE id = 2');
    expect(pendingRows[0].pending).toMatch(/^v1\./);
    expect(pendingRows[0].pending).not.toContain(secret);

    const missingPasswordEnable = await request(app).post('/api/profile/mfa/enable').set(auth(staff)).send({ code: '000000' });
    expect(missingPasswordEnable.status).toBe(422);
    const wrongEnable = await request(app)
      .post('/api/profile/mfa/enable')
      .set(auth(staff))
      .send({ currentPassword: TEST_PASSWORDS.staff, code: '000000' });
    expect(wrongEnable.status).toBe(400);
    expect(wrongEnable.body.error.code).toBe('INVALID_MFA_CODE');

    const now = Math.floor(Date.now() / 1000);
    const enabled = await request(app)
      .post('/api/profile/mfa/enable')
      .set(auth(staff))
      .send({ currentPassword: TEST_PASSWORDS.staff, code: generateTotpCode(secret, now) });
    expect(enabled.status).toBe(200);
    expect(enabled.body.data.user.mfaEnabled).toBe(true);
    expect(enabled.body.data.accessToken).toEqual(expect.any(String));
    expect(cookieHeader(enabled)).toContain('medora_refresh=');
    const recoveryCodes = enabled.body.data.recoveryCodes as string[];
    expect(recoveryCodes).toHaveLength(10);
    expect(new Set(recoveryCodes).size).toBe(10);
    const newStaffToken = enabled.body.data.accessToken as string;

    // Every access/refresh token issued before MFA activation is now invalid.
    expect((await request(app).get('/api/auth/me').set(auth(staff))).status).toBe(401);

    const [mfaRows] = await pool.query<any[]>('SELECT mfa_secret_encrypted AS secret, token_version AS tokenVersion FROM users WHERE id = 2');
    expect(mfaRows[0].secret).toMatch(/^v1\./);
    expect(mfaRows[0].secret).not.toContain(secret);
    expect(mfaRows[0].tokenVersion).toBe(1);
    const [recoveryRows] = await pool.query<any[]>('SELECT code_hash AS codeHash FROM user_mfa_recovery_codes WHERE user_id = 2');
    expect(recoveryRows).toHaveLength(10);
    expect(recoveryRows.some((row) => row.codeHash === recoveryCodes[0])).toBe(false);
    expect(recoveryRows.map((row) => row.codeHash)).toContain(recoveryCodeHash(recoveryCodes[0]));

    const me = await request(app).get('/api/auth/me').set(auth(newStaffToken));
    expect(me.status).toBe(200);
    expect(JSON.stringify(me.body)).not.toMatch(/mfaSecret|mfa_secret|manualKey|otpauth/);

    // Password login now yields only a restricted challenge token, no session.
    const challengeLogin = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    expect(challengeLogin.status).toBe(200);
    expect(challengeLogin.body.data.mfaRequired).toBe(true);
    expect(challengeLogin.body.data.accessToken).toBeUndefined();
    expect(cookieHeader(challengeLogin)).toBe('');
    const challengeToken = challengeLogin.body.data.challengeToken as string;
    expect((await request(app).get('/api/auth/me').set(auth(challengeToken))).status).toBe(401);

    const wrongVerify = await request(app).post('/api/auth/mfa/verify').set(auth(challengeToken)).send({ code: '000000' });
    expect(wrongVerify.status).toBe(401);
    expect(wrongVerify.body.error.code).toBe('INVALID_MFA_CODE');

    const futureCode = generateTotpCode(secret, now + 30);
    const verified = await request(app).post('/api/auth/mfa/verify').set(auth(challengeToken)).send({ code: futureCode });
    expect(verified.status).toBe(200);
    expect(verified.body.data.accessToken).toEqual(expect.any(String));
    expect(cookieHeader(verified)).toContain('medora_refresh=');
    expect((await request(app).get('/api/auth/me').set(auth(verified.body.data.accessToken as string))).status).toBe(200);

    // Replaying the same valid code on a fresh challenge is rejected.
    const replayChallenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const replay = await request(app).post('/api/auth/mfa/verify').set(auth(replayChallenge.body.data.challengeToken as string)).send({ code: futureCode });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('INVALID_MFA_CODE');

    // Recovery codes work once, revoke earlier sessions, and are single-use.
    const recoveryChallenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const recoveryVerify = await request(app)
      .post('/api/auth/mfa/verify')
      .set(auth(recoveryChallenge.body.data.challengeToken as string))
      .send({ recoveryCode: recoveryCodes[0] });
    expect(recoveryVerify.status).toBe(200);
    expect(recoveryVerify.body.data.accessToken).toEqual(expect.any(String));
    expect((await request(app).get('/api/auth/me').set(auth(verified.body.data.accessToken as string))).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth(recoveryVerify.body.data.accessToken as string))).status).toBe(200);
    const secondRecoveryChallenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const reusedRecovery = await request(app)
      .post('/api/auth/mfa/verify')
      .set(auth(secondRecoveryChallenge.body.data.challengeToken as string))
      .send({ recoveryCode: recoveryCodes[0] });
    expect(reusedRecovery.status).toBe(401);

    // Expired challenges cannot be used.
    const expiredChallenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    await pool.query('UPDATE auth_challenges SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE user_id = 2 AND used_at IS NULL');
    const expiredVerify = await request(app)
      .post('/api/auth/mfa/verify')
      .set(auth(expiredChallenge.body.data.challengeToken as string))
      .send({ code: generateTotpCode(secret, now + 30) });
    expect(expiredVerify.status).toBe(401);
    expect(expiredVerify.body.error.code).toBe('AUTH_CHALLENGE_INVALID');

    // Five failed attempts permanently invalidate that challenge.
    const attemptsChallenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await request(app)
        .post('/api/auth/mfa/verify')
        .set(auth(attemptsChallenge.body.data.challengeToken as string))
        .send({ code: '000000' });
      expect(failed.status).toBe(401);
    }
    const locked = await request(app)
      .post('/api/auth/mfa/verify')
      .set(auth(attemptsChallenge.body.data.challengeToken as string))
      .send({ code: '000000' });
    expect(locked.status).toBe(401);
    expect(locked.body.error.code).toBe('AUTH_CHALLENGE_INVALID');
  });

  test('recovery-code regeneration requires password and valid TOTP and invalidates old codes', async () => {
    const staff = await staffToken();
    const enrolled = await enrollMfaFor(staff);
    const now = Math.floor(Date.now() / 1000);
    const setup = await request(app).post('/api/profile/mfa/setup').set(auth(enrolled.accessToken)).send({ currentPassword: TEST_PASSWORDS.staff });
    expect(setup.status).toBe(409);
    expect(setup.body.error.code).toBe('MFA_ALREADY_ENABLED');

    const futureCode = generateTotpCode(enrolled.secret, now + 30);
    const wrongRegen = await request(app)
      .post('/api/profile/mfa/recovery-codes')
      .set(auth(enrolled.accessToken))
      .send({ currentPassword: 'Wrong@12345', code: futureCode });
    expect(wrongRegen.status).toBe(400);
    expect(wrongRegen.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const regenerated = await request(app)
      .post('/api/profile/mfa/recovery-codes')
      .set(auth(enrolled.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.staff, code: futureCode });
    expect(regenerated.status).toBe(200);
    const newCodes = regenerated.body.data.recoveryCodes as string[];
    expect(newCodes).toHaveLength(10);
    expect(newCodes).not.toEqual(enrolled.recoveryCodes);

    const [rows] = await pool.query<any[]>('SELECT code_hash AS codeHash FROM user_mfa_recovery_codes WHERE user_id = 2');
    expect(rows.map((row) => row.codeHash)).toContain(recoveryCodeHash(newCodes[0]));
    expect(rows.map((row) => row.codeHash)).not.toContain(recoveryCodeHash(enrolled.recoveryCodes[0]));

    const replay = await request(app)
      .post('/api/profile/mfa/recovery-codes')
      .set(auth(enrolled.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.staff, code: futureCode });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_MFA_CODE');
  });

  test('disabling MFA requires password and valid TOTP, revokes sessions and clears stored factors', async () => {
    const staff = await staffToken();
    const enrolled = await enrollMfaFor(staff);
    const now = Math.floor(Date.now() / 1000);
    const futureCode = generateTotpCode(enrolled.secret, now + 30);
    const wrongPassword = await request(app)
      .post('/api/profile/mfa/disable')
      .set(auth(enrolled.accessToken))
      .send({ currentPassword: 'Wrong@12345', code: futureCode });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const disabled = await request(app)
      .post('/api/profile/mfa/disable')
      .set(auth(enrolled.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.staff, code: futureCode });
    expect(disabled.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(enrolled.accessToken))).status).toBe(401);
    const [userRows] = await pool.query<any[]>('SELECT mfa_enabled AS mfaEnabled, mfa_secret_encrypted AS secret FROM users WHERE id = 2');
    expect(userRows[0].mfaEnabled).toBe(0);
    expect(userRows[0].secret).toBeNull();
    const [codeRows] = await pool.query<any[]>('SELECT id FROM user_mfa_recovery_codes WHERE user_id = 2');
    expect(codeRows).toHaveLength(0);
    const login = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    expect(login.status).toBe(200);
    expect(login.body.data.mfaRequired).toBeUndefined();
    expect(login.body.data.accessToken).toEqual(expect.any(String));
  });

  test('administrator can reset another user MFA but cannot reset MFA with a bare session', async () => {
    const admin = await adminToken();
    const target = await createAccount(admin, 'mfa.reset.target@medora.health');
    const targetLogin = await loginAs('mfa.reset.target@medora.health', 'Staff@12345');
    const enrolled = await enrollMfaFor(targetLogin.body.data.accessToken as string);
    const targetToken = enrolled.accessToken;
    const targetCookie = enrolled.cookie;

    const missingPassword = await request(app).post(`/api/users/${target.id}/mfa/reset`).set(auth(admin)).send({});
    expect(missingPassword.status).toBe(422);
    const wrongPassword = await request(app)
      .post(`/api/users/${target.id}/mfa/reset`)
      .set(auth(admin))
      .send({ currentPassword: 'WrongAdmin@12345' });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_ADMIN_PASSWORD');
    const reset = await request(app)
      .post(`/api/users/${target.id}/mfa/reset`)
      .set(auth(admin))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(reset.status).toBe(200);
    expect(reset.body.data.mfaEnabled).toBe(false);
    expect((await request(app).get('/api/auth/me').set(auth(targetToken))).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', targetCookie).set(CSRF_HEADER)).status).toBe(401);
    const [codes] = await pool.query<any[]>('SELECT id FROM user_mfa_recovery_codes WHERE user_id = ?', [target.id]);
    expect(codes).toHaveLength(0);
    const nextLogin = await loginAs('mfa.reset.target@medora.health', 'Staff@12345');
    expect(nextLogin.status).toBe(200);
    expect(nextLogin.body.data.mfaRequired).toBeUndefined();
    expect(nextLogin.body.data.accessToken).toEqual(expect.any(String));
  });
});

describe('Mandatory MFA policy and email password recovery', () => {
  test('production admin MFA requirement blocks existing sessions and enforces enrollment at login', async () => {
    const existingAdminLogin = await loginAs('admin@medora.health', TEST_PASSWORDS.admin);
    const existingToken = existingAdminLogin.body.data.accessToken as string;
    const existingCookie = cookieHeader(existingAdminLogin);

    await withEnv({ MFA_REQUIRED_ROLES: 'admin' }, async () => {
      const blocked = await request(app).get('/api/auth/me').set(auth(existingToken));
      expect(blocked.status).toBe(403);
      expect(blocked.body.error.code).toBe('MFA_ENROLLMENT_REQUIRED');
      const blockedRefresh = await request(app).post('/api/auth/refresh').set('Cookie', existingCookie).set(CSRF_HEADER);
      expect(blockedRefresh.status).toBe(403);
      expect(blockedRefresh.body.error.code).toBe('MFA_ENROLLMENT_REQUIRED');

      const login = await loginAs('admin@medora.health', TEST_PASSWORDS.admin);
      expect(login.status).toBe(200);
      expect(login.body.data.mfaEnrollmentRequired).toBe(true);
      expect(login.body.data.accessToken).toBeUndefined();
      expect(cookieHeader(login)).toBe('');
      const enrollmentToken = login.body.data.enrollmentToken as string;
      expect((await request(app).get('/api/users').set(auth(enrollmentToken))).status).toBe(401);

      const start = await request(app).post('/api/auth/mfa/enrollment/start').set(auth(enrollmentToken));
      expect(start.status).toBe(200);
      const secret = start.body.data.manualKey as string;
      const complete = await request(app)
        .post('/api/auth/mfa/enrollment/complete')
        .set(auth(enrollmentToken))
        .send({ code: generateTotpCode(secret) });
      expect(complete.status).toBe(200);
      expect(complete.body.data.recoveryCodes).toHaveLength(10);
      expect(complete.body.data.accessToken).toEqual(expect.any(String));
      const adminAccess = complete.body.data.accessToken as string;
      expect((await request(app).get('/api/users').set(auth(adminAccess))).status).toBe(200);

      const replayEnrollment = await request(app)
        .post('/api/auth/mfa/enrollment/complete')
        .set(auth(enrollmentToken))
        .send({ code: generateTotpCode(secret) });
      expect(replayEnrollment.status).toBe(401);

      const secondLogin = await loginAs('admin@medora.health', TEST_PASSWORDS.admin);
      expect(secondLogin.status).toBe(200);
      expect(secondLogin.body.data.mfaRequired).toBe(true);
      expect(secondLogin.body.data.accessToken).toBeUndefined();

      // Admin MFA cannot be disabled while required by policy.
      const disable = await request(app)
        .post('/api/profile/mfa/disable')
        .set(auth(adminAccess))
        .send({ currentPassword: TEST_PASSWORDS.admin, code: '123456' });
      expect(disable.status).toBe(409);
      expect(disable.body.error.code).toBe('MFA_REQUIRED_BY_POLICY');
    });
  });

  test('email password recovery is disabled safely without SMTP and enforces single-use tokens with MFA', async () => {
    await withEnv({ SMTP_HOST: '', SMTP_FROM: '' }, async () => {
      const config = await request(app).get('/api/auth/config');
      expect(config.body.data.emailPasswordRecoveryEnabled).toBe(false);
      const disabled = await request(app).post('/api/auth/forgot-password').send({ email: 'staff@medora.health' });
      expect(disabled.status).toBe(503);
      expect(disabled.body.error.code).toBe('PASSWORD_RECOVERY_UNAVAILABLE');
      const [rows] = await pool.query<any[]>('SELECT id FROM password_reset_tokens');
      expect(rows).toHaveLength(0);
    });

    const admin = await adminToken();
    const target = await createAccount(admin, 'recovery.target@medora.health');
    const targetLogin = await loginAs('recovery.target@medora.health', 'Staff@12345');
    const enrolled = await enrollMfaFor(targetLogin.body.data.accessToken as string);
    const oldToken = enrolled.accessToken;
    const oldCookie = enrolled.cookie;

    const captured: MailMessage[] = [];
    setMailTransportForTests({
      async sendMail(message) {
        captured.push(message);
      },
    });
    try {
      await withEnv({ SMTP_HOST: 'smtp.test.local', SMTP_PORT: '587', SMTP_SECURE: 'false', SMTP_FROM: 'no-reply@medora.test' }, async () => {
        const known = await request(app).post('/api/auth/forgot-password').send({ email: 'recovery.target@medora.health' });
        expect(known.status).toBe(200);
        const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@medora.health' });
        expect(unknown.status).toBe(200);
        expect(unknown.body.data.message).toBe(known.body.data.message);
        await waitForPendingMailDeliveries();
        expect(captured).toHaveLength(1);

        const match = captured[0].text.match(/https?:\/\/\S+\/reset-password#token=([a-f0-9]+)/);
        expect(match).not.toBeNull();
        const rawToken = match![1];
        expect(rawToken).toHaveLength(64);
        expect(captured[0].text).not.toContain('Staff@12345');
        const [tokenRows] = await pool.query<any[]>('SELECT token_hash AS tokenHash, expires_at AS expiresAt FROM password_reset_tokens WHERE user_id = ?', [target.id]);
        expect(tokenRows).toHaveLength(1);
        expect(tokenRows[0].tokenHash).toBe(hashOpaqueValue(rawToken));
        expect(tokenRows[0].tokenHash).not.toBe(rawToken);

        const invalid = await request(app)
          .post('/api/auth/reset-password')
          .send({ token: '0'.repeat(64), newPassword: 'Recovered@12345', confirmPassword: 'Recovered@12345' });
        expect(invalid.status).toBe(400);
        expect(invalid.body.error.code).toBe('INVALID_RESET_TOKEN');

        const reset = await request(app)
          .post('/api/auth/reset-password')
          .send({ token: rawToken, newPassword: 'Recovered@12345', confirmPassword: 'Recovered@12345' });
        expect(reset.status).toBe(200);
        expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
        expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookie).set(CSRF_HEADER)).status).toBe(401);
        expect((await loginAs('recovery.target@medora.health', 'Staff@12345')).status).toBe(401);

        // Password reset completes, but the configured MFA requirement still gates full access.
        const mfaGated = await loginAs('recovery.target@medora.health', 'Recovered@12345');
        expect(mfaGated.status).toBe(200);
        expect(mfaGated.body.data.mfaRequired).toBe(true);
        expect(mfaGated.body.data.accessToken).toBeUndefined();

        const reused = await request(app)
          .post('/api/auth/reset-password')
          .send({ token: rawToken, newPassword: 'Another@12345', confirmPassword: 'Another@12345' });
        expect(reused.status).toBe(400);
        expect(reused.body.error.code).toBe('INVALID_RESET_TOKEN');

        // Expired tokens are rejected.
        const freshForgot = await request(app).post('/api/auth/forgot-password').send({ email: 'recovery.target@medora.health' });
        expect(freshForgot.status).toBe(200);
        await waitForPendingMailDeliveries();
        const freshToken = (captured[captured.length - 1].text.match(/token=([a-f0-9]+)/) ?? [])[1];
        await pool.query('UPDATE password_reset_tokens SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE token_hash = ?', [hashOpaqueValue(freshToken)]);
        const expired = await request(app)
          .post('/api/auth/reset-password')
          .send({ token: freshToken, newPassword: 'Expired@12345', confirmPassword: 'Expired@12345' });
        expect(expired.status).toBe(400);
        expect(expired.body.error.code).toBe('INVALID_RESET_TOKEN');

        // Delivery failures do not reveal account existence and invalidate the issued token.
        setMailTransportForTests({
          async sendMail() {
            throw new Error('smtp unavailable');
          },
        });
        const knownFailure = await request(app).post('/api/auth/forgot-password').send({ email: 'recovery.target@medora.health' });
        const unknownFailure = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@medora.health' });
        expect(knownFailure.status).toBe(200);
        expect(unknownFailure.status).toBe(200);
        expect(knownFailure.body.data.message).toBe(unknownFailure.body.data.message);
        await waitForPendingMailDeliveries();
        const [failedTokens] = await pool.query<any[]>('SELECT used_at AS usedAt FROM password_reset_tokens WHERE user_id = ? ORDER BY id DESC LIMIT 1', [target.id]);
        expect(failedTokens[0].usedAt).not.toBeNull();
      });
    } finally {
      setMailTransportForTests(null);
    }
  });
});

describe('Billing payment-method filtering', () => {
  test('invoice list filters by payment method server-side with accurate totals', async () => {
    const admin = await adminToken();
    const patient = await request(app).post('/api/patients').set(auth(admin)).send({
      fullName: 'Payment Filter Patient',
      dateOfBirth: '1990-04-12',
      gender: 'female',
      phone: '+86 138 0000 4321',
      address: '10 Filter Street, Nanjing',
      bloodGroup: 'O+',
    });
    expect(patient.status).toBe(201);
    const patientId = patient.body.data.id as number;
    const createInvoice = (description: string) =>
      request(app).post('/api/invoices').set(auth(admin)).send({
        patientId,
        dueDate: '2099-01-10',
        includeCabinCharge: false,
        includeOperationCharges: false,
        items: [{ category: 'additional_service', description, quantity: 1, unitPrice: '100.00' }],
      });
    const cashInvoice = await createInvoice('Cash filter invoice');
    expect(cashInvoice.status).toBe(201);
    const cashPaid = await request(app)
      .post(`/api/invoices/${cashInvoice.body.data.id}/pay`)
      .set(auth(admin))
      .send({ paymentMethod: 'cash', reference: 'CASH-FILTER' });
    expect(cashPaid.status).toBe(200);
    const cardInvoice = await createInvoice('Card filter invoice');
    expect(cardInvoice.status).toBe(201);
    const paid = await request(app)
      .post(`/api/invoices/${cardInvoice.body.data.id}/pay`)
      .set(auth(admin))
      .send({ paymentMethod: 'card', reference: 'CARD-FILTER' });
    expect(paid.status).toBe(200);

    const cardList = await request(app).get('/api/invoices?paymentMethod=card&limit=1&page=1').set(auth(admin));
    expect(cardList.status).toBe(200);
    expect(cardList.body.meta.total).toBe(1);
    expect(cardList.body.meta.totalPages).toBe(1);
    expect(cardList.body.data.map((invoice: any) => invoice.id)).toEqual([cardInvoice.body.data.id]);
    const cashList = await request(app).get('/api/invoices?paymentMethod=cash').set(auth(admin));
    expect(cashList.status).toBe(200);
    expect(cashList.body.meta.total).toBe(1);
    expect(cashList.body.data.map((invoice: any) => invoice.id)).toEqual([cashInvoice.body.data.id]);
  });
});

describe('Rate limiting on sensitive authentication endpoints', () => {
  test('forgot-password enforces its real per-IP limit without the test bypass', async () => {
    await withEnv({ RATE_LIMIT_TEST_ENFORCE: 'true', SMTP_HOST: '', SMTP_FROM: '' }, async () => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const allowed = await request(app).post('/api/auth/forgot-password').send({ email: 'staff@medora.health' });
        expect(allowed.status).toBe(503);
      }
      const blocked = await request(app).post('/api/auth/forgot-password').send({ email: 'staff@medora.health' });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(blocked.headers['ratelimit']).toBeDefined();
    });
  });
});
