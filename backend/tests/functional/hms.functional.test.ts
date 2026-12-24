import fs from 'fs';
import path from 'path';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../../src/app';
import { closePool, pool } from '../../src/config/db';
import { DOCTOR_PHOTO_DIR } from '../../src/config/uploads';
import { MAX_DOCTOR_PHOTO_BYTES } from '../../src/utils/doctorPhoto';
import { addDaysISO, todayISO } from '../../src/utils/schedule';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';

const app = createApp();
const CSRF_HEADER = { 'X-Requested-With': 'medora-web' };

let sequence = 0;
function suffix(): string {
  sequence += 1;
  return String(sequence).padStart(4, '0');
}

function auth(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function cookieHeader(res: request.Response): string {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  if (!raw || raw.length === 0) return '';
  return raw.map((cookie) => cookie.split(';')[0]).join('; ');
}

async function loginAs(email: string, password: string) {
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

async function createDepartment(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  return request(app)
    .post('/api/departments')
    .set(auth(token))
    .send({ name: `Clinical Unit ${n}`, code: `CU${n}`, description: 'Test department', location: 'Building T · Level 1', ...overrides });
}

async function createDoctor(token: string, departmentId: number, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  return request(app)
    .post('/api/doctors')
    .set(auth(token))
    .send({
      fullName: `Doctor ${n}`,
      licenseNumber: `LIC-${n}`,
      departmentId,
      specialization: 'General Practice',
      qualifications: 'MBBS, MD',
      email: `doctor.${n}@medora.health`,
      phone: '+86 25 5550 8000',
      availabilityStatus: 'available',
      joinedDate: '2021-06-15',
      ...overrides,
    });
}

async function createPatient(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  return request(app)
    .post('/api/patients')
    .set(auth(token))
    .send({
      fullName: `Patient ${n}`,
      dateOfBirth: '1991-04-12',
      gender: 'female',
      phone: `+86 138 0000 9${n.slice(-3)}`,
      email: `patient.${n}@example.com`,
      address: '15 Test Avenue, Xuanwu District, Nanjing',
      bloodGroup: 'O+',
      ...overrides,
    });
}

async function createCabin(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  return request(app)
    .post('/api/cabins')
    .set(auth(token))
    .send({
      cabinNumber: `CAB-T${n.slice(-3)}`,
      floor: 2,
      cabinType: 'general',
      dailyRate: '450.00',
      notes: 'Automated test cabin',
      ...overrides,
    });
}

async function createInvoice(token: string, patientId: number, items: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/invoices')
    .set(auth(token))
    .send({ patientId, dueDate: addDaysISO(todayISO(), 10), items, ...extra });
}

beforeAll(async () => {
  await ensureTestDatabase();
});

afterAll(async () => {
  await closePool();
  // Remove files uploaded by the isolated test run (never touches backend/uploads).
  fs.rmSync(DOCTOR_PHOTO_DIR, { recursive: true, force: true });
});

beforeEach(async () => {
  await resetTestData();
});

// =====================================================================
// Authentication, accounts and security
// =====================================================================

describe('Authentication and account security', () => {
  test('FT-01 registers a new account as pending, hashes the password and notifies administrators', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'New Nurse',
      email: 'newnurse@example.com',
      password: 'Nurse@12345',
      confirmPassword: 'Nurse@12345',
    });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({ fullName: 'New Nurse', email: 'newnurse@example.com', status: 'pending' });
    expect(res.body.data.passwordHash).toBeUndefined();

    const [rows] = await pool.query<any[]>('SELECT role, status, password_hash AS passwordHash FROM users WHERE email = ?', ['newnurse@example.com']);
    expect(rows[0].role).toBe('staff');
    expect(rows[0].status).toBe('pending');
    expect(rows[0].passwordHash).not.toBe('Nurse@12345');
    expect(rows[0].passwordHash).toMatch(/^\$2[aby]\$/);

    // A pending user cannot sign in before approval.
    const pendingLogin = await loginAs('newnurse@example.com', 'Nurse@12345');
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_PENDING');

    // Administrators receive a real notification about the registration.
    const token = await adminToken();
    const notifications = await request(app).get('/api/notifications').set(auth(token));
    expect(notifications.status).toBe(200);
    expect(notifications.body.meta.unreadCount).toBeGreaterThanOrEqual(1);
    expect(notifications.body.data.some((n: any) => n.type === 'account_request' && n.message.includes('newnurse@example.com'))).toBe(true);
  });

  test('FT-02 rejects weak registration input and duplicate email addresses', async () => {
    const weak = await request(app).post('/api/auth/register').send({
      fullName: 'Weak Password',
      email: 'weak@example.com',
      password: 'weak',
      confirmPassword: 'weak',
    });
    expect(weak.status).toBe(422);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    expect(weak.body.error.details.some((d: any) => d.field === 'password')).toBe(true);

    const privilege = await request(app).post('/api/auth/register').send({
      fullName: 'Would-be Admin',
      email: 'escalate@example.com',
      password: 'Strong@12345',
      confirmPassword: 'Strong@12345',
      role: 'admin',
    });
    expect(privilege.status).toBe(422);

    const first = await request(app).post('/api/auth/register').send({
      fullName: 'First Applicant',
      email: 'duplicate@example.com',
      password: 'Strong@12345',
      confirmPassword: 'Strong@12345',
    });
    expect(first.status).toBe(201);
    const second = await request(app).post('/api/auth/register').send({
      fullName: 'Second Applicant',
      email: 'duplicate@example.com',
      password: 'Strong@12345',
      confirmPassword: 'Strong@12345',
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('EMAIL_IN_USE');
  });

  test('FT-03 logs in with valid credentials, sets a secure refresh cookie and rejects invalid credentials', async () => {
    const success = await loginAs('admin@medora.health', TEST_PASSWORDS.admin);
    expect(success.status).toBe(200);
    expect(success.body.data.accessToken).toEqual(expect.any(String));
    expect(success.body.data.user).toMatchObject({ email: 'admin@medora.health', role: 'admin', status: 'active' });
    expect(JSON.stringify(success.body)).not.toMatch(/passwordHash|password_hash/);

    const rawCookie = (success.headers['set-cookie'] as unknown as string[])[0];
    expect(rawCookie).toContain('medora_refresh=');
    expect(rawCookie).toContain('HttpOnly');
    expect(rawCookie).toContain('SameSite=Strict');
    expect(rawCookie).toContain('Path=/api/auth');

    const wrongPassword = await loginAs('admin@medora.health', 'Wrong@12345');
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrongPassword.body.error.message).toBe('Invalid email address or password.');

    const unknownEmail = await loginAs('nobody@medora.health', 'Wrong@12345');
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body.error.message).toBe('Invalid email address or password.');
  });

  test('FT-04 rotates refresh tokens, rejects replayed refresh tokens and requires the CSRF header', async () => {
    const staffLogin = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    expect(staffLogin.status).toBe(200);
    const cookieOne = cookieHeader(staffLogin);

    const missingCsrf = await request(app).post('/api/auth/refresh').set('Cookie', cookieOne);
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_REJECTED');

    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', cookieOne).set(CSRF_HEADER);
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toEqual(expect.any(String));
    const cookieTwo = cookieHeader(refreshed);
    expect(cookieTwo).not.toBe(cookieOne);

    // Replaying the rotated (old) refresh token must fail.
    const replay = await request(app).post('/api/auth/refresh').set('Cookie', cookieOne).set(CSRF_HEADER);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REVOKED');

    // The new access token works and the rotated cookie remains valid.
    const me = await request(app).get('/api/auth/me').set(auth(refreshed.body.data.accessToken));
    expect(me.status).toBe(200);
    const refreshAgain = await request(app).post('/api/auth/refresh').set('Cookie', cookieTwo).set(CSRF_HEADER);
    expect(refreshAgain.status).toBe(200);
  });

  test('FT-04b concurrent refresh replay of the same cookie issues exactly one session', async () => {
    const login = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const cookie = cookieHeader(login);
    const [first, second] = await Promise.all([
      request(app).post('/api/auth/refresh').set('Cookie', cookie).set(CSRF_HEADER),
      request(app).post('/api/auth/refresh').set('Cookie', cookie).set(CSRF_HEADER),
    ]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);
    const rejected = first.status === 401 ? first : second;
    expect(rejected.body.error.code).toBe('REFRESH_TOKEN_REVOKED');
    const winner = first.status === 200 ? first : second;
    const rotated = cookieHeader(winner);
    expect(rotated).not.toBe(cookie);
    // The winning rotated cookie remains usable exactly once.
    const next = await request(app).post('/api/auth/refresh').set('Cookie', rotated).set(CSRF_HEADER);
    expect(next.status).toBe(200);
  });

  test('FT-05 protects routes with JWT and revokes access and refresh tokens on logout', async () => {
    const noToken = await request(app).get('/api/auth/me');
    expect(noToken.status).toBe(401);
    expect(noToken.body.error.code).toBe('AUTH_REQUIRED');

    const login = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const token = login.body.data.accessToken;
    const cookie = cookieHeader(login);
    expect((await request(app).get('/api/auth/me').set(auth(token))).status).toBe(200);

    const logoutNoCsrf = await request(app).post('/api/auth/logout').set(auth(token)).set('Cookie', cookie);
    expect(logoutNoCsrf.status).toBe(403);

    const logout = await request(app).post('/api/auth/logout').set(auth(token)).set('Cookie', cookie).set(CSRF_HEADER);
    expect(logout.status).toBe(204);

    const afterLogout = await request(app).get('/api/auth/me').set(auth(token));
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.error.code).toBe('TOKEN_REVOKED');

    const refreshAfterLogout = await request(app).post('/api/auth/refresh').set('Cookie', cookie).set(CSRF_HEADER);
    expect(refreshAfterLogout.status).toBe(401);
  });

  test('FT-06 enforces pending and rejected account restrictions', async () => {
    const pendingLogin = await loginAs('pending@medora.health', TEST_PASSWORDS.pending);
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.body.error.code).toBe('ACCOUNT_PENDING');

    const token = await adminToken();
    const reject = await request(app).post('/api/users/3/reject').set(auth(token));
    expect(reject.status).toBe(200);
    expect(reject.body.data.status).toBe('rejected');

    const rejectedLogin = await loginAs('pending@medora.health', TEST_PASSWORDS.pending);
    expect(rejectedLogin.status).toBe(403);
    expect(rejectedLogin.body.error.code).toBe('ACCOUNT_REJECTED');
  });

  test('FT-07 allows an administrator to approve a registration so the user can sign in', async () => {
    const staff = await staffToken();
    const forbidden = await request(app).post('/api/users/3/approve').set(auth(staff));
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('INSUFFICIENT_ROLE');

    const token = await adminToken();
    const approve = await request(app).post('/api/users/3/approve').set(auth(token));
    expect(approve.status).toBe(200);
    expect(approve.body.data.status).toBe('active');

    const login = await loginAs('pending@medora.health', TEST_PASSWORDS.pending);
    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe('staff');

    const notifications = await request(app).get('/api/notifications').set(auth(login.body.data.accessToken));
    expect(notifications.body.data.some((n: any) => n.title === 'Account approved')).toBe(true);

    const again = await request(app).post('/api/users/3/approve').set(auth(token));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('USER_NOT_PENDING');
  });

  test('FT-08 enforces server-side role-based access control for administrator endpoints', async () => {
    const staff = await staffToken();
    for (const path of ['/api/users', '/api/users/1', '/api/activity-logs']) {
      const res = await request(app).get(path).set(auth(staff));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('INSUFFICIENT_ROLE');
    }

    const admin = await adminToken();
    const users = await request(app).get('/api/users?limit=10').set(auth(admin));
    expect(users.status).toBe(200);
    expect(users.body.data.length).toBe(3);
    expect(JSON.stringify(users.body)).not.toMatch(/passwordHash|password_hash/);
    expect(users.body.meta.counts).toMatchObject({ pending: 1, active: 2 });

    const logs = await request(app).get('/api/activity-logs').set(auth(admin));
    expect(logs.status).toBe(200);
    expect(logs.body.data.some((entry: any) => entry.action === 'auth.login')).toBe(true);
  });

  test('FT-09 blocks an account, immediately invalidates existing tokens, protects self and unblocks safely', async () => {
    const admin = await adminToken();
    const created = await request(app).post('/api/users').set(auth(admin)).send({
      fullName: 'Avery Stone',
      email: 'avery.stone@medora.health',
      role: 'staff',
    });
    expect(created.status).toBe(201);
    expect(created.body.data.user.status).toBe('active');
    expect(created.body.data.temporaryPassword).toEqual(expect.any(String));
    const staffId = created.body.data.user.id;

    const staffLogin = await loginAs('avery.stone@medora.health', created.body.data.temporaryPassword);
    expect(staffLogin.status).toBe(200);
    const oldToken = staffLogin.body.data.accessToken;
    const oldCookie = cookieHeader(staffLogin);

    const blocked = await request(app).post(`/api/users/${staffId}/block`).set(auth(admin));
    expect(blocked.status).toBe(200);
    expect(blocked.body.data.status).toBe('blocked');

    // Previously issued JWT is refused on the very next request.
    const withOldToken = await request(app).get('/api/auth/me').set(auth(oldToken));
    expect(withOldToken.status).toBe(403);
    expect(withOldToken.body.error.code).toBe('ACCOUNT_BLOCKED');
    const refreshWhileBlocked = await request(app).post('/api/auth/refresh').set('Cookie', oldCookie).set(CSRF_HEADER);
    expect(refreshWhileBlocked.status).toBe(403);
    expect((await loginAs('avery.stone@medora.health', created.body.data.temporaryPassword)).status).toBe(403);

    const unblocked = await request(app).post(`/api/users/${staffId}/unblock`).set(auth(admin));
    expect(unblocked.status).toBe(200);
    // Regression: unblocking must not overwrite the original approval metadata.
    expect(unblocked.body.data.approvedBy).toBe(created.body.data.user.approvedBy);
    expect(unblocked.body.data.approvedAt).toBe(created.body.data.user.approvedAt);
    // Token version was incremented during blocking, so the old token stays invalid.
    expect((await request(app).get('/api/auth/me').set(auth(oldToken))).status).toBe(401);
    expect((await loginAs('avery.stone@medora.health', created.body.data.temporaryPassword)).status).toBe(200);

    const blockSelf = await request(app).post('/api/users/1/block').set(auth(admin));
    expect(blockSelf.status).toBe(409);
    expect(blockSelf.body.error.code).toBe('CANNOT_BLOCK_SELF');

    const demoteSelf = await request(app).put('/api/users/1').set(auth(admin)).send({
      fullName: 'Test Administrator',
      email: 'admin@medora.health',
      role: 'staff',
    });
    expect(demoteSelf.status).toBe(409);
    expect(demoteSelf.body.error.code).toBe('CANNOT_CHANGE_OWN_ROLE');
  });

  test('FT-10 updates own profile and invalidates every session after changing the password', async () => {
    const login = await loginAs('staff@medora.health', TEST_PASSWORDS.staff);
    const token = login.body.data.accessToken;

    // Ordinary profile fields update on the current email; changing email requires the dedicated verified workflow.
    const emailChangeRejected = await request(app).put('/api/profile').set(auth(token)).send({
      fullName: 'Marcus Chen-Updated',
      email: 'marcus.updated@medora.health',
    });
    expect(emailChangeRejected.status).toBe(409);
    expect(emailChangeRejected.body.error.code).toBe('EMAIL_CHANGE_REQUIRES_SEPARATE_FLOW');

    const updated = await request(app).put('/api/profile').set(auth(token)).send({
      fullName: 'Marcus Chen-Updated',
      email: 'staff@medora.health',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ fullName: 'Marcus Chen-Updated', email: 'staff@medora.health' });

    const wrongCurrent = await request(app).patch('/api/profile/password').set(auth(token)).send({
      currentPassword: 'NotMyPassword@1',
      newPassword: 'NewStaff@12345',
      confirmPassword: 'NewStaff@12345',
    });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

    const changed = await request(app).patch('/api/profile/password').set(auth(token)).send({
      currentPassword: TEST_PASSWORDS.staff,
      newPassword: 'NewStaff@12345',
      confirmPassword: 'NewStaff@12345',
    });
    expect(changed.status).toBe(200);

    expect((await request(app).get('/api/auth/me').set(auth(token))).status).toBe(401);
    expect((await loginAs('staff@medora.health', TEST_PASSWORDS.staff)).status).toBe(401);
    expect((await loginAs('staff@medora.health', 'NewStaff@12345')).status).toBe(200);
  });
});

