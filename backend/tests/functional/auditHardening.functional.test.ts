import fs from 'fs';
import path from 'path';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../../src/app';
import { closePool, pool } from '../../src/config/db';
import { DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR } from '../../src/config/uploads';
import { MAX_PROFILE_PHOTO_BYTES } from '../../src/utils/profilePhoto';
import { addDaysISO, todayISO } from '../../src/utils/schedule';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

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

async function createDepartment(token: string) {
  const n = suffix();
  const res = await request(app)
    .post('/api/departments')
    .set(auth(token))
    .send({ name: `Hardening Unit ${n}`, code: `HRD${n}`, description: 'Audit hardening department', location: 'Building T · Level 1' });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createDoctor(token: string, departmentId: number, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/doctors')
    .set(auth(token))
    .send({
      fullName: `Hardening Doctor ${n}`,
      licenseNumber: `LIC-HRD-${n}`,
      departmentId,
      specialization: 'Internal Medicine',
      qualifications: 'MBBS, MD',
      email: `hardening.doctor.${n}@medora.health`,
      phone: '+86 25 5550 8200',
      availabilityStatus: 'available',
      joinedDate: '2021-06-15',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createDoctorAccount(admin: string, doctorId: number, email: string, password = 'Doctor@12345') {
  const created = await request(app)
    .post('/api/users')
    .set(auth(admin))
    .send({ fullName: 'Doctor', email, role: 'doctor', doctorId, password });
  expect(created.status).toBe(201);
  const login = await loginAs(email, password);
  expect(login.status).toBe(200);
  return { user: created.body.data.user, token: login.body.data.accessToken as string };
}

async function createPatient(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/patients')
    .set(auth(token))
    .send({
      fullName: `Hardening Patient ${n}`,
      dateOfBirth: '1991-04-12',
      gender: 'female',
      phone: `+86 138 0000 8${n.slice(-3)}`,
      email: `hardening.patient.${n}@example.com`,
      address: '15 Hardening Avenue, Xuanwu District, Nanjing',
      bloodGroup: 'O+',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createAppointment(
  token: string,
  patientId: number,
  doctorId: number,
  overrides: Record<string, unknown> = {},
) {
  const n = suffix();
  const res = await request(app)
    .post('/api/appointments')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      appointmentDate: addDaysISO(todayISO(), 2 + (Number(n) % 25)),
      startTime: '09:00',
      durationMinutes: 30,
      reason: 'Hardening appointment',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createCabin(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/cabins')
    .set(auth(token))
    .send({ cabinNumber: `HRC-${n}`, floor: 2, cabinType: 'general', dailyRate: '555.00', notes: 'Hardening cabin', ...overrides });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createAdmission(token: string, patientId: number, cabinId: number, doctorId: number) {
  const res = await request(app)
    .post('/api/admissions')
    .set(auth(token))
    .send({ patientId, cabinId, doctorId, admissionReason: 'Hardening admission' });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createOperation(token: string, patientId: number, doctorId: number, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/operations')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      operationName: `Hardening Procedure ${n}`,
      operationDate: addDaysISO(todayISO(), 30 + (Number(n) % 20)),
      startTime: '10:00',
      durationMinutes: 60,
      cost: '1000.00',
      notes: 'Hardening operation',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createInvoice(token: string, patientId: number, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/invoices')
    .set(auth(token))
    .send({
      patientId,
      dueDate: addDaysISO(todayISO(), 14),
      items: [{ category: 'additional_service', description: 'Hardening service fee', quantity: 1, unitPrice: '50.00' }],
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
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

async function insertNotification(
  userId: number,
  data: { type: string; title: string; message: string; link?: string; resourceType?: string | null; resourceId?: number | null },
): Promise<number> {
  const [result] = await pool.execute(
    `INSERT INTO notifications (user_id, type, title, message, link, resource_type, resource_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [userId, data.type, data.title, data.message, data.link ?? null, data.resourceType ?? null, data.resourceId ?? null],
  );
  return Number((result as { insertId: number }).insertId);
}

async function dbRows<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await pool.execute(sql, params);
  return rows as T[];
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

describe('Notification privacy hardening', () => {
  test('doctors receive and retrieve only personal or assigned clinical notifications; legacy rows cannot bypass checks', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctorA = await createDoctor(admin, dept.id, { fullName: 'Notif Doctor Alpha' });
    const doctorB = await createDoctor(admin, dept.id, { fullName: 'Notif Doctor Beta' });
    const accountA = await createDoctorAccount(admin, doctorA.id, 'notif.doctor.alpha@medora.health');
    const accountB = await createDoctorAccount(admin, doctorB.id, 'notif.doctor.beta@medora.health');

    const patientA = await createPatient(admin, { fullName: 'Notif Patient Alpha' });
    const patientB = await createPatient(admin, { fullName: 'Notif Patient Beta' });

    const apptA = await createAppointment(admin, patientA.id, doctorA.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '09:00' });
    const apptB = await createAppointment(admin, patientB.id, doctorB.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '10:00' });
    const cabinA = await createCabin(admin);
    const admissionA = await createAdmission(admin, patientA.id, cabinA.id, doctorA.id);
    const operationA = await createOperation(admin, patientA.id, doctorA.id, { operationDate: addDaysISO(todayISO(), 20), startTime: '11:00' });
    const invoiceA = await createInvoice(admin, patientA.id, {
      items: [{ category: 'additional_service', description: 'Alpha confidential fee', quantity: 1, unitPrice: '7777.00' }],
    });
    // Staff action notifies administrators (and the assigned doctor) while excluding the acting staff user.
    await createAppointment(staff, patientA.id, doctorA.id, { appointmentDate: addDaysISO(todayISO(), 4), startTime: '12:00' });

    // Simulate legacy/broadcast records created before resource metadata existed, plus forged cross-doctor metadata.
    const legacyDoctorAppointment = await insertNotification(accountA.user.id, {
      type: 'appointment_booked',
      title: 'Legacy broadcast appointment',
      message: 'Legacy appointment alpha without metadata',
      link: '/appointments',
    });
    const legacyDoctorInvoice = await insertNotification(accountA.user.id, {
      type: 'invoice_paid',
      title: 'Legacy broadcast invoice',
      message: 'Legacy invoice amount 7777.00',
      link: `/billing?invoice=${invoiceA.id}`,
    });
    const legacyDoctorAccount = await insertNotification(accountA.user.id, {
      type: 'account_review',
      title: 'Legacy personal account',
      message: 'Personal account notice',
      link: '/login',
    });
    const forgedCrossDoctor = await insertNotification(accountA.user.id, {
      type: 'appointment_booked',
      title: 'Forged cross-doctor appointment',
      message: 'Beta patient appointment injected',
      link: '/appointments',
      resourceType: 'appointment',
      resourceId: apptB.id,
    });
    const forgedInvoiceMetadata = await insertNotification(accountA.user.id, {
      type: 'invoice_created',
      title: 'Forged invoice with appointment metadata',
      message: 'Should never be visible',
      link: `/billing?invoice=${invoiceA.id}`,
      resourceType: 'appointment',
      resourceId: apptA.id,
    });
    const legacyAdmin = await insertNotification(1, {
      type: 'patient_admitted',
      title: 'Legacy admin event',
      message: 'Existing administrator notification',
      link: '/admissions',
    });
    const legacyStaff = await insertNotification(2, {
      type: 'invoice_paid',
      title: 'Legacy staff event',
      message: 'Existing staff notification',
      link: '/billing',
    });

    const listA = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listA.status).toBe(200);
    const itemsA = listA.body.data as any[];
    const textA = JSON.stringify(itemsA);
    expect(textA).not.toContain('Notif Patient Beta');
    expect(textA).not.toContain('7777.00');
    expect(textA).not.toContain('Legacy broadcast appointment');
    expect(textA).not.toContain('Legacy broadcast invoice');
    expect(textA).not.toContain('Forged cross-doctor appointment');
    expect(textA).not.toContain('Forged invoice with appointment metadata');
    expect(textA).not.toContain('Alpha confidential fee');
    expect(itemsA.some((item) => item.type === 'appointment_booked')).toBe(true);
    expect(itemsA.some((item) => item.type === 'patient_admitted' && item.message.includes('Notif Patient Alpha'))).toBe(true);
    expect(itemsA.some((item) => item.type === 'operation_scheduled' && item.message.includes('Notif Patient Alpha'))).toBe(true);
    expect(itemsA.some((item) => item.title === 'Legacy personal account')).toBe(true);
    // Only clinic notifications for assigned records + personal account rows are visible.
    expect(itemsA.every((item) => !item.type.startsWith('invoice'))).toBe(true);
    const expectedUnreadA = itemsA.filter((item) => !item.isRead).length;
    expect(listA.body.meta.unreadCount).toBe(expectedUnreadA);
    expect(expectedUnreadA).toBeGreaterThanOrEqual(4);

    // No new invoice notification was fanned out to the Doctor account.
    const invoiceRowsForDoctor = await dbRows<{ total: number }>(
      "SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND type = 'invoice_created' AND title = 'Invoice issued'",
      [accountA.user.id],
    );
    expect(Number(invoiceRowsForDoctor[0].total)).toBe(0);

    // Doctor B sees only Beta's appointment notification and none of Alpha's records.
    const listB = await request(app).get('/api/notifications?limit=50').set(auth(accountB.token));
    expect(listB.status).toBe(200);
    const itemsB = listB.body.data as any[];
    expect(JSON.stringify(itemsB)).not.toContain('Notif Patient Alpha');
    expect(itemsB.some((item) => item.type === 'appointment_booked' && item.message.includes('Notif Patient Beta'))).toBe(true);
    expect(listB.body.meta.unreadCount).toBe(itemsB.filter((item) => !item.isRead).length);
    const doctorAVisibleId = itemsA[0].id as number;
    expect((await request(app).patch(`/api/notifications/${doctorAVisibleId}/read`).set(auth(accountB.token))).status).toBe(404);

    // Hidden legacy/forged notifications cannot be marked read individually.
    for (const hiddenId of [legacyDoctorAppointment, legacyDoctorInvoice, forgedCrossDoctor, forgedInvoiceMetadata]) {
      expect((await request(app).patch(`/api/notifications/${hiddenId}/read`).set(auth(accountA.token))).status).toBe(404);
    }
    const hiddenAfterPatch = await dbRows<{ is_read: number }>(
      'SELECT is_read FROM notifications WHERE id IN (?, ?, ?, ?)',
      [legacyDoctorAppointment, legacyDoctorInvoice, forgedCrossDoctor, forgedInvoiceMetadata],
    );
    expect(hiddenAfterPatch.every((row) => Number(row.is_read) === 0)).toBe(true);

    // Personal account and authorized notifications can be read; unread count reflects only authorized rows.
    const readPersonal = await request(app).patch(`/api/notifications/${legacyDoctorAccount}/read`).set(auth(accountA.token));
    expect(readPersonal.status).toBe(200);
    expect(readPersonal.body.data.isRead).toBe(true);
    const listAAfter = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listAAfter.body.meta.unreadCount).toBe(expectedUnreadA - 1);

    // Mark-all only updates notifications visible to this doctor.
    const markAll = await request(app).post('/api/notifications/read-all').set(auth(accountA.token));
    expect(markAll.status).toBe(200);
    const hiddenAfterMarkAll = await dbRows<{ is_read: number }>(
      'SELECT is_read FROM notifications WHERE id IN (?, ?, ?, ?)',
      [legacyDoctorAppointment, legacyDoctorInvoice, forgedCrossDoctor, forgedInvoiceMetadata],
    );
    expect(hiddenAfterMarkAll.every((row) => Number(row.is_read) === 0)).toBe(true);
    const listAAfterAll = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listAAfterAll.body.meta.unreadCount).toBe(0);

    // Administrators and staff keep their existing notifications, including legacy rows without metadata.
    const listAdmin = await request(app).get('/api/notifications?limit=50').set(auth(admin));
    expect(listAdmin.status).toBe(200);
    expect((listAdmin.body.data as any[]).some((item) => item.id === legacyAdmin)).toBe(true);
    expect((listAdmin.body.data as any[]).some((item) => item.type === 'appointment_booked' && item.message.includes('Notif Patient Alpha'))).toBe(true);
    expect(listAdmin.body.meta.unreadCount).toBe((listAdmin.body.data as any[]).filter((item) => !item.isRead).length);
    const listStaff = await request(app).get('/api/notifications?limit=50').set(auth(staff));
    expect(listStaff.status).toBe(200);
    expect((listStaff.body.data as any[]).some((item) => item.id === legacyStaff)).toBe(true);
    expect((listStaff.body.data as any[]).some((item) => item.type === 'invoice_created')).toBe(true);
    expect(listStaff.body.meta.unreadCount).toBe((listStaff.body.data as any[]).filter((item) => !item.isRead).length);
  });
});

describe('Role-aware patient privacy and clinical summaries', () => {
  test('staff never receive restricted clinical fields from lists, details, search or nested responses; doctors remain scoped', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctorA = await createDoctor(admin, dept.id, { fullName: 'Privacy Doctor Alpha' });
    const doctorB = await createDoctor(admin, dept.id, { fullName: 'Privacy Doctor Beta' });
    const accountA = await createDoctorAccount(admin, doctorA.id, 'privacy.alpha@medora.health');
    const accountB = await createDoctorAccount(admin, doctorB.id, 'privacy.beta@medora.health');

    const secretA = { allergies: 'SECRET-ALLERGY-ALPHA', existingConditions: 'SECRET-CONDITION-ALPHA', medicalHistory: 'SECRET-HISTORY-ALPHA' };
    const secretB = { allergies: 'SECRET-ALLERGY-BETA', existingConditions: 'SECRET-CONDITION-BETA', medicalHistory: 'SECRET-HISTORY-BETA' };
    const patientA = await createPatient(admin, { fullName: 'Privacy Patient Alpha', ...secretA });
    const patientB = await createPatient(admin, { fullName: 'Privacy Patient Beta', ...secretB });
    await createAppointment(admin, patientA.id, doctorA.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '09:00' });
    await createAppointment(admin, patientB.id, doctorB.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '10:00' });
    const cabinA = await createCabin(admin);
    await createAdmission(admin, patientA.id, cabinA.id, doctorA.id);
    await createOperation(admin, patientA.id, doctorA.id, { operationDate: addDaysISO(todayISO(), 20), startTime: '11:00' });
    await createInvoice(admin, patientA.id);

    const allSecrets = [...Object.values(secretA), ...Object.values(secretB)];

    // Staff directory masks clinical summary for every row.
    const staffList = await request(app).get('/api/patients?limit=50').set(auth(staff));
    expect(staffList.status).toBe(200);
    for (const row of staffList.body.data as any[]) {
      expect(row).toHaveProperty('allergies', null);
      expect(row).toHaveProperty('existingConditions', null);
      expect(row).toHaveProperty('medicalHistory', null);
    }
    const staffListText = JSON.stringify(staffList.body.data);
    for (const secret of allSecrets) expect(staffListText).not.toContain(secret);
    expect((staffList.body.data as any[]).some((row) => row.id === patientA.id && row.fullName === 'Privacy Patient Alpha')).toBe(true);

    // Staff individual profile masks fields, omits consultations and leaks nothing through nested lists.
    const staffDetail = await request(app).get(`/api/patients/${patientA.id}`).set(auth(staff));
    expect(staffDetail.status).toBe(200);
    expect(staffDetail.body.data.allergies).toBeNull();
    expect(staffDetail.body.data.existingConditions).toBeNull();
    expect(staffDetail.body.data.medicalHistory).toBeNull();
    expect(staffDetail.body.data.consultations).toEqual([]);
    const staffDetailText = JSON.stringify(staffDetail.body.data);
    for (const secret of [...Object.values(secretA), ...Object.values(secretB)]) expect(staffDetailText).not.toContain(secret);

    // Search, appointments, admissions and operations responses contain no clinical summary secrets.
    for (const url of ['/api/search?q=Privacy', '/api/appointments?limit=50', '/api/admissions?limit=50', '/api/operations?limit=50']) {
      const res = await request(app).get(url).set(auth(staff));
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      for (const secret of allSecrets) expect(text).not.toContain(secret);
    }
    expect((await request(app).get('/api/consultations?limit=50').set(auth(staff))).status).toBe(403);

    // Staff can still update demographics, but submitted clinical values are ignored and existing data preserved.
    const staffEdit = await request(app)
      .put(`/api/patients/${patientA.id}`)
      .set(auth(staff))
      .send(patientForm(patientA, { phone: '+86 138 0000 9555', allergies: 'STAFF-INJECTED', existingConditions: 'STAFF-INJECTED', medicalHistory: 'STAFF-INJECTED' }));
    expect(staffEdit.status).toBe(200);
    expect(staffEdit.body.data.phone).toBe('+86 138 0000 9555');
    expect(staffEdit.body.data.allergies).toBeNull();
    expect((await request(app).put(`/api/patients/${patientA.id}`).set(auth(accountA.token)).send(patientForm(patientA))).status).toBe(403);

    const adminDetail = await request(app).get(`/api/patients/${patientA.id}`).set(auth(admin));
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.data).toMatchObject({ ...secretA, phone: '+86 138 0000 9555' });
    const adminList = await request(app).get('/api/patients?limit=50').set(auth(admin));
    const adminPatientA = (adminList.body.data as any[]).find((row) => row.id === patientA.id);
    expect(adminPatientA).toMatchObject(secretA);

    // Doctors see full clinical detail only for authorized patients.
    const doctorListA = await request(app).get('/api/patients?limit=50').set(auth(accountA.token));
    expect(doctorListA.status).toBe(200);
    expect((doctorListA.body.data as any[]).map((row) => row.id)).toEqual([patientA.id]);
    expect(doctorListA.body.data[0]).toMatchObject(secretA);
    expect(JSON.stringify(doctorListA.body.data)).not.toContain('SECRET-ALLERGY-BETA');
    const doctorDetailA = await request(app).get(`/api/patients/${patientA.id}`).set(auth(accountA.token));
    expect(doctorDetailA.status).toBe(200);
    expect(doctorDetailA.body.data).toMatchObject(secretA);
    const denied = await request(app).get(`/api/patients/${patientB.id}`).set(auth(accountA.token));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('PATIENT_ACCESS_DENIED');
    expect((await request(app).get(`/api/patients/${patientB.id}`).set(auth(accountB.token))).body.data).toMatchObject(secretB);
  });

  test('treating doctors update only authorized clinical summaries with validation, audit history and optimistic concurrency', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctorA = await createDoctor(admin, dept.id, { fullName: 'Summary Doctor Alpha' });
    const doctorB = await createDoctor(admin, dept.id, { fullName: 'Summary Doctor Beta' });
    const accountA = await createDoctorAccount(admin, doctorA.id, 'summary.alpha@medora.health');
    const accountB = await createDoctorAccount(admin, doctorB.id, 'summary.beta@medora.health');

    const patient = await createPatient(admin, {
      fullName: 'Summary Patient',
      allergies: 'Shellfish',
      existingConditions: 'Migraine',
      medicalHistory: 'Tonsillectomy 2005',
    });
    const otherPatient = await createPatient(admin, { fullName: 'Unrelated Summary Patient', allergies: 'Dust' });
    await createAppointment(admin, patient.id, doctorA.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '09:00' });
    await createAppointment(admin, patient.id, doctorB.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '10:00' });

    const initial = await request(app).get(`/api/patients/${patient.id}`).set(auth(accountA.token));
    expect(initial.status).toBe(200);
    expect(initial.body.data.clinicalVersion).toBe(0);

    // Doctor A updates one field; omitted fields are preserved.
    const updateA = await request(app)
      .patch(`/api/patients/${patient.id}/clinical-summary`)
      .set(auth(accountA.token))
      .send({ version: 0, allergies: 'Penicillin' });
    expect(updateA.status).toBe(200);
    expect(updateA.body.data).toMatchObject({
      allergies: 'Penicillin',
      existingConditions: 'Migraine',
      medicalHistory: 'Tonsillectomy 2005',
      clinicalVersion: 1,
    });
    const historyRows = await dbRows<any>(
      'SELECT * FROM patient_clinical_history WHERE patient_id = ? ORDER BY version ASC',
      [patient.id],
    );
    expect(historyRows).toHaveLength(1);
    expect(historyRows[0]).toMatchObject({
      version: 1,
      previous_allergies: 'Shellfish',
      new_allergies: 'Penicillin',
      previous_existing_conditions: 'Migraine',
      new_existing_conditions: 'Migraine',
      changed_by_user_id: accountA.user.id,
      changed_by_role: 'doctor',
      doctor_id: doctorA.id,
      change_source: 'clinical_summary',
    });
    const changedFields = typeof historyRows[0].changed_fields === 'string'
      ? JSON.parse(historyRows[0].changed_fields)
      : historyRows[0].changed_fields;
    expect(changedFields).toEqual(['allergies']);

    // Audit log records the action and changed field names, never clinical values.
    const auditRows = await dbRows<any>(
      "SELECT description FROM activity_logs WHERE action = 'patient.clinical_summary_updated' AND resource_id = ?",
      [patient.id],
    );
    expect(auditRows.length).toBeGreaterThanOrEqual(1);
    const auditText = JSON.stringify(auditRows);
    expect(auditText).toContain('allergies');
    expect(auditText).not.toContain('Penicillin');
    expect(auditText).not.toContain('Tonsillectomy');

    // Doctor B has an older version and cannot silently overwrite Doctor A's update.
    const staleB = await request(app)
      .patch(`/api/patients/${patient.id}/clinical-summary`)
      .set(auth(accountB.token))
      .send({ version: 0, existingConditions: 'Chronic migraine' });
    expect(staleB.status).toBe(409);
    expect(staleB.body.error.code).toBe('CLINICAL_VERSION_CONFLICT');
    const unchanged = await request(app).get(`/api/patients/${patient.id}`).set(auth(accountB.token));
    expect(unchanged.body.data).toMatchObject({ allergies: 'Penicillin', existingConditions: 'Migraine', clinicalVersion: 1 });
    expect(await dbRows('SELECT id FROM patient_clinical_history WHERE patient_id = ?', [patient.id])).toHaveLength(1);

    const freshB = await request(app)
      .patch(`/api/patients/${patient.id}/clinical-summary`)
      .set(auth(accountB.token))
      .send({ version: 1, existingConditions: 'Chronic migraine' });
    expect(freshB.status).toBe(200);
    expect(freshB.body.data).toMatchObject({ allergies: 'Penicillin', existingConditions: 'Chronic migraine', clinicalVersion: 2 });
    const historyAfterB = await dbRows<any>('SELECT * FROM patient_clinical_history WHERE patient_id = ? ORDER BY version ASC', [patient.id]);
    expect(historyAfterB).toHaveLength(2);
    expect(historyAfterB[1]).toMatchObject({
      version: 2,
      previous_allergies: 'Penicillin',
      previous_existing_conditions: 'Migraine',
      new_existing_conditions: 'Chronic migraine',
      doctor_id: doctorB.id,
    });

    // Unauthorized doctor, staff and invalid payloads are rejected without changing data or identity.
    const denied = await request(app)
      .patch(`/api/patients/${otherPatient.id}/clinical-summary`)
      .set(auth(accountA.token))
      .send({ version: 0, allergies: 'Hacked' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('PATIENT_ACCESS_DENIED');
    const deniedLogs = await dbRows<any>("SELECT id FROM activity_logs WHERE action = 'patient.access_denied' AND user_id = ?", [accountA.user.id]);
    expect(deniedLogs.length).toBeGreaterThanOrEqual(1);
    expect((await request(app).get(`/api/patients/${otherPatient.id}`).set(auth(admin))).body.data.allergies).toBe('Dust');

    expect(
      (
        await request(app)
          .patch(`/api/patients/${patient.id}/clinical-summary`)
          .set(auth(staff))
          .send({ version: 2, allergies: 'Staff edit' })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/patients/${patient.id}/clinical-summary`)
          .set(auth(accountA.token))
          .send({ version: 2, allergies: 'New value', fullName: 'Identity Hijack' })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/patients/${patient.id}/clinical-summary`)
          .set(auth(accountA.token))
          .send({ version: 2, phone: '+86 138 0000 0000' })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/patients/${patient.id}/clinical-summary`)
          .set(auth(accountA.token))
          .send({ allergies: 'No version' })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .patch(`/api/patients/${patient.id}/clinical-summary`)
          .set(auth(admin))
          .send({ version: 1, medicalHistory: 'Stale admin version' })
      ).status,
    ).toBe(409);
    const afterInvalid = await request(app).get(`/api/patients/${patient.id}`).set(auth(admin));
    expect(afterInvalid.body.data).toMatchObject({
      fullName: 'Summary Patient',
      phone: patient.phone,
      allergies: 'Penicillin',
      existingConditions: 'Chronic migraine',
      clinicalVersion: 2,
    });

    // Administrators retain the existing full edit workflow with optimistic clinical protection.
    const adminClinical = await request(app)
      .patch(`/api/patients/${patient.id}/clinical-summary`)
      .set(auth(admin))
      .send({ version: 2, medicalHistory: 'Appendectomy 2024' });
    expect(adminClinical.status).toBe(200);
    expect(adminClinical.body.data).toMatchObject({ medicalHistory: 'Appendectomy 2024', clinicalVersion: 3 });
    const adminHistory = await dbRows<any>('SELECT * FROM patient_clinical_history WHERE patient_id = ? ORDER BY version DESC LIMIT 1', [patient.id]);
    expect(adminHistory[0]).toMatchObject({ version: 3, changed_by_user_id: 1, changed_by_role: 'admin', doctor_id: null });

    const staleAdminGeneral = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .send(patientForm(patient, { allergies: 'Stale overwrite', existingConditions: 'Stale condition', medicalHistory: 'Stale history', expectedClinicalVersion: 0 }));
    expect(staleAdminGeneral.status).toBe(409);
    expect(staleAdminGeneral.body.error.code).toBe('CLINICAL_VERSION_CONFLICT');
    const afterStaleAdmin = await request(app).get(`/api/patients/${patient.id}`).set(auth(admin));
    expect(afterStaleAdmin.body.data).toMatchObject({
      allergies: 'Penicillin',
      existingConditions: 'Chronic migraine',
      medicalHistory: 'Appendectomy 2024',
      clinicalVersion: 3,
    });

    // Admin demographic edit that omits clinical fields preserves them untouched.
    const adminDemographic = await request(app)
      .put(`/api/patients/${patient.id}`)
      .set(auth(admin))
      .send(patientForm(patient, { phone: '+86 138 0000 9666', expectedClinicalVersion: 3 }));
    expect(adminDemographic.status).toBe(200);
    expect(adminDemographic.body.data).toMatchObject({
      phone: '+86 138 0000 9666',
      allergies: 'Penicillin',
      existingConditions: 'Chronic migraine',
      medicalHistory: 'Appendectomy 2024',
      clinicalVersion: 3,
    });

    // Archived patients cannot have clinical summaries modified even by a historically authorized doctor.
    const archivedPatient = await createPatient(admin, { fullName: 'Archived Summary Patient' });
    const archivedAppt = await createAppointment(admin, archivedPatient.id, doctorA.id, {
      appointmentDate: addDaysISO(todayISO(), 5),
      startTime: '13:00',
    });
    const completed = await request(app).patch(`/api/appointments/${archivedAppt.id}/status`).set(auth(admin)).send({ status: 'completed' });
    expect(completed.status).toBe(200);
    const archive = await request(app).delete(`/api/patients/${archivedPatient.id}`).set(auth(admin));
    expect(archive.status).toBe(204);
    const archivedEdit = await request(app)
      .patch(`/api/patients/${archivedPatient.id}/clinical-summary`)
      .set(auth(accountA.token))
      .send({ version: 0, allergies: 'Archived edit' });
    expect(archivedEdit.status).toBe(409);
    expect(archivedEdit.body.error.code).toBe('PATIENT_ARCHIVED');
    expect((await request(app).get(`/api/patients/${archivedPatient.id}`).set(auth(admin))).body.data.allergies).toBeNull();
  });
});

describe('Doctor financial privacy', () => {
  test('doctor responses omit costs, rates and invoice metadata while admin/staff workflows retain them', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctor = await createDoctor(admin, dept.id, { fullName: 'Finance Privacy Doctor' });
    const account = await createDoctorAccount(admin, doctor.id, 'finance.privacy.doctor@medora.health');
    const patient = await createPatient(admin, { fullName: 'Finance Privacy Patient' });

    await createAppointment(admin, patient.id, doctor.id, { appointmentDate: addDaysISO(todayISO(), 3), startTime: '09:00' });
    const cabin = await createCabin(admin, { dailyRate: '555.00' });
    const admission = await createAdmission(admin, patient.id, cabin.id, doctor.id);
    const discharged = await request(app).post(`/api/admissions/${admission.id}/discharge`).set(auth(admin)).send({ dischargeNotes: 'Recovered' });
    expect(discharged.status).toBe(200);
    const invoice = await createInvoice(admin, patient.id, {
      admissionId: admission.id,
      includeCabinCharge: true,
      items: [{ category: 'additional_service', description: 'Finance privacy fee', quantity: 1, unitPrice: '12345.67' }],
    });
    const operation = await createOperation(admin, patient.id, doctor.id, {
      operationDate: addDaysISO(todayISO(), 25),
      startTime: '11:00',
      cost: '98765.43',
    });
    // Another patient remains in the cabin under this doctor so scoped cabin access resolves too.
    const activePatient = await createPatient(admin, { fullName: 'Finance Privacy Inpatient' });
    await createAdmission(admin, activePatient.id, cabin.id, doctor.id);
    const invoiceNumber = invoice.invoiceNumber as string;

    // Doctor admissions: no cabin rate or invoice references.
    const docAdmissions = await request(app).get('/api/admissions?limit=50').set(auth(account.token));
    expect(docAdmissions.status).toBe(200);
    expect(docAdmissions.body.data).toHaveLength(2);
    const docAdmission = (docAdmissions.body.data as any[]).find((row) => row.id === admission.id);
    expect(docAdmission).toBeTruthy();
    expect(docAdmission).not.toHaveProperty('dailyRate');
    expect(docAdmission).not.toHaveProperty('invoiceId');
    expect(docAdmission).not.toHaveProperty('invoiceNumber');
    expect(docAdmission).not.toHaveProperty('invoiceStatus');
    expect(JSON.stringify(docAdmissions.body.data)).not.toContain(invoiceNumber);
    expect(JSON.stringify(docAdmissions.body.data)).not.toContain('555.00');
    const docAdmissionDetail = await request(app).get(`/api/admissions/${admission.id}`).set(auth(account.token));
    expect(docAdmissionDetail.status).toBe(200);
    expect(docAdmissionDetail.body.data).not.toHaveProperty('dailyRate');
    expect(docAdmissionDetail.body.data).not.toHaveProperty('invoiceId');

    // Doctor operations: no cost in rows/detail and no completedValue summary; cost sorting is rejected.
    const docOperations = await request(app).get('/api/operations?limit=50').set(auth(account.token));
    expect(docOperations.status).toBe(200);
    expect(docOperations.body.data).toHaveLength(1);
    expect(docOperations.body.data[0]).not.toHaveProperty('cost');
    expect(docOperations.body.meta.summary).not.toHaveProperty('completedValue');
    expect(JSON.stringify(docOperations.body)).not.toContain('98765.43');
    const docOperationDetail = await request(app).get(`/api/operations/${operation.id}`).set(auth(account.token));
    expect(docOperationDetail.status).toBe(200);
    expect(docOperationDetail.body.data).not.toHaveProperty('cost');
    const costSort = await request(app).get('/api/operations?sortBy=cost&sortOrder=desc').set(auth(account.token));
    expect(costSort.status).toBe(403);
    expect(costSort.body.error.code).toBe('FINANCIAL_ACCESS_DENIED');

    // Doctor cabins: scoped to assigned inpatient history, no daily rate and no financial sort.
    const docCabins = await request(app).get('/api/cabins?limit=50').set(auth(account.token));
    expect(docCabins.status).toBe(200);
    expect(docCabins.body.data.map((row: any) => row.id)).toEqual([cabin.id]);
    expect(docCabins.body.data[0]).not.toHaveProperty('dailyRate');
    expect(JSON.stringify(docCabins.body)).not.toContain('555.00');
    const docCabinDetail = await request(app).get(`/api/cabins/${cabin.id}`).set(auth(account.token));
    expect(docCabinDetail.status).toBe(200);
    expect(docCabinDetail.body.data).not.toHaveProperty('dailyRate');
    const rateSort = await request(app).get('/api/cabins?sortBy=dailyRate').set(auth(account.token));
    expect(rateSort.status).toBe(403);
    expect(rateSort.body.error.code).toBe('FINANCIAL_ACCESS_DENIED');

    // Doctor patient detail strips financial fields from nested admissions/operations and invoices.
    const docPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(account.token));
    expect(docPatient.status).toBe(200);
    expect(docPatient.body.data.invoices).toEqual([]);
    expect(docPatient.body.data.admissions[0]).not.toHaveProperty('dailyRate');
    expect(docPatient.body.data.admissions[0]).not.toHaveProperty('invoiceId');
    expect(docPatient.body.data.admissions[0]).not.toHaveProperty('invoiceNumber');
    expect(docPatient.body.data.admissions[0]).not.toHaveProperty('invoiceStatus');
    expect(docPatient.body.data.operations[0]).not.toHaveProperty('cost');
    const docPatientText = JSON.stringify(docPatient.body.data);
    for (const hidden of ['98765.43', '12345.67', '555.00', invoiceNumber]) {
      expect(docPatientText).not.toContain(hidden);
    }

    // Doctor workspace, search and appointments expose no financial details either.
    const dashboard = await request(app).get('/api/dashboard/doctor').set(auth(account.token));
    expect(dashboard.status).toBe(200);
    const dashboardText = JSON.stringify(dashboard.body.data);
    for (const hidden of ['98765.43', '12345.67', '555.00', invoiceNumber, 'outstandingPayments', 'collectedRevenue']) {
      expect(dashboardText).not.toContain(hidden);
    }
    const search = await request(app).get('/api/search?q=Finance').set(auth(account.token));
    expect(search.status).toBe(200);
    expect(search.body.data.invoices).toEqual([]);
    expect(search.body.data.cabins).toEqual([]);
    expect(JSON.stringify(search.body.data)).not.toContain(invoiceNumber);
    const appts = await request(app).get('/api/appointments?limit=50').set(auth(account.token));
    expect(appts.status).toBe(200);
    expect(JSON.stringify(appts.body.data)).not.toContain(invoiceNumber);

    // Administrators and staff keep full financial data and financial sorting.
    const adminAdmission = await request(app).get(`/api/admissions/${admission.id}`).set(auth(admin));
    expect(adminAdmission.body.data).toMatchObject({
      dailyRate: '555.00',
      invoiceNumber,
      invoiceStatus: 'unpaid',
    });
    expect(adminAdmission.body.data.invoiceId).toBe(invoice.id);
    const adminOperations = await request(app).get('/api/operations?limit=50&sortBy=cost&sortOrder=desc').set(auth(admin));
    expect(adminOperations.status).toBe(200);
    expect(adminOperations.body.data[0].cost).toBe('98765.43');
    expect(adminOperations.body.meta.summary).toHaveProperty('completedValue');
    const adminCabin = await request(app).get(`/api/cabins/${cabin.id}`).set(auth(admin));
    expect(adminCabin.body.data.dailyRate).toBe('555.00');
    const staffOperations = await request(app).get('/api/operations?limit=50').set(auth(staff));
    expect(staffOperations.status).toBe(200);
    expect(staffOperations.body.data[0].cost).toBe('98765.43');
    const adminPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(admin));
    expect(adminPatient.body.data.admissions[0].dailyRate).toBe('555.00');
    expect(adminPatient.body.data.operations[0].cost).toBe('98765.43');
    expect(adminPatient.body.data.invoices.some((row: any) => row.invoiceNumber === invoiceNumber)).toBe(true);
  });
});

describe('Profile photo processing, protected caching and cleanup', () => {
  test('decodes, strips metadata, resizes to 512×512 JPEG, rejects malformed images and never caches private photos', async () => {
    const admin = await adminToken();
    const staff = await staffToken();

    const source = await sharp({ create: { width: 900, height: 600, channels: 3, background: { r: 180, g: 70, b: 90 } } })
      .jpeg()
      .withExif({ IFD0: { Make: 'SECRET-CAMERA', Model: 'GPS-LOCATION-TAG' } })
      .toBuffer();
    expect((await sharp(source).metadata()).exif).toBeDefined();

    const uploaded = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', source, { filename: 'private.jpg', contentType: 'image/jpeg' });
    expect(uploaded.status).toBe(200);
    const photoPath = uploaded.body.data.photoPath as string;
    expect(photoPath).toMatch(/^\/uploads\/users\/user-[0-9a-f-]{36}\.jpg$/);
    const storedFile = path.join(USER_PHOTO_DIR, path.basename(photoPath));
    expect(fs.existsSync(storedFile)).toBe(true);

    const served = await request(app).get('/api/users/2/photo').set(auth(staff));
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toMatch(/image\/jpeg/);
    expect(served.headers['cache-control']).toMatch(/private/);
    expect(served.headers['cache-control']).toMatch(/no-store/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    const servedMeta = await sharp(served.body as Buffer).metadata();
    expect(servedMeta.format).toBe('jpeg');
    expect(servedMeta.width).toBe(512);
    expect(servedMeta.height).toBe(512);
    expect(servedMeta.exif).toBeUndefined();
    expect(fs.readFileSync(storedFile).includes(Buffer.from('SECRET-CAMERA'))).toBe(false);

    // Incomplete/corrupted images that carry a valid PNG signature must be rejected with no orphan file.
    const realPng = await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 10, g: 120, b: 90, alpha: 1 } } }).png().toBuffer();
    const filesBefore = fs.readdirSync(USER_PHOTO_DIR).sort();
    const truncated = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', realPng.subarray(0, 24), { filename: 'broken.png', contentType: 'image/png' });
    expect(truncated.status).toBe(422);
    expect(truncated.body.error.code).toBe('INVALID_PHOTO_TYPE');
    const headerOnly = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), { filename: 'header.png', contentType: 'image/png' });
    expect(headerOnly.status).toBe(422);
    expect(headerOnly.body.error.code).toBe('INVALID_PHOTO_TYPE');

    const mismatch = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', realPng, { filename: 'spoof.jpg', contentType: 'image/jpeg' });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('INVALID_PHOTO_TYPE');

    const svg = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), {
        filename: 'payload.png',
        contentType: 'image/png',
      });
    expect(svg.status).toBe(422);

    const oversizedDimensions = await sharp({ create: { width: 8193, height: 2, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
    const dimensions = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', oversizedDimensions, { filename: 'huge-dimensions.png', contentType: 'image/png' });
    expect(dimensions.status).toBe(422);
    expect(dimensions.body.error.code).toBe('IMAGE_DIMENSIONS_TOO_LARGE');

    const oversizedBytes = Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 1);
    oversizedBytes[0] = 0xff;
    oversizedBytes[1] = 0xd8;
    oversizedBytes[2] = 0xff;
    const tooLarge = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', oversizedBytes, { filename: 'too-big.jpg', contentType: 'image/jpeg' });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe('FILE_TOO_LARGE');
    expect(fs.readdirSync(USER_PHOTO_DIR).sort()).toEqual(filesBefore);

    // WebP through a patient multipart update is accepted, normalized to JPEG and remains access-controlled.
    const patient = await createPatient(admin, { fullName: 'WebP Photo Patient' });
    const webpSource = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 10, g: 80, b: 200, alpha: 0.8 } } }).webp().toBuffer();
    const patientUpdate = request(app).put(`/api/patients/${patient.id}`).set(auth(admin));
    for (const [key, value] of Object.entries(patientForm(patient))) patientUpdate.field(key, String(value ?? ''));
    const webpUpload = await patientUpdate.attach('photo', webpSource, { filename: 'patient.webp', contentType: 'image/webp' });
    expect(webpUpload.status).toBe(200);
    const patientPhotoPath = webpUpload.body.data.photoPath as string;
    expect(patientPhotoPath).toMatch(/\.jpg$/);
    const patientPhoto = await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(admin));
    expect(patientPhoto.status).toBe(200);
    expect(patientPhoto.headers['cache-control']).toMatch(/no-store/);
    const patientMeta = await sharp(patientPhoto.body as Buffer).metadata();
    expect(patientMeta).toMatchObject({ format: 'jpeg', width: 512, height: 512 });

    // Old upload is preserved if another record still references the same managed path.
    const otherUser = await request(app)
      .post('/api/users')
      .set(auth(admin))
      .send({ fullName: 'Photo Ref User', email: 'photo.ref.user@medora.health', role: 'staff', password: 'Staff@12345' });
    expect(otherUser.status).toBe(201);
    await pool.execute('UPDATE users SET photo_path = ? WHERE id = ?', [photoPath, otherUser.body.data.user.id]);
    const replacement = await request(app)
      .put('/api/profile/photo')
      .set(auth(staff))
      .attach('photo', realPng, { filename: 'replacement.png', contentType: 'image/png' });
    expect(replacement.status).toBe(200);
    expect(replacement.body.data.photoPath).not.toBe(photoPath);
    expect(fs.existsSync(storedFile)).toBe(true);
    expect((await request(app).get('/api/users/2/photo').set(auth(staff))).headers['cache-control']).toMatch(/no-store/);
  });
});

