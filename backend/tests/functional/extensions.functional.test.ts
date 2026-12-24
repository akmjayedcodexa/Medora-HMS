import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '../../src/app';
import { closePool } from '../../src/config/db';
import { DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR } from '../../src/config/uploads';
import { addDaysISO, todayISO } from '../../src/utils/schedule';
import { MAX_PROFILE_PHOTO_BYTES } from '../../src/utils/profilePhoto';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const CSRF_HEADER = { 'X-Requested-With': 'medora-web' };

let sequence = 0;
function suffix(): string {
  sequence += 1;
  return String(sequence).padStart(4, '0');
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
    .send({ name: `Extension Unit ${n}`, code: `EX${n}`, description: 'Test department', location: 'Building T · Level 1', ...overrides });
}

async function createDoctor(token: string, departmentId: number, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  return request(app)
    .post('/api/doctors')
    .set(auth(token))
    .send({
      fullName: `Doctor ${n}`,
      licenseNumber: `LIC-EX-${n}`,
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
    .send({ cabinNumber: `EXC-${n}`, floor: 2, cabinType: 'general', dailyRate: '450.00', notes: 'Test cabin', ...overrides });
}

async function createAppointment(token: string, patientId: number, doctorId: number, overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/appointments')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      appointmentDate: addDaysISO(todayISO(), 2),
      startTime: '09:00',
      durationMinutes: 30,
      reason: 'Extension test consultation',
      ...overrides,
    });
}

async function createAdmission(token: string, patientId: number, cabinId: number, doctorId: number) {
  return request(app)
    .post('/api/admissions')
    .set(auth(token))
    .send({ patientId, cabinId, doctorId, admissionReason: 'Extension test admission' });
}

async function createOperation(token: string, patientId: number, doctorId: number, overrides: Record<string, unknown> = {}) {
  return request(app)
    .post('/api/operations')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      operationName: 'Extension test procedure',
      operationDate: addDaysISO(todayISO(), 2),
      startTime: '10:00',
      durationMinutes: 60,
      cost: '1000.00',
      notes: 'Test operation',
      ...overrides,
    });
}

function photoFileExists(uploadDir: string, photoPath: string): boolean {
  return fs.existsSync(path.join(uploadDir, path.basename(photoPath)));
}

function patientForm(patient: any, overrides: Record<string, unknown> = {}) {
  return {
    fullName: patient.fullName,
    dateOfBirth: patient.dateOfBirth,
    gender: patient.gender,
    phone: patient.phone,
    email: patient.email,
    address: patient.address,
    bloodGroup: patient.bloodGroup,
    ...overrides,
  };
}