// =====================================================================
// Departments and doctors
// =====================================================================

describe('Departments and doctors', () => {
  test('FT-11 supports department CRUD and refuses to delete departments in use', async () => {
    const token = await staffToken();
    const created = await createDepartment(token, { name: 'Cardiology', code: 'CARD' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ name: 'Cardiology', code: 'CARD', doctorCount: 0 });
    const deptId = created.body.data.id;

    const duplicate = await createDepartment(token, { name: 'Cardiac Sciences', code: 'CARD' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DEPARTMENT_CODE_IN_USE');

    const updated = await request(app).put(`/api/departments/${deptId}`).set(auth(token)).send({
      name: 'Cardiovascular Medicine',
      code: 'CARD',
      description: 'Updated description',
      location: 'Building A · Level 3',
      phone: '+86 25 5550 1199',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Cardiovascular Medicine');

    const search = await request(app).get('/api/departments?search=Cardiovascular').set(auth(token));
    expect(search.status).toBe(200);
    expect(search.body.data).toHaveLength(1);

    const disposable = await createDepartment(token);
    const removed = await request(app).delete(`/api/departments/${disposable.body.data.id}`).set(auth(token));
    expect(removed.status).toBe(204);

    const doctor = await createDoctor(token, deptId);
    expect(doctor.status).toBe(201);
    const inUse = await request(app).delete(`/api/departments/${deptId}`).set(auth(token));
    expect(inUse.status).toBe(409);
    expect(inUse.body.error.code).toBe('DEPARTMENT_IN_USE');
  });

  test('FT-12 creates doctors, blocks duplicate licenses, filters/sorts the list and updates availability', async () => {
    const token = await staffToken();
    const deptA = (await createDepartment(token, { name: 'Cardiology', code: 'CARD' })).body.data;
    const deptB = (await createDepartment(token, { name: 'Neurology', code: 'NEUR' })).body.data;

    const createdA = await createDoctor(token, deptA.id, {
      fullName: 'Aisha Rahman',
      licenseNumber: 'LIC-CARD-9001',
      specialization: 'Interventional Cardiology',
      email: 'aisha.test@medora.health',
    });
    expect(createdA.status).toBe(201);
    expect(createdA.body.data.doctorCode).toMatch(/^DOC-/);
    expect(createdA.body.data.isArchived).toBe(false);
    const doctorA = createdA.body.data;

    const duplicate = await createDoctor(token, deptB.id, { fullName: 'Duplicate License', licenseNumber: 'LIC-CARD-9001' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('LICENSE_IN_USE');

    const createdB = await createDoctor(token, deptB.id, {
      fullName: 'Mei-Ling Zhou',
      licenseNumber: 'LIC-NEUR-9002',
      specialization: 'Stroke Medicine',
      availabilityStatus: 'on_leave',
    });
    expect(createdB.status).toBe(201);

    const bySearch = await request(app).get('/api/doctors?search=Interventional').set(auth(token));
    expect(bySearch.status).toBe(200);
    expect(bySearch.body.meta.total).toBe(1);
    expect(bySearch.body.data[0].fullName).toBe('Aisha Rahman');

    const byDepartment = await request(app).get(`/api/doctors?departmentId=${deptB.id}`).set(auth(token));
    expect(byDepartment.body.meta.total).toBe(1);
    expect(byDepartment.body.data[0].licenseNumber).toBe('LIC-NEUR-9002');

    const byAvailability = await request(app).get('/api/doctors?availability=on_leave').set(auth(token));
    expect(byAvailability.body.meta.total).toBe(1);
    expect(byAvailability.body.meta.summary).toMatchObject({ total: 2, available: 1, onLeave: 1, archived: 0 });

    const paged = await request(app).get('/api/doctors?limit=1&page=2&sortBy=fullName&sortOrder=asc').set(auth(token));
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.data[0].fullName).toBe('Mei-Ling Zhou');
    expect(paged.body.meta).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    const updated = await request(app).put(`/api/doctors/${doctorA.id}`).set(auth(token)).send({
      fullName: 'Aisha Rahman-Smith',
      licenseNumber: 'LIC-CARD-9001',
      departmentId: deptA.id,
      specialization: 'Interventional Cardiology',
      qualifications: 'MBBS, MD, FACC',
      email: 'aisha.test@medora.health',
      phone: '+86 25 5550 2199',
      joinedDate: '2018-03-12',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.fullName).toBe('Aisha Rahman-Smith');

    const availability = await request(app).patch(`/api/doctors/${doctorA.id}/availability`).set(auth(token)).send({ availabilityStatus: 'on_leave' });
    expect(availability.status).toBe(200);
    expect(availability.body.data.availabilityStatus).toBe('on_leave');

    const detail = await request(app).get(`/api/doctors/${doctorA.id}`).set(auth(token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.stats).toMatchObject({ totalAppointments: 0, upcomingAppointments: 0, totalOperations: 0 });
  });

  test('FT-13 archives doctors safely, preserves history and allows restoration', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patient = (await createPatient(token)).body.data;

    const appointment = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: addDaysISO(todayISO(), 3),
      startTime: '09:00',
      reason: 'Pre-archival check',
    });
    expect(appointment.status).toBe(201);

    const blocked = await request(app).delete(`/api/doctors/${doctor.id}`).set(auth(token));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DOCTOR_HAS_ACTIVE_ASSIGNMENTS');

    const cancelled = await request(app).patch(`/api/appointments/${appointment.body.data.id}/status`).set(auth(token)).send({ status: 'cancelled' });
    expect(cancelled.status).toBe(200);

    const archived = await request(app).delete(`/api/doctors/${doctor.id}`).set(auth(token));
    expect(archived.status).toBe(204);

    const defaultList = await request(app).get('/api/doctors').set(auth(token));
    expect(defaultList.body.meta.total).toBe(0);
    const archivedList = await request(app).get('/api/doctors?includeArchived=true').set(auth(token));
    expect(archivedList.body.meta.total).toBe(1);
    expect(archivedList.body.data[0]).toMatchObject({ id: doctor.id, isArchived: true, availabilityStatus: 'unavailable' });

    const preserved = await request(app).get(`/api/doctors/${doctor.id}`).set(auth(token));
    expect(preserved.status).toBe(200);
    expect(preserved.body.data.totalAppointments).toBe(1);

    const restore = await request(app).patch(`/api/doctors/${doctor.id}/restore`).set(auth(token));
    expect(restore.status).toBe(200);
    expect(restore.body.data).toMatchObject({ isArchived: false, availabilityStatus: 'available' });
  });

  test('FT-13b uploads, validates, replaces, removes and persists doctor profile photos', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const jpeg = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: 180, g: 90, b: 70 } } }).jpeg().toBuffer();
    const webp = await sharp({ create: { width: 48, height: 64, channels: 4, background: { r: 40, g: 110, b: 180, alpha: 1 } } }).webp().toBuffer();

    const baseFields = {
      fullName: 'Portrait Doctor',
      licenseNumber: 'LIC-PHOTO-9001',
      departmentId: String(dept.id),
      specialization: 'Dermatology',
      qualifications: 'MBBS, MD (Dermatology)',
      email: 'portrait.doctor@medora.health',
      phone: '+86 25 5550 8123',
      joinedDate: '2022-02-02',
      availabilityStatus: 'available',
    };

    const postMultipart = async (fields: Record<string, string>, file?: { buffer: Buffer; filename: string; contentType: string }) => {
      let req = request(app).post('/api/doctors').set(auth(token));
      for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
      if (file) req = req.attach('photo', file.buffer, { filename: file.filename, contentType: file.contentType });
      return req;
    };

    const putMultipart = async (
      id: number,
      fields: Record<string, string>,
      file?: { buffer: Buffer; filename: string; contentType: string },
    ) => {
      let req = request(app).put(`/api/doctors/${id}`).set(auth(token));
      const { availabilityStatus: _availabilityStatus, ...updateFields } = fields;
      for (const [key, value] of Object.entries(updateFields)) req = req.field(key, value);
      if (file) req = req.attach('photo', file.buffer, { filename: file.filename, contentType: file.contentType });
      return req;
    };

    // JSON create without a photo still works and returns a null photo path (initials fallback).
    const plain = await createDoctor(token, dept.id);
    expect(plain.status).toBe(201);
    expect(plain.body.data.photoPath).toBeNull();

    // Multipart create with a PNG photo stores it under a unique server-generated name.
    const created = await postMultipart(baseFields, { buffer: png, filename: 'me.png', contentType: 'image/png' });
    expect(created.status).toBe(201);
    const doctor = created.body.data;
    expect(doctor.photoPath).toMatch(/^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.jpg$/);
    expect(doctor.photoPath).not.toContain('me.png');

    const served = await request(app).get(doctor.photoPath);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toMatch(/image\/jpeg/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    const servedMeta = await sharp(served.body as Buffer).metadata();
    expect(servedMeta.format).toBe('jpeg');
    expect(servedMeta.width).toBe(512);
    expect(servedMeta.height).toBe(512);

    // Invalid uploads are rejected and leave no orphaned files or doctor rows behind.
    const filesBeforeInvalid = fs.readdirSync(DOCTOR_PHOTO_DIR).sort();
    const badTypeFields = { ...baseFields, licenseNumber: 'LIC-PHOTO-9101' };
    const fakePng = await postMultipart(badTypeFields, { buffer: Buffer.from('this is not a png'), filename: 'fake.png', contentType: 'image/png' });
    expect(fakePng.status).toBe(422);
    expect(fakePng.body.error.code).toBe('INVALID_PHOTO_TYPE');

    const svg = await postMultipart(badTypeFields, {
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      filename: 'vector.svg',
      contentType: 'image/svg+xml',
    });
    expect(svg.status).toBe(422);
    expect(svg.body.error.code).toBe('INVALID_PHOTO_TYPE');

    const mimeMismatch = await postMultipart(badTypeFields, { buffer: png, filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(mimeMismatch.status).toBe(422);

    const tooBig = Buffer.alloc(MAX_DOCTOR_PHOTO_BYTES + 1, 0x44);
    tooBig[0] = 0xff;
    tooBig[1] = 0xd8;
    tooBig[2] = 0xff;
    const oversized = await postMultipart(badTypeFields, { buffer: tooBig, filename: 'huge.jpg', contentType: 'image/jpeg' });
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('FILE_TOO_LARGE');

    // A valid photo attached to invalid doctor data is discarded, not written to disk.
    const invalidData = await postMultipart({ ...baseFields, licenseNumber: 'X' }, { buffer: png, filename: 'ok.png', contentType: 'image/png' });
    expect(invalidData.status).toBe(422);
    expect(fs.readdirSync(DOCTOR_PHOTO_DIR).sort()).toEqual(filesBeforeInvalid);

    // Replacing a photo with a JPEG removes the previous managed file after commit.
    const replaced = await putMultipart(
      doctor.id,
      { ...baseFields, fullName: 'Portrait Doctor Updated' },
      { buffer: jpeg, filename: 'replacement.jpg', contentType: 'image/jpeg' },
    );
    expect(replaced.status).toBe(200);
    const replacementPath = replaced.body.data.photoPath as string;
    expect(replacementPath).toMatch(/^\/uploads\/doctors\/doctor-[0-9a-f-]{36}\.jpg$/);
    expect(replacementPath).not.toBe(doctor.photoPath);
    expect((await request(app).get(doctor.photoPath)).status).toBe(404);
    const replacedFile = await request(app).get(replacementPath);
    expect(replacedFile.status).toBe(200);
    expect(replacedFile.headers['content-type']).toMatch(/image\/jpeg/);

    // Updating other fields without a new file preserves the existing photo (JSON and multipart).
    const preservedJson = await request(app)
      .put(`/api/doctors/${doctor.id}`)
      .set(auth(token))
      .send({
        fullName: 'Portrait Doctor Updated',
        licenseNumber: 'LIC-PHOTO-9001',
        departmentId: dept.id,
        specialization: 'Dermatology',
        qualifications: 'MBBS, MD (Dermatology), FAAD',
        email: 'portrait.doctor@medora.health',
        phone: '+86 25 5550 8124',
        joinedDate: '2022-02-02',
      });
    expect(preservedJson.status).toBe(200);
    expect(preservedJson.body.data.photoPath).toBe(replacementPath);

    const preservedMultipart = await putMultipart(doctor.id, {
      ...baseFields,
      phone: '+86 25 5550 8125',
      removePhoto: 'false',
    });
    expect(preservedMultipart.status).toBe(200);
    expect(preservedMultipart.body.data.photoPath).toBe(replacementPath);

    // A failed update (duplicate license) discards its newly uploaded file and keeps the old photo.
    const otherDoctor = (await createDoctor(token, dept.id, { licenseNumber: 'LIC-PHOTO-9002' })).body.data;
    const beforeConflict = fs.readdirSync(DOCTOR_PHOTO_DIR).sort();
    const conflict = await putMultipart(
      doctor.id,
      { ...baseFields, licenseNumber: 'LIC-PHOTO-9002' },
      { buffer: webp, filename: 'conflict.webp', contentType: 'image/webp' },
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('LICENSE_IN_USE');
    expect(fs.readdirSync(DOCTOR_PHOTO_DIR).sort()).toEqual(beforeConflict);
    const afterConflict = await request(app).get(`/api/doctors/${doctor.id}`).set(auth(token));
    expect(afterConflict.body.data.photoPath).toBe(replacementPath);

    // A new app instance (server restart) serves the same persisted photo from disk and MySQL.
    const restartedApp = createApp();
    const reloaded = await request(restartedApp).get(`/api/doctors/${doctor.id}`).set(auth(token));
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.data.photoPath).toBe(replacementPath);
    expect((await request(restartedApp).get(replacementPath)).status).toBe(200);

    // Replacing with WebP works and removes the previous JPEG.
    const webpReplaced = await putMultipart(
      doctor.id,
      baseFields,
      { buffer: webp, filename: 'avatar.webp', contentType: 'image/webp' },
    );
    expect(webpReplaced.status).toBe(200);
    const webpPath = webpReplaced.body.data.photoPath as string;
    expect(webpPath).toMatch(/\.jpg$/);
    const webpServed = await request(app).get(webpPath);
    expect(webpServed.status).toBe(200);
    expect(webpServed.headers['content-type']).toMatch(/image\/jpeg/);

    // Archiving keeps the photo; editing an archived doctor (even with a photo) is blocked and leaves no orphan.
    const archived = await request(app).delete(`/api/doctors/${otherDoctor.id}`).set(auth(token));
    expect(archived.status).toBe(204);
    const beforeArchivedAttempt = fs.readdirSync(DOCTOR_PHOTO_DIR).sort();
    expect(beforeArchivedAttempt).toEqual([path.basename(webpPath)]);
    const archivedPhoto = await putMultipart(
      otherDoctor.id,
      { ...baseFields, licenseNumber: 'LIC-PHOTO-9002' },
      { buffer: png, filename: 'blocked.png', contentType: 'image/png' },
    );
    expect(archivedPhoto.status).toBe(409);
    expect(archivedPhoto.body.error.code).toBe('DOCTOR_ARCHIVED');
    expect(fs.readdirSync(DOCTOR_PHOTO_DIR).sort()).toEqual(beforeArchivedAttempt);
    const restoredOther = await request(app).patch(`/api/doctors/${otherDoctor.id}/restore`).set(auth(token));
    expect(restoredOther.status).toBe(200);

    // Removing the photo clears the DB column, deletes the managed file and falls back to initials.
    const removed = await request(app)
      .put(`/api/doctors/${doctor.id}`)
      .set(auth(token))
      .send({
        fullName: 'Portrait Doctor Updated',
        licenseNumber: 'LIC-PHOTO-9001',
        departmentId: dept.id,
        specialization: 'Dermatology',
        qualifications: 'MBBS, MD (Dermatology), FAAD',
        email: 'portrait.doctor@medora.health',
        phone: '+86 25 5550 8124',
        joinedDate: '2022-02-02',
        removePhoto: true,
      });
    expect(removed.status).toBe(200);
    expect(removed.body.data.photoPath).toBeNull();
    expect((await request(app).get(webpPath)).status).toBe(404);

    // Upload through multipart, then clear it with multipart removePhoto=true.
    const reuploaded = await putMultipart(doctor.id, baseFields, { buffer: png, filename: 'again.png', contentType: 'image/png' });
    expect(reuploaded.status).toBe(200);
    const reuploadedPath = reuploaded.body.data.photoPath as string;
    const removedMultipart = await putMultipart(doctor.id, { ...baseFields, removePhoto: 'true' });
    expect(removedMultipart.status).toBe(200);
    expect(removedMultipart.body.data.photoPath).toBeNull();
    expect(fs.existsSync(`${DOCTOR_PHOTO_DIR}/${reuploadedPath.split('/').pop()}`)).toBe(false);

    // An unauthenticated photo upload is rejected and writes nothing.
    const unauth = await request(app).post('/api/doctors').attach('photo', png, { filename: 'anon.png', contentType: 'image/png' });
    expect(unauth.status).toBe(401);
  });
});

// =====================================================================
// Patients
// =====================================================================

describe('Patients', () => {
  test('FT-14 registers, searches, filters and updates patients with unique generated IDs', async () => {
    const token = await staffToken();
    const first = await createPatient(token, { fullName: 'Maya Thompson', phone: '+86 138 0000 9101' });
    expect(first.status).toBe(201);
    expect(first.body.data.patientCode).toMatch(/^PT-\d{8}-[0-9A-F]{8}$/);
    expect(first.body.data.status).toBe('active');
    const second = await createPatient(token, { fullName: 'Maya Thompson Jr', phone: '+86 138 0000 9102' });
    expect(second.status).toBe(201);
    expect(second.body.data.patientCode).not.toBe(first.body.data.patientCode);

    const search = await request(app).get('/api/patients?search=Maya').set(auth(token));
    expect(search.status).toBe(200);
    expect(search.body.meta.total).toBe(2);

    const byCode = await request(app).get(`/api/patients?search=${first.body.data.patientCode}`).set(auth(token));
    expect(byCode.body.meta.total).toBe(1);

    const paged = await request(app).get('/api/patients?limit=1&page=1&sortBy=fullName&sortOrder=asc').set(auth(token));
    expect(paged.body.data).toHaveLength(1);
    expect(paged.body.data[0].fullName).toBe('Maya Thompson');
    expect(paged.body.meta.totalPages).toBe(2);

    const updated = await request(app).put(`/api/patients/${first.body.data.id}`).set(auth(token)).send({
      fullName: 'Maya Thompson',
      dateOfBirth: '1989-04-16',
      gender: 'female',
      phone: '+86 138 0000 9199',
      email: 'maya.updated@example.com',
      address: '20 Updated Road, Xuanwu District, Nanjing',
      bloodGroup: 'A+',
      emergencyContactName: 'Daniel Thompson',
      emergencyContactPhone: '+86 138 0000 9198',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ phone: '+86 138 0000 9199', bloodGroup: 'A+', emergencyContactName: 'Daniel Thompson' });
    expect(updated.body.data.appointments).toEqual([]);

    const futureBirth = await createPatient(token, { dateOfBirth: addDaysISO(todayISO(), 1) });
    expect(futureBirth.status).toBe(422);
  });

  test('FT-15 archives and restores patients only when no active clinical or financial records exist', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const cabin = (await createCabin(token)).body.data;
    const patient = (await createPatient(token, { fullName: 'Archive Candidate' })).body.data;

    const admission = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Observation for archive test',
    });
    expect(admission.status).toBe(201);

    const blockedByAdmission = await request(app).delete(`/api/patients/${patient.id}`).set(auth(token));
    expect(blockedByAdmission.status).toBe(409);
    expect(blockedByAdmission.body.error.code).toBe('PATIENT_HAS_ACTIVE_RECORDS');

    const discharged = await request(app).post(`/api/admissions/${admission.body.data.id}/discharge`).set(auth(token)).send({});
    expect(discharged.status).toBe(200);

    const invoice = await createInvoice(token, patient.id, [
      { category: 'additional_service', description: 'Follow-up consultation', quantity: 1, unitPrice: '120.00' },
    ]);
    expect(invoice.status).toBe(201);

    const blockedByInvoice = await request(app).delete(`/api/patients/${patient.id}`).set(auth(token));
    expect(blockedByInvoice.status).toBe(409);
    expect(blockedByInvoice.body.error.message).toMatch(/unpaid invoice/);

    const paid = await request(app).post(`/api/invoices/${invoice.body.data.id}/pay`).set(auth(token)).send({ paymentMethod: 'cash' });
    expect(paid.status).toBe(200);

    const archived = await request(app).delete(`/api/patients/${patient.id}`).set(auth(token));
    expect(archived.status).toBe(204);

    const defaultList = await request(app).get('/api/patients?search=Archive Candidate').set(auth(token));
    expect(defaultList.body.meta.total).toBe(0);
    const archivedList = await request(app).get('/api/patients?status=archived&search=Archive Candidate').set(auth(token));
    expect(archivedList.body.meta.total).toBe(1);
    expect(archivedList.body.data[0].status).toBe('archived');

    // Clinical history is retained after archiving.
    const detail = await request(app).get(`/api/patients/${patient.id}`).set(auth(token));
    expect(detail.body.data.admissions).toHaveLength(1);
    expect(detail.body.data.invoices).toHaveLength(1);

    const restored = await request(app).patch(`/api/patients/${patient.id}/restore`).set(auth(token));
    expect(restored.status).toBe(200);
    expect(restored.body.data.status).toBe('active');
  });
});

