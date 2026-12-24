import jwt from 'jsonwebtoken';
import request from 'supertest';
import { createApp } from '../../src/app';
import { closePool, pool } from '../../src/config/db';
import { generateTokenId } from '../../src/utils/codes';
import { hashOpaqueValue } from '../../src/utils/crypto';
import { signAccessToken, signRefreshToken } from '../../src/utils/jwt';
import { generateTotpCode } from '../../src/utils/totp';
import {
  setMailTransportForTests,
  waitForPendingMailDeliveries,
  type MailMessage,
} from '../../src/utils/mailService';
import { createPasswordResetToken } from '../../src/repositories/passwordResetRepository';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';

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
function decodeToken(token: string) {
  return jwt.decode(token) as jwt.JwtPayload & { authTime: number; amr: string[]; mfaAt?: number; tv: number };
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
  const res = await request(app).post('/api/users').set(auth(admin)).send({
    fullName: `Followup ${email.split('@')[0]}`,
    email,
    role,
    password,
  });
  expect(res.status).toBe(201);
  return res.body.data.user;
}
async function enrollMfa(token: string, password: string) {
  const setup = await request(app).post('/api/profile/mfa/setup').set(auth(token)).send({ currentPassword: password });
  expect(setup.status).toBe(200);
  const secret = setup.body.data.manualKey as string;
  const enable = await request(app)
    .post('/api/profile/mfa/enable')
    .set(auth(token))
    .send({ currentPassword: password, code: generateTotpCode(secret) });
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
function mailTo(messages: MailMessage[], to: string, subjectRegex?: RegExp): MailMessage | undefined {
  return [...messages].reverse().find((message) => message.to === to && (!subjectRegex || subjectRegex.test(message.subject)));
}
function extractEmailToken(message: MailMessage, path: string): string {
  const match = message.text.match(new RegExp(`/${path}#token=([a-f0-9]+)`));
  expect(match).not.toBeNull();
  return match![1];
}

const SMTP_ENV = {
  SMTP_HOST: 'smtp.test.local',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_FROM: 'no-reply@medora.test',
};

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

describe('Authentication assurance and session invalidation', () => {
  test('MFA enrollment invalidates pre-enrollment access/refresh tokens and issues only verified sessions', async () => {
    const initial = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    expect(initial.status).toBe(200);
    const oldToken = initial.body.data.accessToken as string;
    const oldCookie = cookieHeader(initial);

    const enrolled = await enrollMfaForHelper(oldToken);
    expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookie).set(CSRF_HEADER)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set(auth(enrolled.accessToken))).status).toBe(200);

    const claims = decodeToken(enrolled.accessToken);
    expect(claims.authTime).toEqual(expect.any(Number));
    expect(claims.amr).toEqual(expect.arrayContaining(['password', 'mfa']));
    expect(claims.mfaAt).toEqual(expect.any(Number));

    const rotated = await request(app).post('/api/auth/refresh').set('Cookie', enrolled.cookie).set(CSRF_HEADER);
    expect(rotated.status).toBe(200);
    const rotatedClaims = decodeToken(rotated.body.data.accessToken as string);
    expect(rotatedClaims.authTime).toBe(claims.authTime);
    expect(rotatedClaims.amr).toEqual(claims.amr);
    expect(rotatedClaims.iat).toBeGreaterThanOrEqual(claims.iat as number);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', enrolled.cookie).set(CSRF_HEADER)).status).toBe(401);

    // Middleware must check session assurance, not merely user.mfaEnabled.
    const versionRow = await pool.query<any[]>('SELECT token_version AS tv FROM users WHERE id = 2');
    const tv = Number(versionRow[0][0].tv);
    const passwordOnlyAccess = signAccessToken(
      { id: 2, role: 'staff', tokenVersion: tv },
      generateTokenId(),
      { security: { authTime: Math.floor(Date.now() / 1000), amr: ['password'], mfaAt: null } },
    );
    const blockedAccess = await request(app).get('/api/auth/me').set(auth(passwordOnlyAccess.token));
    expect(blockedAccess.status).toBe(403);
    expect(blockedAccess.body.error.code).toBe('MFA_REQUIRED');

    const passwordOnlyRefresh = signRefreshToken(
      { id: 2, role: 'staff', tokenVersion: tv },
      generateTokenId(),
      { authTime: Math.floor(Date.now() / 1000), amr: ['password'], mfaAt: null },
    );
    const blockedRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `medora_refresh=${passwordOnlyRefresh.token}`)
      .set(CSRF_HEADER);
    expect(blockedRefresh.status).toBe(403);
    expect(blockedRefresh.body.error.code).toBe('MFA_REQUIRED');
  });

  test('refresh rotation preserves actual auth time and cannot satisfy recent authentication', async () => {
    const oldAuthTime = Math.floor(Date.now() / 1000) - 3600;
    const security = { authTime: oldAuthTime, amr: ['password'] as ('password' | 'mfa' | 'recovery_code')[], mfaAt: null };
    const oldAccess = signAccessToken({ id: 2, role: 'staff', tokenVersion: 0 }, generateTokenId(), { security });
    const expiredRecentAccess = await request(app)
      .post('/api/profile/mfa/setup')
      .set(auth(oldAccess.token))
      .send({ currentPassword: TEST_PASSWORDS.staff });
    expect(expiredRecentAccess.status).toBe(403);
    expect(expiredRecentAccess.body.error.code).toBe('REAUTH_REQUIRED');

    const oldRefresh = signRefreshToken({ id: 2, role: 'staff', tokenVersion: 0 }, generateTokenId(), security);
    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `medora_refresh=${oldRefresh.token}`)
      .set(CSRF_HEADER);
    expect(refreshed.status).toBe(200);
    const refreshedToken = refreshed.body.data.accessToken as string;
    const refreshedClaims = decodeToken(refreshedToken);
    expect(refreshedClaims.authTime).toBe(oldAuthTime);
    expect(refreshedClaims.amr).toEqual(['password']);
    expect(refreshedClaims.iat).toBeGreaterThan(0);

    const stillExpired = await request(app)
      .post('/api/profile/mfa/setup')
      .set(auth(refreshedToken))
      .send({ currentPassword: TEST_PASSWORDS.staff });
    expect(stillExpired.status).toBe(403);
    expect(stillExpired.body.error.code).toBe('REAUTH_REQUIRED');

    // A genuinely fresh login still satisfies recent authentication.
    const freshLogin = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const freshSetup = await request(app)
      .post('/api/profile/mfa/setup')
      .set(auth(freshLogin.body.data.accessToken as string))
      .send({ currentPassword: TEST_PASSWORDS.staff });
    expect(freshSetup.status).toBe(200);
  });

  test('MFA-enabled password changes require current password plus fresh MFA and revoke sessions', async () => {
    const staff = await staffToken();
    const enrolled = await enrollMfaForHelper(staff);
    const now = Math.floor(Date.now() / 1000);
    const payload = { currentPassword: TEST_PASSWORDS.staff, newPassword: 'NewStaff@12345', confirmPassword: 'NewStaff@12345' };

    const missingMfa = await request(app).patch('/api/profile/password').set(auth(enrolled.accessToken)).send(payload);
    expect(missingMfa.status).toBe(422);
    expect(missingMfa.body.error.code).toBe('MFA_CODE_REQUIRED');
    const wrongMfa = await request(app).patch('/api/profile/password').set(auth(enrolled.accessToken)).send({ ...payload, mfaCode: '000000' });
    expect(wrongMfa.status).toBe(400);
    expect(wrongMfa.body.error.code).toBe('INVALID_MFA_CODE');
    const changed = await request(app)
      .patch('/api/profile/password')
      .set(auth(enrolled.accessToken))
      .send({ ...payload, mfaCode: generateTotpCode(enrolled.secret, now + 30) });
    expect(changed.status).toBe(200);

    expect((await request(app).get('/api/auth/me').set(auth(enrolled.accessToken))).status).toBe(401);
    expect((await loginAs('staff@medora.health', TEST_PASSWORDS.staff)).status).toBe(401);
    const newLogin = await loginAs('staff@medora.health', 'NewStaff@12345');
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.mfaRequired).toBe(true);
    expect(newLogin.body.data.accessToken).toBeUndefined();
  });

  test('concurrent MFA verification issues at most one session and security changes invalidate challenges', async () => {
    const staff = await staffToken();
    const enrolled = await enrollMfaForHelper(staff);
    const now = Math.floor(Date.now() / 1000);
    const challenge = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    expect(challenge.body.data.mfaRequired).toBe(true);
    const code = generateTotpCode(enrolled.secret, now + 30);
    const [first, second] = await Promise.all([
      request(app).post('/api/auth/mfa/verify').set(auth(challenge.body.data.challengeToken as string)).send({ code }),
      request(app).post('/api/auth/mfa/verify').set(auth(challenge.body.data.challengeToken as string)).send({ code }),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 401]);
    const successes = [first, second].filter((res) => res.status === 200);
    expect(successes).toHaveLength(1);
    expect(successes[0].body.data.accessToken).toEqual(expect.any(String));

    const admin = await adminToken();
    const reset = await request(app)
      .post('/api/users/2/mfa/reset')
      .set(auth(admin))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(reset.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(enrolled.accessToken))).status).toBe(401);
    const stale = await request(app)
      .post('/api/auth/mfa/verify')
      .set(auth(challenge.body.data.challengeToken as string))
      .send({ code: generateTotpCode(enrolled.secret, now + 60) });
    expect(stale.status).toBe(401);
  });

  test('administrator role changes and resets require password and MFA step-up when admin MFA is enabled', async () => {
    const initialAdmin = await adminToken();
    const enrolledAdmin = await enrollMfaForHelper(initialAdmin, TEST_PASSWORDS.admin);
    const target = await createAccount(enrolledAdmin.accessToken, 'stepup.target@medora.health');
    const targetLogin = await loginAs('stepup.target@medora.health', 'Staff@12345');
    const targetToken = targetLogin.body.data.accessToken as string;
    const adminPassword = TEST_PASSWORDS.admin;
    const now = Math.floor(Date.now() / 1000);

    const missingMfa = await request(app)
      .put(`/api/users/${target.id}`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ fullName: target.fullName, email: target.email, role: 'admin', currentPassword: adminPassword });
    expect(missingMfa.status).toBe(422);
    expect(missingMfa.body.error.code).toBe('MFA_CODE_REQUIRED');
    const wrongMfa = await request(app)
      .put(`/api/users/${target.id}`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ fullName: target.fullName, email: target.email, role: 'admin', currentPassword: adminPassword, mfaCode: '000000' });
    expect(wrongMfa.status).toBe(400);
    expect(wrongMfa.body.error.code).toBe('INVALID_MFA_CODE');
    const changed = await request(app)
      .put(`/api/users/${target.id}`)
      .set(auth(enrolledAdmin.accessToken))
      .send({
        fullName: target.fullName,
        email: target.email,
        role: 'admin',
        currentPassword: adminPassword,
        mfaCode: generateTotpCode(enrolledAdmin.secret, now + 30),
      });
    expect(changed.status).toBe(200);
    expect(changed.body.data.role).toBe('admin');
    expect((await request(app).get('/api/auth/me').set(auth(targetToken))).status).toBe(401);
  });

  test('administrator password reset requires MFA step-up when admin MFA is enabled', async () => {
    const initialAdmin = await adminToken();
    const enrolledAdmin = await enrollMfaForHelper(initialAdmin, TEST_PASSWORDS.admin);
    const target = await createAccount(enrolledAdmin.accessToken, 'adminreset.target@medora.health');
    const targetLogin = await loginAs('adminreset.target@medora.health', 'Staff@12345');
    const targetToken = targetLogin.body.data.accessToken as string;
    const now = Math.floor(Date.now() / 1000);

    const missing = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(missing.status).toBe(422);
    expect(missing.body.error.code).toBe('MFA_CODE_REQUIRED');
    const wrong = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin, mfaCode: '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_MFA_CODE');
    const reset = await request(app)
      .post(`/api/users/${target.id}/reset-password`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin, mfaCode: generateTotpCode(enrolledAdmin.secret, now + 30) });
    expect(reset.status).toBe(200);
    expect(reset.body.data.temporaryPassword).toEqual(expect.any(String));
    expect(reset.body.data.user.mustChangePassword).toBe(true);
    expect((await request(app).get('/api/auth/me').set(auth(targetToken))).status).toBe(401);
  });

  test('administrator MFA reset requires MFA step-up and revokes target sessions', async () => {
    const initialAdmin = await adminToken();
    const enrolledAdmin = await enrollMfaForHelper(initialAdmin, TEST_PASSWORDS.admin);
    const target = await createAccount(enrolledAdmin.accessToken, 'adminmfa.target@medora.health');
    const targetLogin = await loginAs('adminmfa.target@medora.health', 'Staff@12345');
    const enrolledTarget = await enrollMfaForHelper(targetLogin.body.data.accessToken as string);
    const now = Math.floor(Date.now() / 1000);

    const missing = await request(app)
      .post(`/api/users/${target.id}/mfa/reset`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin });
    expect(missing.status).toBe(422);
    expect(missing.body.error.code).toBe('MFA_CODE_REQUIRED');
    const wrong = await request(app)
      .post(`/api/users/${target.id}/mfa/reset`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin, mfaCode: '000000' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_MFA_CODE');
    const reset = await request(app)
      .post(`/api/users/${target.id}/mfa/reset`)
      .set(auth(enrolledAdmin.accessToken))
      .send({ currentPassword: TEST_PASSWORDS.admin, mfaCode: generateTotpCode(enrolledAdmin.secret, now + 30) });
    expect(reset.status).toBe(200);
    expect(reset.body.data.mfaEnabled).toBe(false);
    expect((await request(app).get('/api/auth/me').set(auth(enrolledTarget.accessToken))).status).toBe(401);
    const [codes] = await pool.query<any[]>('SELECT id FROM user_mfa_recovery_codes WHERE user_id = ?', [target.id]);
    expect(codes).toHaveLength(0);
  });
});