beforeAll(async () => {
  await ensureTestDatabase();
  for (const dir of [DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR]) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

afterAll(async () => {
  await closePool();
  for (const dir of [DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR]) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

beforeEach(async () => {
  await resetTestData();
});

describe('Universal profile photos', () => {
  test('staff photo upload, replacement, validation, removal and access control', async () => {
    const admin = await adminToken();
    const staff = await staffToken();

    // Admin edits an existing staff account and attaches a profile photo.
    const uploaded = await request(app)
      .put('/api/users/2')
      .set(auth(admin))
      .field('fullName', 'Test Staff Member')
      .field('email', 'staff@medora.health')
      .field('role', 'staff')
      .attach('photo', PNG, { filename: 'avatar.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);
    const firstPhoto: string = uploaded.body.data.photoPath;
    expect(firstPhoto).toMatch(/^\/uploads\/users\/user-[0-9a-f-]{36}\.jpg$/);
    expect(photoFileExists(USER_PHOTO_DIR, firstPhoto)).toBe(true);

    // Authenticated, access-controlled photo endpoint (self or admin).
    const selfPhoto = await request(app).get('/api/users/2/photo').set(auth(staff));
    expect(selfPhoto.status).toBe(200);
    expect(selfPhoto.headers['content-type']).toMatch(/image\/jpeg/);
    expect(selfPhoto.headers['cache-control']).toMatch(/private/);
    expect(selfPhoto.headers['cache-control']).toMatch(/no-store/);
    expect(selfPhoto.headers['x-content-type-options']).toBe('nosniff');
    expect((await request(app).get('/api/users/2/photo').set(auth(admin))).status).toBe(200);

    const other = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Other Staff', email: 'other.staff@medora.health', role: 'staff', password: 'Other@12345' });
    expect(other.status).toBe(201);
    const otherLogin = await loginAs('other.staff@medora.health', 'Other@12345');
    const otherToken = otherLogin.body.data.accessToken as string;
    expect((await request(app).get('/api/users/2/photo').set(auth(otherToken))).status).toBe(403);
    expect((await request(app).put('/api/users/2').set(auth(staff)).send({ fullName: 'Test Staff Member', email: 'staff@medora.health', role: 'staff' })).status).toBe(403);

    // Replace photo: unique new file, previous file removed.
    const replaced = await request(app)
      .put('/api/users/2')
      .set(auth(admin))
      .field('fullName', 'Test Staff Member')
      .field('email', 'staff@medora.health')
      .field('role', 'staff')
      .attach('photo', PNG, { filename: 'avatar2.png', contentType: 'image/png' });
    expect(replaced.status).toBe(200);
    const secondPhoto: string = replaced.body.data.photoPath;
    expect(secondPhoto).not.toBe(firstPhoto);
    expect(photoFileExists(USER_PHOTO_DIR, secondPhoto)).toBe(true);
    expect(photoFileExists(USER_PHOTO_DIR, firstPhoto)).toBe(false);

    // Spoofed content and oversized payload are rejected.
    const spoofed = await request(app)
      .put('/api/users/2')
      .set(auth(admin))
      .field('fullName', 'Test Staff Member')
      .field('email', 'staff@medora.health')
      .field('role', 'staff')
      .attach('photo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), { filename: 'fake.png', contentType: 'image/png' });
    expect(spoofed.status).toBe(422);
    expect(spoofed.body.error.code).toBe('INVALID_PHOTO_TYPE');
    const oversized = await request(app)
      .put('/api/users/2')
      .set(auth(admin))
      .field('fullName', 'Test Staff Member')
      .field('email', 'staff@medora.health')
      .field('role', 'staff')
      .attach('photo', Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 1), { filename: 'huge.png', contentType: 'image/png' });
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('FILE_TOO_LARGE');

    // Explicit removal clears DB reference, deletes managed file and makes photo endpoint 404.
    const removed = await request(app)
      .put('/api/users/2')
      .set(auth(admin))
      .field('fullName', 'Test Staff Member')
      .field('email', 'staff@medora.health')
      .field('role', 'staff')
      .field('removePhoto', 'true');
    expect(removed.status).toBe(200);
    expect(removed.body.data.photoPath).toBeNull();
    expect(photoFileExists(USER_PHOTO_DIR, secondPhoto)).toBe(false);
    expect((await request(app).get('/api/users/2/photo').set(auth(admin))).status).toBe(404);
    expect((await request(app).get(`/uploads/users/${path.basename(secondPhoto)}`)).status).toBe(404);

    // Self-service profile photo upload and removal.
    const ownUpload = await request(app).put('/api/profile/photo').set(auth(staff)).attach('photo', PNG, { filename: 'me.png', contentType: 'image/png' });
    expect(ownUpload.status).toBe(200);
    const ownPhoto: string = ownUpload.body.data.photoPath;
    expect(ownPhoto).toMatch(/^\/uploads\/users\/user-/);
    expect(photoFileExists(USER_PHOTO_DIR, ownPhoto)).toBe(true);
    const ownRemove = await request(app).delete('/api/profile/photo').set(auth(staff));
    expect(ownRemove.status).toBe(200);
    expect(ownRemove.body.data.photoPath).toBeNull();
    expect(photoFileExists(USER_PHOTO_DIR, ownPhoto)).toBe(false);

    const logs = await request(app).get('/api/activity-logs?action=user.photo_updated').set(auth(admin));
    expect(logs.status).toBe(200);
    expect(logs.body.data.length).toBeGreaterThanOrEqual(3);
    const removalLogs = await request(app).get('/api/activity-logs?action=user.photo_removed').set(auth(admin));
    expect(removalLogs.body.data.length).toBeGreaterThanOrEqual(1);
  });

  test('patient photos are validated, replaceable, removable and never publicly exposed', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = (await createDepartment(admin)).body.data;
    const doctor = (await createDoctor(admin, dept.id)).body.data;
    const doctorAccount = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: doctor.fullName, email: 'photo.doc@medora.health', role: 'doctor', doctorId: doctor.id, password: 'Doctor@12345' });
    expect(doctorAccount.status).toBe(201);
    const doctorToken = (await loginAs('photo.doc@medora.health', 'Doctor@12345')).body.data.accessToken as string;

    const created = await createPatient(admin, { fullName: 'Photo Patient' });
    expect(created.status).toBe(201);
    const patient = created.body.data;
    expect(patient.photoPath).toBeNull();

    // Upload via existing patient edit flow (multipart).
    const uploaded = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .field('fullName', patient.fullName)
      .field('dateOfBirth', patient.dateOfBirth)
      .field('gender', patient.gender)
      .field('phone', patient.phone)
      .field('email', patient.email)
      .field('address', patient.address)
      .field('bloodGroup', patient.bloodGroup)
      .field('allergies', 'Penicillin')
      .field('existingConditions', 'Hypertension')
      .field('medicalHistory', 'Appendectomy in 2010')
      .attach('photo', PNG, { filename: 'patient.png', contentType: 'image/png' });
    expect(uploaded.status).toBe(200);
    const firstPhoto: string = uploaded.body.data.photoPath;
    expect(firstPhoto).toMatch(/^\/uploads\/patients\/patient-[0-9a-f-]{36}\.jpg$/);
    expect(photoFileExists(PATIENT_PHOTO_DIR, firstPhoto)).toBe(true);
    expect(uploaded.body.data.allergies).toBe('Penicillin');

    // Authenticated staff/admin may view; raw static path is not exposed.
    const staffPatientPhoto = await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(staff));
    expect(staffPatientPhoto.status).toBe(200);
    expect(staffPatientPhoto.headers['cache-control']).toMatch(/private/);
    expect(staffPatientPhoto.headers['cache-control']).toMatch(/no-store/);
    expect((await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(admin))).status).toBe(200);
    expect((await request(app).get(`/uploads/patients/${path.basename(firstPhoto)}`)).status).toBe(404);
    expect((await request(app).get(`/api/patients/${patient.id}/photo`)).status).toBe(401);

    // Doctor with no care relationship is denied and the authorization failure is audited.
    const denied = await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(doctorToken));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('PATIENT_ACCESS_DENIED');
    const deniedLogs = await request(app).get('/api/activity-logs?action=patient.access_denied').set(auth(admin));
    expect(deniedLogs.body.data.some((entry: any) => entry.userId === doctorAccount.body.data.user.id)).toBe(true);

    // Doctors cannot modify patient records or photos.
    const doctorEdit = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(doctorToken))
      .field('fullName', 'Hacked')
      .field('dateOfBirth', patient.dateOfBirth)
      .field('gender', patient.gender)
      .field('phone', patient.phone)
      .field('address', patient.address)
      .attach('photo', PNG, { filename: 'x.png', contentType: 'image/png' });
    expect(doctorEdit.status).toBe(403);

    // Replace and remove photo; managed files are cleaned up.
    const replaced = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .field('fullName', patient.fullName)
      .field('dateOfBirth', patient.dateOfBirth)
      .field('gender', patient.gender)
      .field('phone', patient.phone)
      .field('email', patient.email)
      .field('address', patient.address)
      .field('bloodGroup', patient.bloodGroup)
      .attach('photo', PNG, { filename: 'patient2.png', contentType: 'image/png' });
    expect(replaced.status).toBe(200);
    const secondPhoto: string = replaced.body.data.photoPath;
    expect(secondPhoto).not.toBe(firstPhoto);
    expect(photoFileExists(PATIENT_PHOTO_DIR, firstPhoto)).toBe(false);
    expect(photoFileExists(PATIENT_PHOTO_DIR, secondPhoto)).toBe(true);

    const removed = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .send(patientForm(patient, { removePhoto: true }));
    expect(removed.status).toBe(200);
    expect(removed.body.data.photoPath).toBeNull();
    expect(photoFileExists(PATIENT_PHOTO_DIR, secondPhoto)).toBe(false);
    expect((await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(admin))).status).toBe(404);
  });
});