// =====================================================================
// Appointments
// =====================================================================

describe('Appointments', () => {
  test('FT-16 books appointments, prevents doctor/patient conflicts and unavailable-doctor bookings', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor1 = (await createDoctor(token, dept.id, { fullName: 'Doctor One' })).body.data;
    const doctor2 = (await createDoctor(token, dept.id, { fullName: 'Doctor Two', availabilityStatus: 'on_leave' })).body.data;
    const doctor3 = (await createDoctor(token, dept.id, { fullName: 'Doctor Three' })).body.data;
    const patient1 = (await createPatient(token, { fullName: 'Patient One' })).body.data;
    const patient2 = (await createPatient(token, { fullName: 'Patient Two' })).body.data;
    const day = addDaysISO(todayISO(), 3);

    const first = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: day,
      startTime: '10:00',
      durationMinutes: 30,
      reason: 'Initial consultation',
    });
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      appointmentCode: expect.stringMatching(/^APT-/),
      appointmentDate: day,
      startTime: '10:00:00',
      endTime: '10:30:00',
      status: 'scheduled',
      departmentId: dept.id,
    });

    const doctorClash = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient2.id,
      doctorId: doctor1.id,
      appointmentDate: day,
      startTime: '10:15',
      reason: 'Overlapping slot',
    });
    expect(doctorClash.status).toBe(409);
    expect(doctorClash.body.error.code).toBe('DOCTOR_SCHEDULE_CONFLICT');

    // Adjacent slot (10:30 start) does not overlap and is allowed.
    const adjacent = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient2.id,
      doctorId: doctor1.id,
      appointmentDate: day,
      startTime: '10:30',
      reason: 'Adjacent consultation',
    });
    expect(adjacent.status).toBe(201);

    // Same patient cannot be double-booked with another doctor at an overlapping time.
    const otherDay = addDaysISO(todayISO(), 4);
    const withDoctor3 = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor3.id,
      appointmentDate: otherDay,
      startTime: '09:00',
      reason: 'Second opinion',
    });
    expect(withDoctor3.status).toBe(201);
    const patientClash = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: otherDay,
      startTime: '09:15',
      reason: 'Clashing patient slot',
    });
    expect(patientClash.status).toBe(409);
    expect(patientClash.body.error.code).toBe('PATIENT_SCHEDULE_CONFLICT');

    const unavailable = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor2.id,
      appointmentDate: day,
      startTime: '14:00',
      reason: 'Unavailable doctor',
    });
    expect(unavailable.status).toBe(409);
    expect(unavailable.body.error.code).toBe('DOCTOR_UNAVAILABLE');

    const past = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: addDaysISO(todayISO(), -1),
      startTime: '09:00',
      reason: 'Past booking',
    });
    expect(past.status).toBe(422);

    const outsideHours = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient1.id,
      doctorId: doctor1.id,
      appointmentDate: addDaysISO(todayISO(), 5),
      startTime: '07:30',
      reason: 'Too early',
    });
    expect(outsideHours.status).toBe(422);
  });

  test('FT-17 reschedules appointments, enforces terminal statuses and filters the appointment list', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id, { fullName: 'Reschedule Doctor' })).body.data;
    const patient = (await createPatient(token, { fullName: 'Reschedule Patient' })).body.data;
    const patient2 = (await createPatient(token, { fullName: 'Second Patient' })).body.data;
    const day = addDaysISO(todayISO(), 3);

    const create = (patientId: number, startTime: string) =>
      request(app).post('/api/appointments').set(auth(token)).send({
        patientId,
        doctorId: doctor.id,
        appointmentDate: day,
        startTime,
        reason: 'Scheduling lifecycle test',
      });

    const appointment = (await create(patient.id, '09:00')).body.data;
    const blocker = (await create(patient2.id, '09:30')).body.data;

    // Rescheduling into the blocker's slot must fail.
    const conflict = await request(app).put(`/api/appointments/${appointment.id}`).set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: day,
      startTime: '09:30',
      durationMinutes: 30,
      reason: 'Conflicting reschedule',
    });
    expect(conflict.status).toBe(409);

    const rescheduled = await request(app).put(`/api/appointments/${appointment.id}`).set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: day,
      startTime: '11:00',
      durationMinutes: 45,
      reason: 'Rescheduled consultation',
    });
    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.data).toMatchObject({ startTime: '11:00:00', endTime: '11:45:00', reason: 'Rescheduled consultation' });

    const completed = await request(app).patch(`/api/appointments/${appointment.id}/status`).set(auth(token)).send({ status: 'completed' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('completed');

    const finalised = await request(app).patch(`/api/appointments/${appointment.id}/status`).set(auth(token)).send({ status: 'cancelled' });
    expect(finalised.status).toBe(409);
    expect(finalised.body.error.code).toBe('APPOINTMENT_FINALIZED');

    const editFinalised = await request(app).put(`/api/appointments/${appointment.id}`).set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: day,
      startTime: '12:00',
      durationMinutes: 30,
      reason: 'Should fail',
    });
    expect(editFinalised.status).toBe(409);

    const cancelled = await request(app).patch(`/api/appointments/${blocker.id}/status`).set(auth(token)).send({ status: 'cancelled' });
    expect(cancelled.status).toBe(200);

    const noShowSource = (await create(patient.id, '13:00')).body.data;
    const noShow = await request(app).patch(`/api/appointments/${noShowSource.id}/status`).set(auth(token)).send({ status: 'no_show' });
    expect(noShow.status).toBe(200);
    expect(noShow.body.data.status).toBe('no_show');

    const completedList = await request(app)
      .get(`/api/appointments?status=completed&doctorId=${doctor.id}&from=${day}&to=${day}`)
      .set(auth(token));
    expect(completedList.status).toBe(200);
    expect(completedList.body.meta.total).toBe(1);
    expect(completedList.body.meta.summary).toMatchObject({ completed: 1, cancelled: 1, noShow: 1 });
    expect(completedList.body.data[0].reason).toBe('Rescheduled consultation');
  });
});