async function enrollMfaForHelper(token: string, password = 'Staff@12345') {
  return enrollMfa(token, password);
}

describe('Account email change security', () => {
  test('self-service email change is disabled without SMTP and administrators cannot bypass SMTP when enabled', async () => {
    const staff = await staffToken();
    const blocked = await request(app)
      .post('/api/profile/email-change')
      .set(auth(staff))
      .send({ newEmail: 'new.staff@medora.health', currentPassword: TEST_PASSWORDS.staff });
    expect(blocked.status).toBe(503);
    expect(blocked.body.error.code).toBe('EMAIL_CHANGE_REQUIRES_ADMINISTRATOR');
    const admin = await adminToken();
    await withEnv(SMTP_ENV, async () => {
      const adminAttempt = await request(app)
        .post('/api/users/2/email')
        .set(auth(admin))
        .send({ newEmail: 'bypassed.staff@medora.health', currentPassword: TEST_PASSWORDS.admin });
      expect(adminAttempt.status).toBe(409);
      expect(adminAttempt.body.error.code).toBe('EMAIL_CHANGE_VERIFICATION_REQUIRED');
    });
  });

  test('administrator-assisted email change updates linked doctor, revokes sessions and invalidates reset tokens', async () => {
    const admin = await adminToken();
    const suffix = String(Date.now()).slice(-7);
    const dept = await request(app).post('/api/departments').set(auth(admin)).send({
      name: `Email Dept ${suffix}`,
      code: `ED${suffix}`,
    });
    expect(dept.status).toBe(201);
    const doctor = await request(app).post('/api/doctors').set(auth(admin)).send({
      fullName: `Dr Email Sync ${suffix}`,
      licenseNumber: `LIC-EM-${suffix}`,
      departmentId: dept.body.data.id,
      specialization: 'Internal Medicine',
      qualifications: 'MBBS, MD',
      email: `doctor.email.${suffix}@medora.health`,
      phone: '+86 25 5550 7777',
      availabilityStatus: 'available',
      joinedDate: '2022-02-01',
    });
    expect(doctor.status).toBe(201);
    const oldEmail = `doctor.account.${suffix}@medora.health`;
    const newEmail = `doctor.account.new.${suffix}@medora.health`;
    const account = await request(app).post('/api/users').set(auth(admin)).send({
      fullName: doctor.body.data.fullName,
      email: oldEmail,
      role: 'doctor',
      doctorId: doctor.body.data.id,
      password: 'Doctor@12345',
    });
    expect(account.status).toBe(201);
    const accountId = account.body.data.user.id as number;
    const doctorLogin = await loginAs(oldEmail, 'Doctor@12345');
    expect(doctorLogin.status).toBe(200);
    const oldToken = doctorLogin.body.data.accessToken as string;
    const oldCookie = cookieHeader(doctorLogin);
    await createPasswordResetToken({
      userId: accountId,
      tokenHash: hashOpaqueValue(`pending-reset-${suffix}`),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });

    const missingPassword = await request(app).post(`/api/users/${accountId}/email`).set(auth(admin)).send({ newEmail });
    expect(missingPassword.status).toBe(422);
    const wrongPassword = await request(app)
      .post(`/api/users/${accountId}/email`)
      .set(auth(admin))
      .send({ newEmail, currentPassword: 'WrongAdmin@12345' });
    expect(wrongPassword.status).toBe(400);
    expect(wrongPassword.body.error.code).toBe('INVALID_ADMIN_PASSWORD');
    const duplicate = await request(app)
      .post(`/api/users/${accountId}/email`)
      .set(auth(admin))
      .send({ newEmail: 'admin@medora.health', currentPassword: TEST_PASSWORDS.admin });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('EMAIL_IN_USE');

    const changed = await request(app)
      .post(`/api/users/${accountId}/email`)
      .set(auth(admin))
      .send({ newEmail, currentPassword: TEST_PASSWORDS.admin });
    expect(changed.status).toBe(200);
    expect(changed.body.data.email).toBe(newEmail);

    const [doctorRow] = await pool.query<any[]>('SELECT email FROM doctors WHERE id = ?', [doctor.body.data.id]);
    expect(doctorRow[0].email).toBe(newEmail);
    expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', oldCookie).set(CSRF_HEADER)).status).toBe(401);
    const [resetRows] = await pool.query<any[]>('SELECT used_at AS usedAt FROM password_reset_tokens WHERE user_id = ?', [accountId]);
    expect(resetRows[0].usedAt).not.toBeNull();
    const [auditRows] = await pool.query<any[]>("SELECT action FROM activity_logs WHERE action = 'user.email_changed_by_admin'");
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
    expect((await loginAs(oldEmail, 'Doctor@12345')).status).toBe(401);
    expect((await loginAs(newEmail, 'Doctor@12345')).status).toBe(200);
  });

  test('self-service email change verifies new ownership, requires MFA step-up, preserves MFA and invalidates sessions with old-email notification', async () => {
    const captured: MailMessage[] = [];
    setMailTransportForTests({
      async sendMail(message) {
        captured.push(message);
      },
    });
    try {
      await withEnv(SMTP_ENV, async () => {
        const admin = await adminToken();
        const oldEmail = 'emailchange.self@medora.health';
        const newEmail = 'emailchange.self.new@medora.health';
        const target = await createAccount(admin, oldEmail);
        const login = await loginAs(oldEmail, 'Staff@12345');
        const enrolled = await enrollMfaForHelper(login.body.data.accessToken as string);
        const now = Math.floor(Date.now() / 1000);

        // Create a pending password-reset token that must be invalidated by the email change.
        const forgot = await request(app).post('/api/auth/forgot-password').send({ email: oldEmail });
        expect(forgot.status).toBe(200);
        await waitForPendingMailDeliveries();
        expect(captured.some((message) => message.to === oldEmail)).toBe(true);

        const sameEmail = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail: oldEmail, currentPassword: TEST_PASSWORDS.staff, mfaCode: generateTotpCode(enrolled.secret, now + 30) });
        expect(sameEmail.status).toBe(422);
        const duplicateEmail = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail: 'admin@medora.health', currentPassword: TEST_PASSWORDS.staff, mfaCode: '000000' });
        expect(duplicateEmail.status).toBe(409);
        const wrongPassword = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail, currentPassword: 'Wrong@12345', mfaCode: '000000' });
        expect(wrongPassword.status).toBe(400);
        expect(wrongPassword.body.error.code).toBe('INVALID_CURRENT_PASSWORD');
        const missingMfa = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail, currentPassword: TEST_PASSWORDS.staff });
        expect(missingMfa.status).toBe(422);
        expect(missingMfa.body.error.code).toBe('MFA_CODE_REQUIRED');
        const wrongMfa = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail, currentPassword: TEST_PASSWORDS.staff, mfaCode: '000000' });
        expect(wrongMfa.status).toBe(400);
        expect(wrongMfa.body.error.code).toBe('INVALID_MFA_CODE');

        const requested = await request(app)
          .post('/api/profile/email-change')
          .set(auth(enrolled.accessToken))
          .send({ newEmail, currentPassword: TEST_PASSWORDS.staff, mfaCode: generateTotpCode(enrolled.secret, now + 30) });
        expect(requested.status).toBe(200);
        await waitForPendingMailDeliveries();
        const verificationMail = mailTo(captured, newEmail, /Confirm your new Medora HMS email address/);
        expect(verificationMail).toBeDefined();
        expect(verificationMail!.text).toContain('/confirm-email-change#token=');
        expect(verificationMail!.text).not.toContain('/confirm-email-change?token=');
        const rawToken = extractEmailToken(verificationMail!, 'confirm-email-change');
        const [tokenRows] = await pool.query<any[]>('SELECT token_hash AS tokenHash, new_email AS newEmail, used_at AS usedAt FROM email_change_tokens WHERE user_id = ?', [target.id]);
        expect(tokenRows).toHaveLength(1);
        expect(tokenRows[0].tokenHash).toBe(hashOpaqueValue(rawToken));
        expect(tokenRows[0].tokenHash).not.toBe(rawToken);
        expect(tokenRows[0].newEmail).toBe(newEmail);
        expect(tokenRows[0].usedAt).toBeNull();

        const invalid = await request(app).post('/api/auth/confirm-email-change').send({ token: '0'.repeat(64) });
        expect(invalid.status).toBe(400);
        expect(invalid.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');

        const confirmed = await request(app).post('/api/auth/confirm-email-change').send({ token: rawToken });
        expect(confirmed.status).toBe(200);
        expect(confirmed.body.data.email).toBe(newEmail);
        await waitForPendingMailDeliveries();
        const oldEmailNotice = mailTo(captured, oldEmail, /Your Medora HMS email address was changed/);
        expect(oldEmailNotice).toBeDefined();

        const [userRows] = await pool.query<any[]>('SELECT email, mfa_enabled AS mfaEnabled, token_version AS tv FROM users WHERE id = ?', [target.id]);
        expect(userRows[0].email).toBe(newEmail);
        expect(userRows[0].mfaEnabled).toBe(1);
        const [resetRows] = await pool.query<any[]>('SELECT used_at AS usedAt FROM password_reset_tokens WHERE user_id = ?', [target.id]);
        expect(resetRows.every((row) => row.usedAt !== null)).toBe(true);
        expect((await request(app).get('/api/auth/me').set(auth(enrolled.accessToken))).status).toBe(401);
        expect((await request(app).post('/api/auth/refresh').set('Cookie', enrolled.cookie).set(CSRF_HEADER)).status).toBe(401);
        expect((await loginAs(oldEmail, TEST_PASSWORDS.staff)).status).toBe(401);
        const newLogin = await loginAs(newEmail, TEST_PASSWORDS.staff);
        expect(newLogin.status).toBe(200);
        expect(newLogin.body.data.mfaRequired).toBe(true);
        expect(newLogin.body.data.accessToken).toBeUndefined();
        expect((await request(app).post('/api/auth/confirm-email-change').send({ token: rawToken })).status).toBe(400);
        const [auditRows] = await pool.query<any[]>("SELECT action FROM activity_logs WHERE action IN ('profile.email_change_requested','profile.email_changed')");
        expect(auditRows.length).toBeGreaterThanOrEqual(2);
      });
    } finally {
      setMailTransportForTests(null);
    }
  });

  test('email change tokens are superseded, expire, reject duplicates and allow only one concurrent confirmation', async () => {
    const captured: MailMessage[] = [];
    setMailTransportForTests({
      async sendMail(message) {
        captured.push(message);
      },
    });
    try {
      await withEnv(SMTP_ENV, async () => {
        const admin = await adminToken();
        const targetEmail = 'email.tokens@medora.health';
        const target = await createAccount(admin, targetEmail);
        const login = await loginAs(targetEmail, 'Staff@12345');
        const token = login.body.data.accessToken as string;
        const firstRequest = await request(app)
          .post('/api/profile/email-change')
          .set(auth(token))
          .send({ newEmail: 'email.tokens.one@medora.health', currentPassword: 'Staff@12345' });
        expect(firstRequest.status).toBe(200);
        const firstMail = mailTo(captured, 'email.tokens.one@medora.health');
        const firstToken = extractEmailToken(firstMail!, 'confirm-email-change');
        const secondRequest = await request(app)
          .post('/api/profile/email-change')
          .set(auth(token))
          .send({ newEmail: 'email.tokens.two@medora.health', currentPassword: 'Staff@12345' });
        expect(secondRequest.status).toBe(200);
        const secondMail = mailTo(captured, 'email.tokens.two@medora.health');
        const secondToken = extractEmailToken(secondMail!, 'confirm-email-change');
        expect((await request(app).post('/api/auth/confirm-email-change').send({ token: firstToken })).status).toBe(400);
        await pool.query('UPDATE email_change_tokens SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE token_hash = ?', [hashOpaqueValue(secondToken)]);
        const expired = await request(app).post('/api/auth/confirm-email-change').send({ token: secondToken });
        expect(expired.status).toBe(400);
        expect(expired.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');

        const takenEmail = 'email.tokens.taken@medora.health';
        const thirdRequest = await request(app)
          .post('/api/profile/email-change')
          .set(auth(token))
          .send({ newEmail: takenEmail, currentPassword: 'Staff@12345' });
        expect(thirdRequest.status).toBe(200);
        const thirdMail = mailTo(captured, takenEmail);
        const thirdToken = extractEmailToken(thirdMail!, 'confirm-email-change');
        await createAccount(admin, takenEmail);
        const taken = await request(app).post('/api/auth/confirm-email-change').send({ token: thirdToken });
        expect(taken.status).toBe(409);
        expect(taken.body.error.code).toBe('EMAIL_IN_USE');
        const [unchanged] = await pool.query<any[]>('SELECT email FROM users WHERE id = ?', [target.id]);
        expect(unchanged[0].email).toBe(targetEmail);

        const concurrentEmail = 'email.concurrent@medora.health';
        const concurrentNewEmail = 'email.concurrent.new@medora.health';
        await createAccount(admin, concurrentEmail);
        const concurrentLogin = await loginAs(concurrentEmail, 'Staff@12345');
        const concurrentToken = concurrentLogin.body.data.accessToken as string;
        const requestConcurrent = await request(app)
          .post('/api/profile/email-change')
          .set(auth(concurrentToken))
          .send({ newEmail: concurrentNewEmail, currentPassword: 'Staff@12345' });
        expect(requestConcurrent.status).toBe(200);
        const concurrentMail = mailTo(captured, concurrentNewEmail);
        const concurrentRaw = extractEmailToken(concurrentMail!, 'confirm-email-change');
        const [a, b] = await Promise.all([
          request(app).post('/api/auth/confirm-email-change').send({ token: concurrentRaw }),
          request(app).post('/api/auth/confirm-email-change').send({ token: concurrentRaw }),
        ]);
        expect([a.status, b.status].sort()).toEqual([200, 400]);
      });
    } finally {
      setMailTransportForTests(null);
    }
  });
});