describe('Authentication and consultation integrity', () => {
  test('archived linked doctors lose access and login until restored; consultation links reject mismatched ownership', async () => {
    const admin = await adminToken();
    const dept = await createDepartment(admin);
    const doctor = await createDoctor(admin, dept.id, { fullName: 'Archived Account Doctor' });
    const account = await createDoctorAccount(admin, doctor.id, 'archived.account.doctor@medora.health');

    const archive = await request(app).delete(`/api/doctors/${doctor.id}`).set(auth(admin));
    expect(archive.status).toBe(204);
    const meArchived = await request(app).get('/api/auth/me').set(auth(account.token));
    expect(meArchived.status).toBe(403);
    expect(meArchived.body.error.code).toBe('DOCTOR_PROFILE_UNAVAILABLE');
    const loginArchived = await loginAs('archived.account.doctor@medora.health', 'Doctor@12345');
    expect(loginArchived.status).toBe(403);
    const restore = await request(app).patch(`/api/doctors/${doctor.id}/restore`).set(auth(admin));
    expect(restore.status).toBe(200);
    expect((await loginAs('archived.account.doctor@medora.health', 'Doctor@12345')).status).toBe(200);

    // Doctor consultation link integrity across patients and appointment ownership.
    const patientOne = await createPatient(admin, { fullName: 'Consult Link Patient One' });
    const patientTwo = await createPatient(admin, { fullName: 'Consult Link Patient Two' });
    const apptOne = await createAppointment(admin, patientOne.id, doctor.id, { appointmentDate: addDaysISO(todayISO(), 4), startTime: '09:00' });
    await createAppointment(admin, patientTwo.id, doctor.id, { appointmentDate: addDaysISO(todayISO(), 4), startTime: '10:00' });
    const payload = {
      patientId: patientOne.id,
      appointmentId: apptOne.id,
      consultationAt: '2026-12-23T10:00',
      chiefComplaint: 'Follow-up review',
      clinicalObservations: 'Stable',
      diagnosis: 'Observation',
      treatmentPlan: 'Review',
    };
    const wrongAppointment = await request(app)
      .post('/api/consultations')
      .set(auth(account.token))
      .send({ ...payload, patientId: patientTwo.id });
    expect(wrongAppointment.status).toBe(422);
    const impersonation = await request(app)
      .post('/api/consultations')
      .set(auth(account.token))
      .send({ ...payload, doctorId: doctor.id + 1 });
    expect(impersonation.status).toBe(422);
    const created = await request(app).post('/api/consultations').set(auth(account.token)).send(payload);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ doctorId: doctor.id, patientId: patientOne.id, status: 'draft' });
    expect((await request(app).post('/api/consultations').set(auth(admin)).send(payload)).status).toBe(403);
    expect((await request(app).get(`/api/consultations/${created.body.data.id}`).set(auth(await staffToken()))).status).toBe(403);
    const audit = await request(app).get('/api/activity-logs?resourceType=consultation').set(auth(admin));
    expect(audit.status).toBe(200);
    expect(JSON.stringify(audit.body.data)).not.toContain('Follow-up review');
  });
});