// =====================================================================
// Cabins and admissions
// =====================================================================

describe('Cabins and admissions', () => {
  test('FT-18 validates cabin CRUD, maintenance status and safe deletion rules', async () => {
    const token = await staffToken();
    const created = await createCabin(token, { cabinNumber: 'CAB-901', floor: 4, dailyRate: '650.00' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ cabinNumber: 'CAB-901', floor: 4, status: 'available', dailyRate: '650.00', admissionCount: 0 });
    const cabinId = created.body.data.id;

    const duplicate = await createCabin(token, { cabinNumber: 'CAB-901' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CABIN_NUMBER_IN_USE');

    const filtered = await request(app).get('/api/cabins?cabinType=general&floor=4&search=CAB-901').set(auth(token));
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.meta.summary).toMatchObject({ total: 1, available: 1, occupied: 0, maintenance: 0 });
    // Regression: per-type totals must include every status count (previously stayed 0).
    expect(filtered.body.meta.summary.byType).toEqual([
      { cabinType: 'general', total: 1, available: 1, occupied: 0, maintenance: 0 },
      { cabinType: 'vip', total: 0, available: 0, occupied: 0, maintenance: 0 },
      { cabinType: 'icu', total: 0, available: 0, occupied: 0, maintenance: 0 },
    ]);

    // Regression: a second cabin in maintenance must be reflected in its type's total and breakdown.
    const second = await createCabin(token, { cabinNumber: 'CAB-902', floor: 4, cabinType: 'general' });
    expect(second.status).toBe(201);
    const placed = await request(app).patch(`/api/cabins/${second.body.data.id}/status`).set(auth(token)).send({ status: 'maintenance' });
    expect(placed.status).toBe(200);
    const summaryAfter = await request(app).get('/api/cabins?cabinType=general&floor=4').set(auth(token));
    expect(summaryAfter.body.meta.summary.byType[0]).toEqual({ cabinType: 'general', total: 2, available: 1, occupied: 0, maintenance: 1 });
    expect(summaryAfter.body.meta.summary).toMatchObject({ total: 2, available: 1, occupied: 0, maintenance: 1 });
    await request(app).delete(`/api/cabins/${second.body.data.id}`).set(auth(token));

    const updated = await request(app).put(`/api/cabins/${cabinId}`).set(auth(token)).send({
      cabinNumber: 'CAB-901',
      floor: 4,
      cabinType: 'vip',
      dailyRate: '720.50',
      notes: 'Upgraded to VIP',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ cabinType: 'vip', dailyRate: '720.50', notes: 'Upgraded to VIP' });

    const maintenance = await request(app).patch(`/api/cabins/${cabinId}/status`).set(auth(token)).send({ status: 'maintenance' });
    expect(maintenance.status).toBe(200);
    expect(maintenance.body.data.status).toBe('maintenance');

    const invalidManualStatus = await request(app).put(`/api/cabins/${cabinId}`).set(auth(token)).send({
      cabinNumber: 'CAB-901',
      floor: 4,
      cabinType: 'vip',
      dailyRate: '720.50',
      status: 'occupied',
    });
    expect(invalidManualStatus.status).toBe(422);

    const deleted = await request(app).delete(`/api/cabins/${cabinId}`).set(auth(token));
    expect(deleted.status).toBe(204);
    expect((await request(app).get(`/api/cabins/${cabinId}`).set(auth(token))).status).toBe(404);
  });

  test('FT-18b protects uninvoiced discharged stays from cabin rate/type/number edits', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patient = (await createPatient(token, { fullName: 'Cabin Billing Guard' })).body.data;
    const cabin = (await createCabin(token, { cabinNumber: 'CAB-950', dailyRate: '500.00' })).body.data;

    const admission = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Observation for billing guard',
    });
    expect(admission.status).toBe(201);
    const discharge = await request(app).post(`/api/admissions/${admission.body.data.id}/discharge`).set(auth(token)).send({});
    expect(discharge.status).toBe(200);

    const blockedRate = await request(app).put(`/api/cabins/${cabin.id}`).set(auth(token)).send({
      cabinNumber: 'CAB-950', floor: cabin.floor, cabinType: 'vip', dailyRate: '900.00', notes: 'Try to change billing details',
    });
    expect(blockedRate.status).toBe(409);
    expect(blockedRate.body.error.code).toBe('CABIN_HAS_UNBILLED_STAY');

    // Non-billing edits remain allowed before the invoice is issued.
    const noteOnly = await request(app).put(`/api/cabins/${cabin.id}`).set(auth(token)).send({
      cabinNumber: 'CAB-950', floor: cabin.floor, cabinType: 'general', dailyRate: '500.00', notes: 'Updated note only',
    });
    expect(noteOnly.status).toBe(200);
    expect(noteOnly.body.data.notes).toBe('Updated note only');

    const invoice = await createInvoice(token, patient.id, [], { admissionId: admission.body.data.id, includeCabinCharge: true });
    expect(invoice.status).toBe(201);
    expect(invoice.body.data.items[0]).toMatchObject({ category: 'cabin', unitPrice: '500.00' });

    // Once invoiced, cabin tariff can be changed without altering the issued invoice.
    const allowed = await request(app).put(`/api/cabins/${cabin.id}`).set(auth(token)).send({
      cabinNumber: 'CAB-950', floor: cabin.floor, cabinType: 'vip', dailyRate: '900.00', notes: 'New tariff for future stays',
    });
    expect(allowed.status).toBe(200);
    expect(allowed.body.data).toMatchObject({ cabinType: 'vip', dailyRate: '900.00' });
  });

  test('FT-19 admits a patient, updates cabin/patient status atomically and discharges to release the cabin', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patient = (await createPatient(token, { fullName: 'Admission Patient' })).body.data;
    const otherPatient = (await createPatient(token, { fullName: 'Other Patient' })).body.data;
    const cabin = (await createCabin(token)).body.data;
    const secondCabin = (await createCabin(token)).body.data;
    const expectedDate = addDaysISO(todayISO(), 4);

    const admission = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      expectedDischargeDate: expectedDate,
      admissionReason: 'Post-operative observation',
    });
    expect(admission.status).toBe(201);
    expect(admission.body.data).toMatchObject({
      admissionCode: expect.stringMatching(/^ADM-/),
      status: 'admitted',
      patientId: patient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      expectedDischargeDate: expectedDate,
    });

    const cabinAfter = await request(app).get(`/api/cabins/${cabin.id}`).set(auth(token));
    expect(cabinAfter.body.data.status).toBe('occupied');
    const patientAfter = await request(app).get(`/api/patients/${patient.id}`).set(auth(token));
    expect(patientAfter.body.data.status).toBe('admitted');

    const sameCabin = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: otherPatient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Double allocation attempt',
    });
    expect(sameCabin.status).toBe(409);
    expect(sameCabin.body.error.code).toBe('CABIN_OCCUPIED');

    const samePatient = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patient.id,
      cabinId: secondCabin.id,
      doctorId: doctor.id,
      admissionReason: 'Second stay attempt',
    });
    expect(samePatient.status).toBe(409);
    expect(samePatient.body.error.code).toBe('PATIENT_ALREADY_ADMITTED');

    // Updating or deleting an occupied cabin is refused.
    const editOccupied = await request(app).put(`/api/cabins/${cabin.id}`).set(auth(token)).send({
      cabinNumber: cabin.cabinNumber,
      floor: 2,
      cabinType: 'general',
      dailyRate: '999.00',
    });
    expect(editOccupied.status).toBe(409);
    expect(editOccupied.body.error.code).toBe('CABIN_OCCUPIED');

    const discharged = await request(app)
      .post(`/api/admissions/${admission.body.data.id}/discharge`)
      .set(auth(token))
      .send({});
    expect(discharged.status).toBe(200);
    expect(discharged.body.data).toMatchObject({ status: 'discharged' });
    expect(discharged.body.data).not.toHaveProperty('notes');
    expect(discharged.body.data).not.toHaveProperty('dischargeNotes');
    expect(discharged.body.data.dischargedAt).toEqual(expect.any(String));

    expect((await request(app).get(`/api/cabins/${cabin.id}`).set(auth(token))).body.data.status).toBe('available');
    expect((await request(app).get(`/api/patients/${patient.id}`).set(auth(token))).body.data.status).toBe('discharged');

    const dischargeAgain = await request(app).post(`/api/admissions/${admission.body.data.id}/discharge`).set(auth(token)).send({});
    expect(dischargeAgain.status).toBe(409);
    expect(dischargeAgain.body.error.code).toBe('ADMISSION_ALREADY_DISCHARGED');

    // Historical admission prevents hard deletion of the cabin.
    const deleteWithHistory = await request(app).delete(`/api/cabins/${cabin.id}`).set(auth(token));
    expect(deleteWithHistory.status).toBe(409);
    expect(deleteWithHistory.body.error.code).toBe('CABIN_HAS_HISTORY');

    const maintenanceCabin = (await createCabin(token, { status: 'maintenance' })).body.data;
    const maintenanceAttempt = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: otherPatient.id,
      cabinId: maintenanceCabin.id,
      doctorId: doctor.id,
      admissionReason: 'Maintenance room attempt',
    });
    expect(maintenanceAttempt.status).toBe(409);
    expect(maintenanceAttempt.body.error.code).toBe('CABIN_UNAVAILABLE');
  });

  test('FT-20 prevents double allocation of the same cabin under concurrent admission requests', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patientA = (await createPatient(token, { fullName: 'Concurrent Patient A' })).body.data;
    const patientB = (await createPatient(token, { fullName: 'Concurrent Patient B' })).body.data;
    const cabin = (await createCabin(token)).body.data;

    const payload = (patientId: number) => ({
      patientId,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Concurrent allocation test',
    });

    const [first, second] = await Promise.all([
      request(app).post('/api/admissions').set(auth(token)).send(payload(patientA.id)),
      request(app).post('/api/admissions').set(auth(token)).send(payload(patientB.id)),
    ]);

    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([201, 409]);
    const conflict = first.status === 409 ? first : second;
    expect(conflict.body.error.code).toBe('CABIN_OCCUPIED');

    const [activeRows] = await pool.query<any[]>("SELECT COUNT(*) AS total FROM admissions WHERE cabin_id = ? AND status = 'admitted'", [cabin.id]);
    expect(Number(activeRows[0].total)).toBe(1);
    const cabinAfter = await request(app).get(`/api/cabins/${cabin.id}`).set(auth(token));
    expect(cabinAfter.body.data.status).toBe('occupied');

    const admittedList = await request(app).get('/api/admissions?status=admitted').set(auth(token));
    expect(admittedList.body.meta.total).toBe(1);
  });
});