describe('Password recovery enumeration, concurrency and log safety', () => {
  test('concurrent password reset redemption succeeds once and session revocation/MFA behavior is preserved', async () => {
    setMailTransportForTests({
      async sendMail() {
        return undefined;
      },
    });
    const captured: MailMessage[] = [];
    setMailTransportForTests({
      async sendMail(message) {
        captured.push(message);
      },
    });
    try {
      await withEnv(SMTP_ENV, async () => {
        const forgot = await request(app).post('/api/auth/forgot-password').send({ email: 'staff@medora.health' });
        expect(forgot.status).toBe(200);
        await waitForPendingMailDeliveries();
        const resetMail = mailTo(captured, 'staff@medora.health', /password reset/);
        expect(resetMail).toBeDefined();
        expect(resetMail!.text).toContain('/reset-password#token=');
        const rawToken = extractEmailToken(resetMail!, 'reset-password');
        const first = request(app).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'FirstReset@12345', confirmPassword: 'FirstReset@12345' });
        const second = request(app).post('/api/auth/reset-password').send({ token: rawToken, newPassword: 'SecondReset@12345', confirmPassword: 'SecondReset@12345' });
        const [resA, resB] = await Promise.all([first, second]);
        expect([resA.status, resB.status].sort()).toEqual([200, 400]);
        const winningPassword = resA.status === 200 ? 'FirstReset@12345' : 'SecondReset@12345';
        const losingPassword = resA.status === 200 ? 'SecondReset@12345' : 'FirstReset@12345';
        expect((await loginAs('staff@medora.health', winningPassword)).status).toBe(200);
        expect((await loginAs('staff@medora.health', losingPassword)).status).toBe(401);
        const [rows] = await pool.query<any[]>('SELECT used_at AS usedAt FROM password_reset_tokens WHERE token_hash = ?', [hashOpaqueValue(rawToken)]);
        expect(rows[0].usedAt).not.toBeNull();
      });
    } finally {
      setMailTransportForTests(null);
    }
  });

  test('password recovery responses are identical for known/unknown accounts and SMTP failures do not reveal secrets or account existence in logs', async () => {
    const secretToken = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const stderrChunks: string[] = [];
    const originalWrite = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderrChunks.push(String(chunk));
      return true;
    }) as typeof process.stderr.write;
    try {
      setMailTransportForTests({
        async sendMail(message) {
          if (message.to === 'staff@medora.health') {
            throw new Error(`SMTP 535 auth failed password=EmailSecret123! token=${secretToken} https://hms.example.org/reset#token=${secretToken}`);
          }
          return undefined;
        },
      });
      await withEnv(SMTP_ENV, async () => {
        const known = await request(app).post('/api/auth/forgot-password').send({ email: 'staff@medora.health' });
        const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@medora.health' });
        expect(known.status).toBe(200);
        expect(unknown.status).toBe(200);
        expect(known.body.data.message).toBe(unknown.body.data.message);
        await waitForPendingMailDeliveries();
      });
    } finally {
      process.stderr.write = originalWrite;
      setMailTransportForTests(null);
    }
    const logs = stderrChunks.join('');
    expect(logs).toContain('mail.password_reset_failed');
    expect(logs).not.toContain('EmailSecret123!');
    expect(logs).not.toContain(secretToken);
    expect(logs).not.toContain('staff@medora.health');
    expect(logs).not.toContain('nobody@medora.health');
  });
});