describe('Doctor role, dashboard and scoped permissions', () => {
  test('doctor accounts link one clinical doctor, stay synchronized, and keep lockout safeguards', async () => {
    const admin = await adminToken();
    const dept = (await createDepartment(admin)).body.data;
    const doctor = (await createDoctor(admin, dept.id, { fullName: 'Dr Link Target' })).body.data;

    const missingLink = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Missing Link', email: 'missing.link@medora.health', role: 'doctor', password: 'Doctor@12345' });
    expect(missingLink.status).toBe(422);
    const invalidLink = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Bad Link', email: 'bad.link@medora.health', role: 'doctor', doctorId: 999999, password: 'Doctor@12345' });
    expect(invalidLink.status).toBe(422);
    const wrongRoleLink = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Staff Link', email: 'staff.link@medora.health', role: 'staff', doctorId: doctor.id, password: 'Staff@12345' });
    expect(wrongRoleLink.status).toBe(422);

    const linked = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Ignored Input', email: 'doctor.account@medora.health', role: 'doctor', doctorId: doctor.id, password: 'Doctor@12345' });
    expect(linked.status).toBe(201);
    expect(linked.body.data.user).toMatchObject({
      role: 'doctor',
      doctorId: doctor.id,
      doctorCode: doctor.doctorCode,
      fullName: 'Dr Link Target',
    });
    const accountId = linked.body.data.user.id as number;

    const duplicate = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Duplicate', email: 'duplicate.doc@medora.health', role: 'doctor', doctorId: doctor.id, password: 'Doctor@12345' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('DOCTOR_ALREADY_LINKED');
    expect((await request(app).get(`/api/doctors/${doctor.id}`).set(auth(admin))).status).toBe(200);

    const doctorLogin = await loginAs('doctor.account@medora.health', 'Doctor@12345');
    expect(doctorLogin.status).toBe(200);
    expect(doctorLogin.body.data.user).toMatchObject({ role: 'doctor', doctorId: doctor.id });
    const doctorToken = doctorLogin.body.data.accessToken as string;

    // Clinical doctor identity/photo is the source of truth for the linked account.
    const doctorDetail = (await request(app).get(`/api/doctors/${doctor.id}`).set(auth(admin))).body.data;
    const renamed = await request(app)
      .put(`/api/doctors/${doctor.id}`)
      .set(auth(admin))
      .send({
        fullName: 'Dr Renamed Clinician',
        licenseNumber: doctorDetail.licenseNumber,
        departmentId: doctorDetail.departmentId,
        specialization: doctorDetail.specialization,
        qualifications: doctorDetail.qualifications,
        email: doctorDetail.email,
        phone: doctorDetail.phone,
        joinedDate: doctorDetail.joinedDate,
      });
    expect(renamed.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(doctorToken))).body.data.fullName).toBe('Dr Renamed Clinician');

    const photoChanged = await request(app)
      .put(`/api/doctors/${doctor.id}`)
      .set(auth(admin))
      .field('fullName', 'Dr Renamed Clinician')
      .field('licenseNumber', doctorDetail.licenseNumber)
      .field('departmentId', String(doctorDetail.departmentId))
      .field('specialization', doctorDetail.specialization)
      .field('qualifications', doctorDetail.qualifications)
      .field('email', doctorDetail.email)
      .field('phone', doctorDetail.phone)
      .field('joinedDate', doctorDetail.joinedDate)
      .attach('photo', PNG, { filename: 'doctor.png', contentType: 'image/png' });
    expect(photoChanged.status).toBe(200);
    const doctorPhotoPath = photoChanged.body.data.photoPath as string;
    expect(doctorPhotoPath).toMatch(/^\/uploads\/doctors\/doctor-/);
    expect((await request(app).get('/api/auth/me').set(auth(doctorToken))).body.data.photoPath).toBe(doctorPhotoPath);
    const linkedPhoto = await request(app).get(`/api/users/${accountId}/photo`).set(auth(admin));
    expect(linkedPhoto.status).toBe(200);
    expect(linkedPhoto.headers['content-type']).toMatch(/image\/jpeg/);

    // Editing the linked account keeps the Doctor role and synchronizes identity details.
    const roleChange = await request(app)
      .put(`/api/users/${accountId}`)
      .set(auth(admin))
      .send({ fullName: 'Dr Renamed Clinician', email: 'doctor.account@medora.health', role: 'staff' });
    expect(roleChange.status).toBe(409);
    expect(roleChange.body.error.code).toBe('DOCTOR_ROLE_LOCKED');
    const edited = await request(app)
      .put(`/api/users/${accountId}`)
      .set(auth(admin))
      .send({ fullName: 'Dr Renamed Clinician', email: 'doctor.account@medora.health', role: 'doctor' });
    expect(edited.status).toBe(200);
    expect(edited.body.data.fullName).toContain('Dr Renamed Clinician');
    // Email changes use the dedicated password-verified workflow while email delivery is disabled.
    const emailRejectedOnGenericUpdate = await request(app)
      .put(`/api/users/${accountId}`)
      .set(auth(admin))
      .send({ fullName: 'Dr Renamed Clinician', email: 'doctor.renamed@medora.health', role: 'doctor' });
    expect(emailRejectedOnGenericUpdate.status).toBe(409);
    expect(emailRejectedOnGenericUpdate.body.error.code).toBe('EMAIL_CHANGE_REQUIRES_DEDICATED_FLOW');
    const editedEmail = await request(app)
      .post(`/api/users/${accountId}/email`)
      .set(auth(admin))
      .send({ newEmail: 'doctor.renamed@medora.health', currentPassword: TEST_PASSWORDS.admin });
    expect(editedEmail.status).toBe(200);
    expect(editedEmail.body.data.email).toBe('doctor.renamed@medora.health');
    const doctorAfterEdit = (await request(app).get(`/api/doctors/${doctor.id}`).set(auth(admin))).body.data;
    expect(doctorAfterEdit.email).toBe('doctor.renamed@medora.health');

    // Self role change / last-admin safeguards still apply to non-doctor accounts.
    const selfDemote = await request(app)
      .put('/api/users/1')
      .set(auth(admin))
      .send({ fullName: 'Test Administrator', email: 'admin@medora.health', role: 'staff' });
    expect(selfDemote.status).toBe(409);
    expect(selfDemote.body.error.code).toBe('CANNOT_CHANGE_OWN_ROLE');

    // Blocking and unblocking a Doctor account revokes tokens and restores sign-in.
    const blocked = await request(app).post(`/api/users/${accountId}/block`).set(auth(admin));
    expect(blocked.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(doctorToken))).status).toBe(403);
    expect((await loginAs('doctor.renamed@medora.health', 'Doctor@12345')).status).toBe(403);
    const unblocked = await request(app).post(`/api/users/${accountId}/unblock`).set(auth(admin));
    expect(unblocked.status).toBe(200);
    expect((await loginAs('doctor.renamed@medora.health', 'Doctor@12345')).status).toBe(200);
  });

  test('doctor access is scoped to assigned care while admin and staff workflows remain intact', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = (await createDepartment(admin)).body.data;
    const doctorA = (await createDoctor(admin, dept.id, { fullName: 'Dr Alpha Scope' })).body.data;
    const doctorB = (await createDoctor(admin, dept.id, { fullName: 'Dr Beta Scope' })).body.data;
    const mkAccount = async (doctorId: number, email: string) => {
      const res = await request(app)
        .post('/api/users')
        .set(auth(admin))
        .send({ fullName: 'Doctor', email, role: 'doctor', doctorId, password: 'Doctor@12345' });
      expect(res.status).toBe(201);
      return (await loginAs(email, 'Doctor@12345')).body.data.accessToken as string;
    };
    const tokenA = await mkAccount(doctorA.id, 'doctor.alpha@medora.health');
    const tokenB = await mkAccount(doctorB.id, 'doctor.beta@medora.health');

    const patientA = (await createPatient(admin, { fullName: 'Alpha Unique Patient', allergies: 'Latex', existingConditions: 'Asthma', medicalHistory: 'Fracture 2019' })).body.data;
    const patientB = (await createPatient(admin, { fullName: 'Beta Unique Patient' })).body.data;
    const appointmentA = (await createAppointment(admin, patientA.id, doctorA.id)).body.data;
    const appointmentB = (await createAppointment(admin, patientB.id, doctorB.id)).body.data;
    const cabinA = (await createCabin(admin)).body.data;
    const cabinB = (await createCabin(admin)).body.data;
    const admissionA = (await createAdmission(admin, patientA.id, cabinA.id, doctorA.id)).body.data;
    const admissionB = (await createAdmission(admin, patientB.id, cabinB.id, doctorB.id)).body.data;
    const operationA = (await createOperation(admin, patientA.id, doctorA.id)).body.data;
    const operationB = (await createOperation(admin, patientB.id, doctorB.id)).body.data;
    const invoiceA = await request(app)
      .post('/api/invoices')
      .set(auth(admin))
      .send({ patientId: patientA.id, dueDate: addDaysISO(todayISO(), 10), items: [{ category: 'additional_service', description: 'Consultation fee', quantity: 1, unitPrice: '50.00' }] });
    expect(invoiceA.status).toBe(201);

    // Patient list/detail scoped to authorized care relationships.
    const list = await request(app).get('/api/patients?limit=50').set(auth(tokenA));
    expect(list.status).toBe(200);
    expect(list.body.data.map((p: any) => p.id)).toEqual([patientA.id]);
    expect(list.body.meta.summary.totalRegistered).toBe(1);
    const ownPatient = await request(app).get(`/api/patients/${patientA.id}`).set(auth(tokenA));
    expect(ownPatient.status).toBe(200);
    expect(ownPatient.body.data).toMatchObject({ allergies: 'Latex', existingConditions: 'Asthma', medicalHistory: 'Fracture 2019' });
    expect(ownPatient.body.data.invoices).toEqual([]);
    expect(Array.isArray(ownPatient.body.data.consultations)).toBe(true);
    const deniedPatient = await request(app).get(`/api/patients/${patientB.id}`).set(auth(tokenA));
    expect(deniedPatient.status).toBe(403);
    expect(deniedPatient.body.error.code).toBe('PATIENT_ACCESS_DENIED');

    // Appointments: scoped list, own status updates only, no creation/reschedule.
    const apptsA = await request(app).get('/api/appointments').set(auth(tokenA));
    expect(apptsA.status).toBe(200);
    expect(apptsA.body.data.map((a: any) => a.id)).toEqual([appointmentA.id]);
    expect((await request(app).get(`/api/appointments/${appointmentB.id}`).set(auth(tokenA))).status).toBe(403);
    expect((await request(app).patch(`/api/appointments/${appointmentB.id}/status`).set(auth(tokenA)).send({ status: 'completed' })).status).toBe(403);
    expect((await request(app).patch(`/api/appointments/${appointmentA.id}/status`).set(auth(tokenA)).send({ status: 'completed' })).status).toBe(200);
    expect((await createAppointment(tokenA, patientA.id, doctorA.id)).status).toBe(403);
    expect(
      (
        await request(app)
          .put(`/api/appointments/${appointmentA.id}`)
          .set(auth(tokenA))
          .send({
            patientId: patientA.id,
            doctorId: doctorA.id,
            appointmentDate: addDaysISO(todayISO(), 3),
            startTime: '09:00',
            durationMinutes: 30,
            reason: 'Reschedule attempt',
          })
      ).status,
    ).toBe(403);

    // Admissions scoped and read-only for doctors.
    const admA = await request(app).get('/api/admissions').set(auth(tokenA));
    expect(admA.status).toBe(200);
    expect(admA.body.data.map((a: any) => a.id)).toEqual([admissionA.id]);
    expect((await request(app).get(`/api/admissions/${admissionB.id}`).set(auth(tokenA))).status).toBe(403);
    expect((await createAdmission(tokenA, patientA.id, cabinB.id, doctorA.id)).status).toBe(403);
    expect((await request(app).post(`/api/admissions/${admissionA.id}/discharge`).set(auth(tokenA)).send({ dischargeNotes: 'x' })).status).toBe(403);

    // Operations scoped and read-only for doctors; financial values hidden.
    const opsA = await request(app).get('/api/operations').set(auth(tokenA));
    expect(opsA.status).toBe(200);
    expect(opsA.body.data.map((o: any) => o.id)).toEqual([operationA.id]);
    expect((await request(app).get(`/api/operations/${operationB.id}`).set(auth(tokenA))).status).toBe(403);
    expect((await createOperation(tokenA, patientA.id, doctorA.id)).status).toBe(403);
    expect((await request(app).patch(`/api/operations/${operationA.id}/status`).set(auth(tokenA)).send({ status: 'completed' })).status).toBe(403);

    // Cabins scoped to current assigned inpatients, read-only for doctors.
    const cabinsA = await request(app).get('/api/cabins').set(auth(tokenA));
    expect(cabinsA.status).toBe(200);
    expect(cabinsA.body.data.map((c: any) => c.id)).toEqual([cabinA.id]);
    expect(cabinsA.body.meta.summary.total).toBe(1);
    expect((await request(app).get(`/api/cabins/${cabinA.id}`).set(auth(tokenA))).status).toBe(200);
    expect((await request(app).get(`/api/cabins/${cabinB.id}`).set(auth(tokenA))).status).toBe(403);
    expect((await request(app).post('/api/cabins').set(auth(tokenA)).send({ cabinNumber: 'NOPE-1', floor: 1, cabinType: 'general', dailyRate: '100.00' })).status).toBe(403);

    // Blocked modules for doctors.
    for (const [method, url, payload] of [
      ['get', '/api/invoices', undefined],
      ['get', '/api/dashboard', undefined],
      ['get', '/api/activity-logs', undefined],
      ['get', '/api/users', undefined],
      ['post', '/api/departments', { name: 'Blocked Unit', code: 'BLK' }],
      ['post', '/api/doctors', { fullName: 'Blocked Doctor' }],
      ['put', `/api/doctors/${doctorB.id}`, {}],
      ['delete', `/api/doctors/${doctorB.id}`, undefined],
    ] as const) {
      const req = (request(app) as any)[method](url).set(auth(tokenA));
      const response = payload ? await req.send(payload) : await req;
      expect([403, 404]).toContain(response.status);
      expect(response.status).toBe(403);
    }
    expect((await request(app).patch(`/api/doctors/${doctorB.id}/availability`).set(auth(tokenA)).send({ availabilityStatus: 'on_leave' })).status).toBe(403);
    expect((await request(app).patch(`/api/doctors/${doctorA.id}/availability`).set(auth(tokenA)).send({ availabilityStatus: 'on_leave' })).status).toBe(200);
    const docsForDoctor = await request(app).get('/api/doctors').set(auth(tokenA));
    expect(docsForDoctor.body.data.map((d: any) => d.id)).toEqual([doctorA.id]);
    expect((await request(app).get(`/api/doctors/${doctorB.id}`).set(auth(tokenA))).status).toBe(403);

    // Global search is scoped and omits billing/cabins for doctors.
    const search = await request(app).get('/api/search?q=Alpha').set(auth(tokenA));
    expect(search.status).toBe(200);
    expect(search.body.data.patients.map((p: any) => p.id)).toEqual([patientA.id]);
    expect(search.body.data.invoices).toEqual([]);
    expect(search.body.data.cabins).toEqual([]);
    expect(search.body.data.doctors.every((d: any) => d.id === doctorA.id)).toBe(true);

    // Dedicated doctor dashboard is scoped and dynamic; admin dashboard remains admin-only.
    const dash = await request(app).get('/api/dashboard/doctor').set(auth(tokenA));
    expect(dash.status).toBe(200);
    expect(dash.body.data.doctor).toMatchObject({ id: doctorA.id, doctorCode: doctorA.doctorCode });
    expect(dash.body.data.metrics).toMatchObject({ assignedPatients: 1, currentInpatients: 1, upcomingOperations: 1, todayAppointments: 0 });
    expect(dash.body.data.currentInpatients.map((row: any) => row.patientId)).toEqual([patientA.id]);
    expect((await request(app).get('/api/dashboard/doctor').set(auth(admin))).status).toBe(403);
    expect((await request(app).get('/api/dashboard/doctor').set(auth(staff))).status).toBe(403);

    // Existing staff access to non-clinical modules remains intact.
    expect((await request(app).get('/api/patients').set(auth(staff))).status).toBe(200);
    expect((await request(app).get('/api/appointments').set(auth(staff))).status).toBe(200);
    expect((await request(app).get('/api/invoices').set(auth(staff))).status).toBe(200);
    expect((await request(app).get('/api/dashboard').set(auth(staff))).status).toBe(200);
    expect((await request(app).get(`/api/patients/${patientA.id}`).set(auth(staff))).body.data.allergies).toBeNull();
  });
});