// =====================================================================
// Operations
// =====================================================================

describe('Operations', () => {
  test('FT-21 schedules operations, detects cross-module conflicts and supports edit/complete/cancel', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id, { fullName: 'Surgeon One' })).body.data;
    const patient = (await createPatient(token, { fullName: 'Surgical Patient' })).body.data;
    const day = addDaysISO(todayISO(), 4);

    const scheduled = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Laparoscopic appendectomy',
      operationDate: day,
      startTime: '09:00',
      durationMinutes: 60,
      cost: '2450.00',
    });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body.data).toMatchObject({
      operationCode: expect.stringMatching(/^OP-/),
      status: 'scheduled',
      startTime: '09:00:00',
      endTime: '10:00:00',
      cost: '2450.00',
    });
    const operation = scheduled.body.data;

    const overlapOperation = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Overlapping procedure',
      operationDate: day,
      startTime: '09:30',
      durationMinutes: 60,
      cost: '1000.00',
    });
    expect(overlapOperation.status).toBe(409);
    expect(overlapOperation.body.error.code).toBe('DOCTOR_SCHEDULE_CONFLICT');

    // Appointment booking at 09:45 must detect the scheduled operation.
    const clashWithOperation = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: day,
      startTime: '09:45',
      reason: 'Clashes with surgery',
    });
    expect(clashWithOperation.status).toBe(409);
    expect(clashWithOperation.body.error.code).toBe('DOCTOR_SCHEDULE_CONFLICT');

    // Adjacent appointment at 10:00 is allowed, and operations must respect it.
    const adjacentAppointment = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: day,
      startTime: '10:00',
      reason: 'Post-operative review slot',
    });
    expect(adjacentAppointment.status).toBe(201);

    const clashWithAppointment = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Conflicts with clinic appointment',
      operationDate: day,
      startTime: '10:15',
      durationMinutes: 60,
      cost: '900.00',
    });
    expect(clashWithAppointment.status).toBe(409);
    expect(clashWithAppointment.body.error.code).toBe('DOCTOR_SCHEDULE_CONFLICT');

    const edited = await request(app).put(`/api/operations/${operation.id}`).set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Laparoscopic appendectomy — revised',
      operationDate: day,
      startTime: '11:00',
      durationMinutes: 90,
      cost: '2600.00',
    });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ startTime: '11:00:00', endTime: '12:30:00', cost: '2600.00' });

    const completed = await request(app).patch(`/api/operations/${operation.id}/status`).set(auth(token)).send({ status: 'completed' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.status).toBe('completed');

    const cancelCompleted = await request(app).patch(`/api/operations/${operation.id}/status`).set(auth(token)).send({ status: 'cancelled' });
    expect(cancelCompleted.status).toBe(409);
    expect(cancelCompleted.body.error.code).toBe('OPERATION_FINALIZED');

    const second = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Diagnostic arthroscopy',
      operationDate: addDaysISO(todayISO(), 6),
      startTime: '08:00',
      durationMinutes: 45,
      cost: '1800.00',
    });
    expect(second.status).toBe(201);
    const cancelled = await request(app).patch(`/api/operations/${second.body.data.id}/status`).set(auth(token)).send({ status: 'cancelled' });
    expect(cancelled.status).toBe(200);

    const completedList = await request(app).get('/api/operations?status=completed&search=appendectomy').set(auth(token));
    expect(completedList.status).toBe(200);
    expect(completedList.body.meta.total).toBe(1);
    expect(completedList.body.meta.summary).toMatchObject({ completed: 1, cancelled: 1, completedValue: '2600.00' });
  });
});

// =====================================================================
// Billing
// =====================================================================

describe('Billing and invoices', () => {
  test('FT-22 generates exact automatic cabin/operation charges from a discharged admission and blocks duplicate billing', async () => {
    const token = await staffToken();
    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patient = (await createPatient(token, { fullName: 'Billing Patient' })).body.data;
    const cabin = (await createCabin(token, { dailyRate: '450.00' })).body.data;

    const admission = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patient.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Surgical admission for billing test',
    });
    expect(admission.status).toBe(201);

    // Make the stay start four days ago: discharge today → 5 inclusive billable days.
    await pool.query('UPDATE admissions SET admitted_at = DATE_SUB(NOW(), INTERVAL 4 DAY) WHERE id = ?', [admission.body.data.id]);

    const operation = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Laparoscopic cholecystectomy',
      operationDate: addDaysISO(todayISO(), 2),
      startTime: '08:00',
      durationMinutes: 60,
      cost: '1200.00',
    });
    expect(operation.status).toBe(201);
    const completed = await request(app).patch(`/api/operations/${operation.body.data.id}/status`).set(auth(token)).send({ status: 'completed' });
    expect(completed.status).toBe(200);
    // Place the completed operation two days ago, inside the admission stay window.
    await pool.query('UPDATE operations SET operation_date = DATE_SUB(CURDATE(), INTERVAL 2 DAY) WHERE id = ?', [operation.body.data.id]);

    const discharged = await request(app).post(`/api/admissions/${admission.body.data.id}/discharge`).set(auth(token)).send({});
    expect(discharged.status).toBe(200);

    const created = await createInvoice(
      token,
      patient.id,
      [{ category: 'additional_service', description: 'Take-home medication pack', quantity: 3, unitPrice: '0.10' }],
      { admissionId: admission.body.data.id, includeCabinCharge: true, includeOperationCharges: true, notes: 'Final inpatient invoice' },
    );
    expect(created.status).toBe(201);
    const invoice = created.body.data;

    // 5 × 450.00 = 2250.00; operation = 1200.00; 3 × 0.10 = 0.30 → 3450.30 exactly.
    expect(invoice.totalAmount).toBe('3450.30');
    expect(invoice.balanceDue).toBe('3450.30');
    expect(invoice.amountPaid).toBe('0.00');
    expect(invoice.status).toBe('unpaid');
    expect(invoice.items).toHaveLength(3);

    const cabinLine = invoice.items.find((item: any) => item.category === 'cabin');
    expect(cabinLine).toMatchObject({ quantity: 5, unitPrice: '450.00', lineTotal: '2250.00', sourceType: 'admission', sourceId: admission.body.data.id });
    expect(cabinLine.description).toContain(cabin.cabinNumber);
    const operationLine = invoice.items.find((item: any) => item.category === 'operation');
    expect(operationLine).toMatchObject({ quantity: 1, unitPrice: '1200.00', lineTotal: '1200.00', sourceType: 'operation', sourceId: operation.body.data.id });
    const manualLine = invoice.items.find((item: any) => item.category === 'additional_service');
    expect(manualLine).toMatchObject({ quantity: 3, unitPrice: '0.10', lineTotal: '0.30', sourceType: 'manual' });

    // Duplicate invoice for the same admission is prevented.
    const duplicate = await createInvoice(token, patient.id, [], { admissionId: admission.body.data.id });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ADMISSION_ALREADY_INVOICED');

    // Negative charges are rejected by validation.
    const negative = await createInvoice(token, patient.id, [
      { category: 'additional_service', description: 'Invalid credit', quantity: 1, unitPrice: '-50.00' },
    ]);
    expect(negative.status).toBe(422);

    // Empty invoices and zero-value invoices are rejected.
    const empty = await createInvoice(token, patient.id, []);
    expect(empty.status).toBe(422);
    const zero = await createInvoice(token, patient.id, [
      { category: 'additional_service', description: 'Free service', quantity: 1, unitPrice: '0.00' },
    ]);
    expect(zero.status).toBe(422);
  });

  test('FT-23 edits unpaid invoices, records payment, protects paid invoices and exposes payment history', async () => {
    const token = await staffToken();
    const patient = (await createPatient(token, { fullName: 'Invoice Patient' })).body.data;

    const created = await createInvoice(token, patient.id, [
      { category: 'additional_service', description: 'Consultation', quantity: 1, unitPrice: '100.00' },
      { category: 'additional_service', description: 'Dressing', quantity: 2, unitPrice: '50.50' },
    ]);
    expect(created.status).toBe(201);
    expect(created.body.data.totalAmount).toBe('201.00');
    const invoiceId = created.body.data.id;

    const updated = await request(app).put(`/api/invoices/${invoiceId}`).set(auth(token)).send({
      dueDate: addDaysISO(todayISO(), 14),
      notes: 'Revised after review',
      items: [
        { category: 'additional_service', description: 'Extended consultation', quantity: 2, unitPrice: '150.00' },
        { category: 'additional_service', description: 'Wound care', quantity: 1, unitPrice: '25.25' },
      ],
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({ totalAmount: '325.25', notes: 'Revised after review', amountPaid: '0.00' });
    expect(updated.body.data.items).toHaveLength(2);

    const paid = await request(app).post(`/api/invoices/${invoiceId}/pay`).set(auth(token)).send({
      paymentMethod: 'card',
      reference: 'CARD-TEST-001',
    });
    expect(paid.status).toBe(200);
    expect(paid.body.data).toMatchObject({ status: 'paid', totalAmount: '325.25', amountPaid: '325.25', balanceDue: '0.00' });
    expect(paid.body.data.payments).toHaveLength(1);
    expect(paid.body.data.payments[0]).toMatchObject({ amount: '325.25', paymentMethod: 'card', reference: 'CARD-TEST-001' });
    expect(paid.body.data.paidAt).toEqual(expect.any(String));

    const payAgain = await request(app).post(`/api/invoices/${invoiceId}/pay`).set(auth(token)).send({ paymentMethod: 'cash' });
    expect(payAgain.status).toBe(409);
    expect(payAgain.body.error.code).toBe('INVOICE_ALREADY_PAID');

    const editPaid = await request(app).put(`/api/invoices/${invoiceId}`).set(auth(token)).send({
      dueDate: addDaysISO(todayISO(), 14),
      items: [{ category: 'additional_service', description: 'Should not change', quantity: 1, unitPrice: '1.00' }],
    });
    expect(editPaid.status).toBe(409);
    expect(editPaid.body.error.code).toBe('INVOICE_PAID_NOT_EDITABLE');

    const deletePaid = await request(app).delete(`/api/invoices/${invoiceId}`).set(auth(token));
    expect(deletePaid.status).toBe(409);
    expect(deletePaid.body.error.code).toBe('INVOICE_PAID_CANNOT_DELETE');

    const payments = await request(app).get('/api/invoices/payments?search=CARD-TEST-001').set(auth(token));
    expect(payments.status).toBe(200);
    expect(payments.body.meta.total).toBe(1);
    expect(payments.body.meta.totalCollected).toBe('325.25');
    expect(payments.body.data[0]).toMatchObject({ invoiceId, invoiceNumber: paid.body.data.invoiceNumber, paymentMethod: 'card' });

    // Create a second unpaid invoice, check summaries/filters and delete it.
    const unpaidCreated = await createInvoice(token, patient.id, [
      { category: 'additional_service', description: 'Physiotherapy', quantity: 1, unitPrice: '80.00' },
    ]);
    const unpaidId = unpaidCreated.body.data.id;
    await pool.query('UPDATE invoices SET issued_date = DATE_SUB(CURDATE(), INTERVAL 5 DAY), due_date = DATE_SUB(CURDATE(), INTERVAL 1 DAY) WHERE id = ?', [unpaidId]);

    const unpaidList = await request(app).get('/api/invoices?status=unpaid').set(auth(token));
    expect(unpaidList.body.meta.total).toBe(1);
    expect(unpaidList.body.meta.summary).toMatchObject({
      totalInvoices: 2,
      totalBilled: '405.25',
      totalCollected: '325.25',
      totalOutstanding: '80.00',
      unpaidCount: 1,
      overdueCount: 1,
    });

    const overdueList = await request(app).get('/api/invoices?status=overdue').set(auth(token));
    expect(overdueList.body.meta.total).toBe(1);

    const paidList = await request(app).get('/api/invoices?status=paid').set(auth(token));
    expect(paidList.body.meta.total).toBe(1);

    const removed = await request(app).delete(`/api/invoices/${unpaidId}`).set(auth(token));
    expect(removed.status).toBe(204);
    expect((await request(app).get(`/api/invoices/${unpaidId}`).set(auth(token))).status).toBe(404);
  });
});