describe('Consultation notes and longitudinal medical history', () => {
  test('draft, finalize and amendment workflow with author-only edits and privacy controls', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = (await createDepartment(admin)).body.data;
    const doctorA = (await createDoctor(admin, dept.id, { fullName: 'Dr Author One' })).body.data;
    const doctorB = (await createDoctor(admin, dept.id, { fullName: 'Dr Author Two' })).body.data;
    const mkDoctorToken = async (doctorId: number, email: string) => {
      const created = await request(app)
        .post('/api/users')
        .set(auth(admin))
        .send({ fullName: 'Doctor', email, role: 'doctor', doctorId, password: 'Doctor@12345' });
      expect(created.status).toBe(201);
      return (await loginAs(email, 'Doctor@12345')).body.data.accessToken as string;
    };
    const tokenA = await mkDoctorToken(doctorA.id, 'author.one@medora.health');
    const tokenB = await mkDoctorToken(doctorB.id, 'author.two@medora.health');
    const patient = (await createPatient(admin, { fullName: 'Consultation Patient' })).body.data;
    const appointmentA = (await createAppointment(admin, patient.id, doctorA.id)).body.data;
    const appointmentBResponse = await createAppointment(admin, patient.id, doctorB.id, { startTime: '10:30' });
    expect(appointmentBResponse.status).toBe(201);
    const appointmentB = appointmentBResponse.body.data;

    // Admin records medical history explicitly; staff edits must not wipe it.
    const withHistory = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .send(patientForm(patient, { allergies: 'Sulfa drugs', existingConditions: 'Type 2 diabetes', medicalHistory: 'Knee surgery 2021' }));
    expect(withHistory.status).toBe(200);
    const staffEdit = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(staff))
      .send(patientForm(patient, { phone: '+86 138 0000 9999', allergies: 'FAKE' }));
    expect(staffEdit.status).toBe(200);
    expect(staffEdit.body.data.allergies).toBeNull(); // masked in staff responses
    const adminCheck = await request(app).get(`/api/patients/${patient.id}`).set(auth(admin));
    expect(adminCheck.body.data).toMatchObject({ allergies: 'Sulfa drugs', existingConditions: 'Type 2 diabetes', medicalHistory: 'Knee surgery 2021' });

    const consultationPayload = {
      patientId: patient.id,
      appointmentId: appointmentA.id,
      consultationAt: '2026-12-23T10:00',
      chiefComplaint: 'Chest discomfort on exertion',
      clinicalObservations: 'BP 150/90, regular pulse',
      diagnosis: 'Stable angina',
      treatmentPlan: 'Start beta blocker and arrange stress test',
      followUpDate: addDaysISO(todayISO(), 14),
      additionalNotes: 'Advised lifestyle changes',
    };
    // Doctor-supplied identity field is rejected (strict schema); doctor is taken from auth.
    expect((await request(app).post('/api/consultations').set(auth(tokenA)).send({ ...consultationPayload, doctorId: doctorB.id })).status).toBe(422);
    // Administrators and staff cannot author clinical notes.
    expect((await request(app).post('/api/consultations').set(auth(admin)).send(consultationPayload)).status).toBe(403);
    expect((await request(app).post('/api/consultations').set(auth(staff)).send(consultationPayload)).status).toBe(403);
    // Doctor B has an appointment with the patient, so they can view but not author against doctor A's appointment.
    expect((await request(app).post('/api/consultations').set(auth(tokenB)).send(consultationPayload)).status).toBe(422);

    const otherPatient = (await createPatient(admin, { fullName: 'Unauthorized Consult Patient' })).body.data;
    const deniedCreate = await request(app)
      .post('/api/consultations')
      .set(auth(tokenA))
      .send({ ...consultationPayload, patientId: otherPatient.id, appointmentId: undefined });
    expect(deniedCreate.status).toBe(403);
    expect(deniedCreate.body.error.code).toBe('PATIENT_ACCESS_DENIED');

    const created = await request(app).post('/api/consultations').set(auth(tokenA)).send(consultationPayload);
    expect(created.status).toBe(201);
    const note = created.body.data;
    expect(note).toMatchObject({
      patientId: patient.id,
      doctorId: doctorA.id,
      appointmentId: appointmentA.id,
      status: 'draft',
      chiefComplaint: 'Chest discomfort on exertion',
      finalizedAt: null,
    });
    expect(note.appointmentCode).toBe(appointmentA.appointmentCode);

    const { patientId: _patientId, ...editableNotePayload } = consultationPayload;

    // Draft edit by author succeeds; finalized records cannot be silently overwritten.
    const updated = await request(app)
      .put(`/api/consultations/${note.id}`)
      .set(auth(tokenA))
      .send({ ...editableNotePayload, chiefComplaint: 'Worsening exertional chest pain' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.chiefComplaint).toBe('Worsening exertional chest pain');
    expect((await request(app).put(`/api/consultations/${note.id}`).set(auth(tokenB)).send(editableNotePayload)).status).toBe(403);
    expect((await request(app).put(`/api/consultations/${note.id}`).set(auth(admin)).send(editableNotePayload)).status).toBe(403);

    const finalized = await request(app).post(`/api/consultations/${note.id}/finalize`).set(auth(tokenA));
    expect(finalized.status).toBe(200);
    expect(finalized.body.data.status).toBe('finalized');
    expect(finalized.body.data.finalizedAt).toBeTruthy();
    const overwrite = await request(app).put(`/api/consultations/${note.id}`).set(auth(tokenA)).send(editableNotePayload);
    expect(overwrite.status).toBe(409);
    expect(overwrite.body.error.code).toBe('CONSULTATION_FINALIZED');
    expect((await request(app).post(`/api/consultations/${note.id}/finalize`).set(auth(tokenA))).status).toBe(409);

    // Amendments require a reason and preserve the previous finalized snapshot.
    expect((await request(app).post(`/api/consultations/${note.id}/amend`).set(auth(tokenA)).send(editableNotePayload)).status).toBe(422);
    const amended = await request(app)
      .post(`/api/consultations/${note.id}/amend`)
      .set(auth(tokenA))
      .send({ ...editableNotePayload, diagnosis: 'Stable angina — amended assessment', amendmentReason: 'Clarified assessment wording' });
    expect(amended.status).toBe(200);
    expect(amended.body.data.status).toBe('finalized');
    expect(amended.body.data.diagnosis).toBe('Stable angina — amended assessment');
    expect(amended.body.data.revisions).toHaveLength(1);
    expect(amended.body.data.revisions[0]).toMatchObject({ version: 1, reason: 'Clarified assessment wording' });
    expect(amended.body.data.revisions[0].snapshot.chiefComplaint).toBe('Worsening exertional chest pain');
    expect(amended.body.data.revisions[0].snapshot.diagnosis).toBe('Stable angina');
    const secondAmend = await request(app)
      .post(`/api/consultations/${note.id}/amend`)
      .set(auth(tokenA))
      .send({ ...editableNotePayload, treatmentPlan: 'Adjusted plan', amendmentReason: 'Updated plan after review' });
    expect(secondAmend.status).toBe(200);
    expect(secondAmend.body.data.revisions.map((r: any) => r.version)).toEqual([2, 1]);
    expect(secondAmend.body.data.revisions[0].snapshot.treatmentPlan).toBe('Start beta blocker and arrange stress test');

    // Another doctor with an authorized care relationship can view, but never modify another author's note.
    const viewOther = await request(app).get(`/api/consultations/${note.id}`).set(auth(tokenB));
    expect(viewOther.status).toBe(200);
    expect(viewOther.body.data.revisions).toHaveLength(2);
    const amendOther = await request(app)
      .post(`/api/consultations/${note.id}/amend`)
      .set(auth(tokenB))
      .send({ ...editableNotePayload, appointmentId: appointmentB.id, amendmentReason: 'Unauthorized change' });
    expect(amendOther.status).toBe(403);
    expect(amendOther.body.error.code).toBe('CONSULTATION_NOT_AUTHOR');
    expect((await request(app).post(`/api/consultations/${note.id}/finalize`).set(auth(tokenB))).status).toBe(403);

    // Staff cannot read clinical notes; admin reads them read-only.
    expect((await request(app).get(`/api/consultations?patientId=${patient.id}`).set(auth(staff))).status).toBe(403);
    expect((await request(app).get(`/api/consultations/${note.id}`).set(auth(staff))).status).toBe(403);
    expect((await request(app).put(`/api/consultations/${note.id}`).set(auth(admin)).send(editableNotePayload)).status).toBe(403);
    const adminRead = await request(app).get(`/api/consultations/${note.id}`).set(auth(admin));
    expect(adminRead.status).toBe(200);
    expect(adminRead.body.data.revisions).toHaveLength(2);

    // Patient detail exposes notes/medical history to admin and authorized doctor, not to staff.
    const staffPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(staff));
    expect(staffPatient.status).toBe(200);
    expect(staffPatient.body.data.consultations).toEqual([]);
    expect(staffPatient.body.data.allergies).toBeNull();
    expect(staffPatient.body.data.existingConditions).toBeNull();
    expect(staffPatient.body.data.medicalHistory).toBeNull();
    const adminPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(admin));
    expect(adminPatient.body.data.consultations).toHaveLength(1);
    expect(adminPatient.body.data.consultations[0].status).toBe('finalized');
    const doctorPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(tokenA));
    expect(doctorPatient.body.data.consultations).toHaveLength(1);
    expect(doctorPatient.body.data.medicalHistory).toBe('Knee surgery 2021');

    // Audit trail records consultation events without copying clinical content.
    const logs = await request(app).get('/api/activity-logs?resourceType=consultation').set(auth(admin));
    expect(logs.status).toBe(200);
    const actions = logs.body.data.map((row: any) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['consultation.created', 'consultation.updated', 'consultation.finalized', 'consultation.amended']));
    const serialized = JSON.stringify(logs.body.data);
    expect(serialized).not.toContain('Worsening exertional chest pain');
    expect(serialized).not.toContain('Stable angina');
    expect(serialized).not.toContain('beta blocker');

    // Unauthorized access attempts are audited with resource identifiers only.
    const deniedLogs = await request(app).get('/api/activity-logs?action=patient.access_denied').set(auth(admin));
    expect(deniedLogs.body.data.length).toBeGreaterThanOrEqual(1);
  });
});