// =====================================================================
// Dashboard, audit, notifications, search and error handling
// =====================================================================

describe('Dashboard, audit and platform behaviour', () => {
  test('FT-24 returns zeroed metrics on an empty database and live-updates dashboard aggregates after operations', async () => {
    const token = await adminToken();

    const empty = await request(app).get('/api/dashboard?range=30d').set(auth(token));
    expect(empty.status).toBe(200);
    expect(empty.body.data.range.days).toBe(30);
    expect(empty.body.data.charts.patientRegistrations).toHaveLength(30);
    expect(empty.body.data.charts.patientRegistrations.every((point: any) => point.count === 0)).toBe(true);
    expect(empty.body.data.metrics).toMatchObject({
      totalPatients: 0,
      totalDoctors: 0,
      todaysAppointments: 0,
      admittedPatients: 0,
      availableCabins: 0,
      occupiedCabins: 0,
      upcomingOperations: 0,
      outstandingPayments: '0.00',
      collectedRevenue: '0.00',
    });
    expect(empty.body.data.todayAppointments).toEqual([]);
    expect(empty.body.data.upcomingOperations).toEqual([]);
    expect(empty.body.data.recentAdmissions).toEqual([]);
    expect(empty.body.data.cabins).toEqual([]);
    expect(empty.body.data.recentActivity.length).toBeGreaterThan(0); // the admin login itself is a real event

    const dept = (await createDepartment(token)).body.data;
    const doctor = (await createDoctor(token, dept.id)).body.data;
    const patientOne = (await createPatient(token, { fullName: 'Dashboard Patient One' })).body.data;
    const patientTwo = (await createPatient(token, { fullName: 'Dashboard Patient Two' })).body.data;
    const cabin = (await createCabin(token, { dailyRate: '500.00' })).body.data;

    const appointment = await request(app).post('/api/appointments').set(auth(token)).send({
      patientId: patientOne.id,
      doctorId: doctor.id,
      appointmentDate: addDaysISO(todayISO(), 1),
      startTime: '09:00',
      reason: 'Dashboard live metric test',
    });
    expect(appointment.status).toBe(201);
    await pool.query('UPDATE appointments SET appointment_date = CURDATE() WHERE id = ?', [appointment.body.data.id]);

    const admission = await request(app).post('/api/admissions').set(auth(token)).send({
      patientId: patientOne.id,
      cabinId: cabin.id,
      doctorId: doctor.id,
      admissionReason: 'Dashboard live metric test',
    });
    expect(admission.status).toBe(201);

    const operation = await request(app).post('/api/operations').set(auth(token)).send({
      patientId: patientTwo.id,
      doctorId: doctor.id,
      operationName: 'Dashboard metric procedure',
      operationDate: addDaysISO(todayISO(), 2),
      startTime: '08:00',
      durationMinutes: 60,
      cost: '1500.00',
    });
    expect(operation.status).toBe(201);

    const paidInvoice = await createInvoice(token, patientTwo.id, [
      { category: 'additional_service', description: 'Dashboard consultation', quantity: 1, unitPrice: '250.50' },
    ]);
    expect(paidInvoice.status).toBe(201);
    expect((await request(app).post(`/api/invoices/${paidInvoice.body.data.id}/pay`).set(auth(token)).send({ paymentMethod: 'cash' })).status).toBe(200);

    const outstandingInvoice = await createInvoice(token, patientTwo.id, [
      { category: 'additional_service', description: 'Outstanding service', quantity: 1, unitPrice: '100.00' },
    ]);
    expect(outstandingInvoice.status).toBe(201);

    const live = await request(app).get('/api/dashboard?range=30d').set(auth(token));
    expect(live.status).toBe(200);
    expect(live.body.data.metrics).toMatchObject({
      totalPatients: 2,
      totalDoctors: 1,
      todaysAppointments: 1,
      admittedPatients: 1,
      availableCabins: 0,
      occupiedCabins: 1,
      upcomingOperations: 1,
      outstandingPayments: '100.00',
      collectedRevenue: '250.50',
    });
    expect(live.body.data.todayAppointments).toHaveLength(1);
    expect(live.body.data.todayAppointments[0].patientName).toBe('Dashboard Patient One');
    expect(live.body.data.upcomingOperations).toHaveLength(1);
    expect(live.body.data.recentAdmissions).toHaveLength(1);
    expect(live.body.data.cabins).toHaveLength(1);
    expect(live.body.data.charts.patientRegistrations.at(-1).count).toBe(2);
    expect(live.body.data.charts.revenue.at(-1).collected).toBe('250.50');
    expect(live.body.data.charts.cabinOccupancy.find((row: any) => row.cabinType === 'general')).toMatchObject({ total: 1, occupied: 1 });
    expect(live.body.data.recentActivity.some((entry: any) => entry.action === 'invoice.paid')).toBe(true);

    const weekly = await request(app).get('/api/dashboard?range=7d').set(auth(token));
    expect(weekly.body.data.range.days).toBe(7);
    expect(weekly.body.data.charts.patientRegistrations).toHaveLength(7);
    const invalidRange = await request(app).get(`/api/dashboard?from=${addDaysISO(todayISO(), 5)}&to=${todayISO()}`).set(auth(token));
    expect(invalidRange.status).toBe(422);
  });

  test('FT-25 records an audit trail and supports administrator search and filtering', async () => {
    const token = await adminToken();
    const dept = (await createDepartment(token, { name: 'Audit Department', code: 'AUD1' })).body.data;
    const doctor = (await createDoctor(token, dept.id, { fullName: 'Audit Doctor' })).body.data;
    const patient = (await createPatient(token, { fullName: 'Audit Patient' })).body.data;

    const doctorLogs = await request(app).get('/api/activity-logs?action=doctor.created').set(auth(token));
    expect(doctorLogs.status).toBe(200);
    expect(doctorLogs.body.meta.total).toBe(1);
    expect(doctorLogs.body.data[0]).toMatchObject({
      action: 'doctor.created',
      resourceType: 'doctor',
      resourceId: String(doctor.id),
      userName: 'Test Administrator',
    });
    expect(doctorLogs.body.data[0].description).toContain('Audit Doctor');
    expect(doctorLogs.body.meta.facets.actions).toEqual(expect.arrayContaining(['auth.login', 'department.created', 'doctor.created', 'patient.created']));

    const patientLogs = await request(app).get('/api/activity-logs?search=Audit Patient').set(auth(token));
    expect(patientLogs.body.meta.total).toBe(1);
    expect(patientLogs.body.data[0]).toMatchObject({ action: 'patient.created', resourceId: String(patient.id) });
    expect(patientLogs.body.data[0].ipAddress).toEqual(expect.any(String));

    const today = todayISO();
    const range = await request(app).get(`/api/activity-logs?from=${today}&to=${today}&resourceType=doctor`).set(auth(token));
    expect(range.status).toBe(200);
    expect(range.body.data.length).toBeGreaterThanOrEqual(1);

    const missingResource = await request(app).get('/api/activity-logs?action=does.not.exist').set(auth(token));
    expect(missingResource.body.meta.total).toBe(0);
    expect(missingResource.body.data).toEqual([]);
  });

  test('FT-26 generates real notifications, supports read state and powers global search', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const patient = (await createPatient(staff, { fullName: 'Searchable Patient' })).body.data;
    const dept = (await createDepartment(staff, { name: 'Search Department', code: 'SRCH' })).body.data;
    const doctor = (await createDoctor(staff, dept.id, { fullName: 'Searchable Doctor', specialization: 'Precision Diagnostics' })).body.data;
    const invoice = await createInvoice(staff, patient.id, [
      { category: 'additional_service', description: 'Searchable consultation', quantity: 1, unitPrice: '60.00' },
    ]);
    expect(invoice.status).toBe(201);

    // Admin receives notifications triggered by staff actions.
    const notifications = await request(app).get('/api/notifications?limit=20').set(auth(admin));
    expect(notifications.status).toBe(200);
    const unreadBefore = notifications.body.meta.unreadCount;
    expect(unreadBefore).toBeGreaterThanOrEqual(3);
    const titles = notifications.body.data.map((n: any) => n.title);
    expect(titles).toEqual(expect.arrayContaining(['New patient registered', 'New doctor added', 'Invoice issued']));
    expect(notifications.body.data.some((n: any) => n.message.includes('Searchable Patient'))).toBe(true);

    const firstUnread = notifications.body.data.find((n: any) => !n.isRead);
    const readOne = await request(app).patch(`/api/notifications/${firstUnread.id}/read`).set(auth(admin));
    expect(readOne.status).toBe(200);
    expect(readOne.body.data.isRead).toBe(true);
    // Regression: marking an already-read notification again stays idempotent (no 404).
    const readAgain = await request(app).patch(`/api/notifications/${firstUnread.id}/read`).set(auth(admin));
    expect(readAgain.status).toBe(200);
    expect(readAgain.body.data.isRead).toBe(true);

    // A staff member cannot mark someone else's notification.
    const forbiddenRead = await request(app).patch(`/api/notifications/${firstUnread.id}/read`).set(auth(staff));
    expect(forbiddenRead.status).toBe(404);

    const readAll = await request(app).post('/api/notifications/read-all').set(auth(admin));
    expect(readAll.status).toBe(200);
    expect(readAll.body.data.updated).toBeGreaterThanOrEqual(0);
    const afterReadAll = await request(app).get('/api/notifications').set(auth(admin));
    expect(afterReadAll.body.meta.unreadCount).toBe(0);

    // Global search across modules.
    const patientSearch = await request(app).get('/api/search?q=Searchable Patient').set(auth(admin));
    expect(patientSearch.status).toBe(200);
    expect(patientSearch.body.data.patients[0]).toMatchObject({ title: 'Searchable Patient', link: `/patients/${patient.id}` });

    const doctorSearch = await request(app).get('/api/search?q=Precision Diagnostics').set(auth(admin));
    expect(doctorSearch.body.data.doctors[0]).toMatchObject({ title: 'Dr. Searchable Doctor', link: `/doctors/${doctor.id}` });

    const invoiceSearch = await request(app).get(`/api/search?q=${invoice.body.data.invoiceNumber}`).set(auth(admin));
    expect(invoiceSearch.body.data.invoices[0]).toMatchObject({ title: invoice.body.data.invoiceNumber, link: `/billing?invoice=${invoice.body.data.id}` });

    const emptySearch = await request(app).get('/api/search?q=').set(auth(admin));
    expect(emptySearch.status).toBe(422);
  });

  test('FT-27 handles unknown routes, malformed JSON and invalid identifiers with consistent errors', async () => {
    const token = await adminToken();

    const unknown = await request(app).get('/api/unknown-route');
    expect(unknown.status).toBe(404);
    expect(unknown.body).toMatchObject({ success: false, error: { code: 'ROUTE_NOT_FOUND' } });

    const malformed = await request(app)
      .post('/api/patients')
      .set(auth(token))
      .set('Content-Type', 'application/json')
      .send('{"fullName": "Broken"');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toMatchObject({ success: false, error: { code: 'INVALID_JSON' } });

    const badId = await request(app).get('/api/patients/not-a-number').set(auth(token));
    expect(badId.status).toBe(400);
    expect(badId.body.error.code).toBe('INVALID_IDENTIFIER');

    const missing = await request(app).get('/api/patients/999999').set(auth(token));
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    const invalidQuery = await request(app).get('/api/patients?limit=5000').set(auth(token));
    expect(invalidQuery.status).toBe(422);
    expect(invalidQuery.body.error.code).toBe('VALIDATION_ERROR');
  });
});
