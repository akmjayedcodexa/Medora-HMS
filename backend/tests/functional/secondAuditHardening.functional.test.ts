import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '../../src/app';
import { closePool, pool } from '../../src/config/db';
import { DOCTOR_PHOTO_DIR, PATIENT_PHOTO_DIR, USER_PHOTO_DIR } from '../../src/config/uploads';
import * as profilePhotoModule from '../../src/utils/profilePhoto';
import { addDaysISO, todayISO } from '../../src/utils/schedule';
import { ensureTestDatabase, resetTestData, TEST_PASSWORDS } from '../helpers/testDatabase';

const app = createApp();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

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
    .send({ name: `Second Audit Unit ${n}`, code: `SA${n}`, description: 'Second audit hardening', location: 'Building T · Level 1' });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createDoctor(token: string, departmentId: number, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/doctors')
    .set(auth(token))
    .send({
      fullName: `Second Audit Doctor ${n}`,
      licenseNumber: `LIC-SA-${n}`,
      departmentId,
      specialization: 'Internal Medicine',
      qualifications: 'MBBS, MD',
      email: `second.audit.doctor.${n}@medora.health`,
      phone: '+86 25 5550 8300',
      availabilityStatus: 'available',
      joinedDate: '2021-06-15',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createDoctorAccount(admin: string, doctorId: number, email: string) {
  const created = await request(app)
    .post('/api/users')
    .set(auth(admin))
    .send({ fullName: 'Doctor', email, role: 'doctor', doctorId, password: 'Doctor@12345' });
  expect(created.status).toBe(201);
  const login = await loginAs(email, 'Doctor@12345');
  expect(login.status).toBe(200);
  return { user: created.body.data.user, token: login.body.data.accessToken as string };
}

async function createPatient(token: string, overrides: Record<string, unknown> = {}) {
  const n = suffix();
  const res = await request(app)
    .post('/api/patients')
    .set(auth(token))
    .send({
      fullName: `Second Audit Patient ${n}`,
      dateOfBirth: '1990-05-10',
      gender: 'female',
      phone: `+86 138 0000 7${n.slice(-3)}`,
      email: `second.audit.patient.${n}@example.com`,
      address: '12 Second Audit Avenue, Xuanwu District, Nanjing',
      bloodGroup: 'A+',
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
    .send({ cabinNumber: `SAC-${n}`, floor: 2, cabinType: 'general', dailyRate: '450.00', notes: 'Second audit cabin', ...overrides });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createAppointment(token: string, patientId: number, doctorId: number, overrides: Record<string, unknown> = {}) {
  const res = await request(app)
    .post('/api/appointments')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      appointmentDate: addDaysISO(todayISO(), 3),
      startTime: '09:00',
      durationMinutes: 30,
      reason: 'Second audit appointment',
      ...overrides,
    });
  expect([200, 201]).toContain(res.status);
  return res.body.data;
}

async function createAdmission(
  token: string,
  patientId: number,
  cabinId: number,
  doctorId: number,
  overrides: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post('/api/admissions')
    .set(auth(token))
    .send({ patientId, cabinId, doctorId, admissionReason: 'Second audit observation', ...overrides });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function createOperation(
  token: string,
  patientId: number,
  doctorId: number,
  overrides: Record<string, unknown> = {},
) {
  const n = suffix();
  const res = await request(app)
    .post('/api/operations')
    .set(auth(token))
    .send({
      patientId,
      doctorId,
      operationName: `Second audit procedure ${n}`,
      operationDate: addDaysISO(todayISO(), 30),
      startTime: '10:00',
      durationMinutes: 60,
      cost: '1000.00',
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
    emergencyContactName: patient.emergencyContactName ?? '',
    emergencyContactPhone: patient.emergencyContactPhone ?? '',
    ...overrides,
  };
}

function appendFields(req: request.Test, fields: Record<string, unknown>): request.Test {
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    req = req.field(key, String(value));
  }
  return req;
}

async function updatePatientWithPhoto(token: string, patient: any, overrides: Record<string, unknown> = {}) {
  let req = request(app).put(`/api/patients/${patient.id}`).set(auth(token));
  req = appendFields(req, patientForm(patient, overrides));
  return req.attach('photo', PNG, { filename: 'patient.png', contentType: 'image/png' });
}

async function updateDoctorWithPhoto(token: string, doctor: any, overrides: Record<string, unknown> = {}) {
  let req = request(app).put(`/api/doctors/${doctor.id}`).set(auth(token));
  req = appendFields(req, {
    fullName: doctor.fullName,
    licenseNumber: doctor.licenseNumber,
    departmentId: doctor.departmentId,
    specialization: doctor.specialization,
    qualifications: doctor.qualifications,
    email: doctor.email ?? '',
    phone: doctor.phone,
    joinedDate: doctor.joinedDate,
    ...overrides,
  });
  return req.attach('photo', PNG, { filename: 'doctor.png', contentType: 'image/png' });
}

async function updateUserWithPhoto(token: string, user: { id: number; fullName: string; email: string; role: string }) {
  return request(app)
    .put(`/api/users/${user.id}`)
    .set(auth(token))
    .field('fullName', user.fullName)
    .field('email', user.email)
    .field('role', user.role)
    .attach('photo', PNG, { filename: 'user.png', contentType: 'image/png' });
}

function fileFor(kind: 'patient' | 'doctor' | 'user', photoPath: string): string {
  const dir = kind === 'patient' ? PATIENT_PHOTO_DIR : kind === 'doctor' ? DOCTOR_PHOTO_DIR : USER_PHOTO_DIR;
  return path.join(dir, path.basename(photoPath));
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
  jest.restoreAllMocks();
  await resetTestData();
});

describe('Post-commit photo cleanup safety', () => {
  test('committed replacements survive simulated old-file cleanup failures across patient, doctor, staff and admin workflows', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    // Patient update: initial upload then replacement with cleanup failure.
    const patient = await createPatient(admin, { fullName: 'Photo Recovery Patient' });
    const patientFirst = await updatePatientWithPhoto(admin, patient);
    expect(patientFirst.status).toBe(200);
    const patientPath1 = patientFirst.body.data.photoPath as string;
    expect(fs.existsSync(fileFor('patient', patientPath1))).toBe(true);

    const deleteSpy = jest.spyOn(profilePhotoModule, 'deleteManagedProfilePhoto').mockRejectedValueOnce(new Error('simulated cleanup failure'));
    const patientSecond = await updatePatientWithPhoto(admin, patient, { phone: '+86 138 0000 9991' });
    expect(patientSecond.status).toBe(200);
    const patientPath2 = patientSecond.body.data.photoPath as string;
    expect(patientPath2).not.toBe(patientPath1);
    expect(fs.existsSync(fileFor('patient', patientPath2))).toBe(true);
    expect(fs.existsSync(fileFor('patient', patientPath1))).toBe(true);
    expect(deleteSpy).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Post-commit cleanup skipped'));
    expect((await request(app).get(`/api/patients/${patient.id}/photo`).set(auth(admin))).status).toBe(200);
    deleteSpy.mockRestore();

    // Doctor update: initial upload then replacement with cleanup failure.
    const dept = await createDepartment(admin);
    const doctor = await createDoctor(admin, dept.id, { fullName: 'Photo Recovery Doctor' });
    const doctorFirst = await updateDoctorWithPhoto(admin, doctor);
    expect(doctorFirst.status).toBe(200);
    const doctorPath1 = doctorFirst.body.data.photoPath as string;
    expect(fs.existsSync(fileFor('doctor', doctorPath1))).toBe(true);
    const doctorDeleteSpy = jest.spyOn(profilePhotoModule, 'deleteManagedProfilePhoto').mockRejectedValueOnce(new Error('simulated doctor cleanup failure'));
    const doctorSecond = await updateDoctorWithPhoto(admin, doctor, { phone: '+86 25 5550 9992' });
    expect(doctorSecond.status).toBe(200);
    const doctorPath2 = doctorSecond.body.data.photoPath as string;
    expect(doctorPath2).not.toBe(doctorPath1);
    expect(fs.existsSync(fileFor('doctor', doctorPath2))).toBe(true);
    expect(fs.existsSync(fileFor('doctor', doctorPath1))).toBe(true);
    expect(doctorDeleteSpy).toHaveBeenCalledTimes(1);
    expect((await request(app).get(`/api/doctors/${doctor.id}`).set(auth(admin))).body.data.photoPath).toBe(doctorPath2);
    doctorDeleteSpy.mockRestore();

    // Administrator editing a staff account: cleanup failure must keep the new committed photo.
    const staffFirst = await updateUserWithPhoto(admin, { id: 2, fullName: 'Test Staff Member', email: 'staff@medora.health', role: 'staff' });
    expect(staffFirst.status).toBe(200);
    const userPath1 = staffFirst.body.data.photoPath as string;
    expect(fs.existsSync(fileFor('user', userPath1))).toBe(true);
    const userDeleteSpy = jest.spyOn(profilePhotoModule, 'deleteManagedProfilePhoto').mockRejectedValueOnce(new Error('simulated user cleanup failure'));
    const staffSecond = await updateUserWithPhoto(admin, { id: 2, fullName: 'Test Staff Member', email: 'staff@medora.health', role: 'staff' });
    expect(staffSecond.status).toBe(200);
    const userPath2 = staffSecond.body.data.photoPath as string;
    expect(userPath2).not.toBe(userPath1);
    expect(fs.existsSync(fileFor('user', userPath2))).toBe(true);
    expect(fs.existsSync(fileFor('user', userPath1))).toBe(true);
    expect(userDeleteSpy).toHaveBeenCalledTimes(1);
    expect((await request(app).get('/api/users/2/photo').set(auth(admin))).status).toBe(200);
    userDeleteSpy.mockRestore();

    // Staff self-service profile photo replacement and removal with cleanup failure.
    const selfFirst = await request(app).put('/api/profile/photo').set(auth(staff)).attach('photo', PNG, { filename: 'self1.png', contentType: 'image/png' });
    expect(selfFirst.status).toBe(200);
    const selfPath1 = selfFirst.body.data.photoPath as string;
    const selfDeleteSpy = jest.spyOn(profilePhotoModule, 'deleteManagedProfilePhoto').mockRejectedValueOnce(new Error('simulated self cleanup failure'));
    const selfSecond = await request(app).put('/api/profile/photo').set(auth(staff)).attach('photo', PNG, { filename: 'self2.png', contentType: 'image/png' });
    expect(selfSecond.status).toBe(200);
    const selfPath2 = selfSecond.body.data.photoPath as string;
    expect(selfPath2).not.toBe(selfPath1);
    expect(fs.existsSync(fileFor('user', selfPath2))).toBe(true);
    expect(fs.existsSync(fileFor('user', selfPath1))).toBe(true);
    expect(selfDeleteSpy).toHaveBeenCalledTimes(1);
    selfDeleteSpy.mockRestore();

    const removeCleanupSpy = jest.spyOn(profilePhotoModule, 'deleteManagedProfilePhoto').mockRejectedValueOnce(new Error('simulated removal cleanup failure'));
    const removed = await request(app).delete('/api/profile/photo').set(auth(staff));
    expect(removed.status).toBe(200);
    expect(removed.body.data.photoPath).toBeNull();
    expect(fs.existsSync(fileFor('user', selfPath2))).toBe(true);
    expect(removeCleanupSpy).toHaveBeenCalledTimes(1);
    removeCleanupSpy.mockRestore();

    // Failed database transaction still removes the newly uploaded orphan and keeps the request rejected.
    const archivePatient = await createPatient(admin, { fullName: 'Orphan Cleanup Patient' });
    expect((await request(app).delete(`/api/patients/${archivePatient.id}`).set(auth(admin))).status).toBe(204);
    const filesBefore = fs.existsSync(PATIENT_PHOTO_DIR) ? fs.readdirSync(PATIENT_PHOTO_DIR).sort() : [];
    const failedUpdate = await updatePatientWithPhoto(admin, archivePatient);
    expect(failedUpdate.status).toBe(409);
    expect(failedUpdate.body.error.code).toBe('PATIENT_ARCHIVED');
    const filesAfter = fs.existsSync(PATIENT_PHOTO_DIR) ? fs.readdirSync(PATIENT_PHOTO_DIR).sort() : [];
    expect(filesAfter).toEqual(filesBefore);
  });
});

describe('Staff clinical free-text privacy', () => {
  test('staff list/detail/nested responses hide admission, discharge, operation and appointment notes while admin/doctor access is preserved', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctor = await createDoctor(admin, dept.id, { fullName: 'Clinical Notes Doctor' });
    const doctorAccount = await createDoctorAccount(admin, doctor.id, 'clinical.notes.doctor@medora.health');
    const patient = await createPatient(admin, { fullName: 'Clinical Notes Patient' });

    const secretApptNote = 'SECRET-APPOINTMENT-NOTE';
    const secretAdmissionNote = 'SECRET-ADMISSION-NOTE';
    const secretDischargeNote = 'SECRET-DISCHARGE-NOTE';
    const secretOperationNote = 'SECRET-OPERATION-NOTE';

    const appointment = await createAppointment(admin, patient.id, doctor.id, {
      appointmentDate: addDaysISO(todayISO(), 3),
      startTime: '09:00',
      reason: 'Routine clinical review',
      notes: secretApptNote,
    });
    const operation = await createOperation(admin, patient.id, doctor.id, {
      operationDate: addDaysISO(todayISO(), 30),
      startTime: '10:00',
      cost: '1200.00',
      notes: secretOperationNote,
    });
    const cabin = await createCabin(admin);
    const admission = await createAdmission(admin, patient.id, cabin.id, doctor.id, {
      admissionReason: 'Post-procedure observation',
      notes: secretAdmissionNote,
    });
    const adminDischarge = await request(app)
      .post(`/api/admissions/${admission.id}/discharge`)
      .set(auth(admin))
      .send({ dischargeNotes: secretDischargeNote });
    expect(adminDischarge.status).toBe(200);
    expect(adminDischarge.body.data).toMatchObject({ notes: secretAdmissionNote, dischargeNotes: secretDischargeNote });

    const secrets = [secretApptNote, secretAdmissionNote, secretDischargeNote, secretOperationNote];

    // Staff appointment list/detail hide internal notes but keep operational reason; admin/doctor see notes.
    const staffAppts = await request(app).get('/api/appointments?limit=50').set(auth(staff));
    expect(staffAppts.status).toBe(200);
    const staffAppt = (staffAppts.body.data as any[]).find((row) => row.id === appointment.id);
    expect(staffAppt.reason).toBe('Routine clinical review');
    expect(staffAppt).not.toHaveProperty('notes');
    for (const secret of secrets) expect(JSON.stringify(staffAppts.body)).not.toContain(secret);
    expect((await request(app).get(`/api/appointments/${appointment.id}`).set(auth(staff))).body.data).not.toHaveProperty('notes');
    expect((await request(app).get(`/api/appointments/${appointment.id}`).set(auth(admin))).body.data.notes).toBe(secretApptNote);
    expect((await request(app).get(`/api/appointments/${appointment.id}`).set(auth(doctorAccount.token))).body.data.notes).toBe(secretApptNote);

    // Staff admission list/detail hide admission notes and discharge summary; admin/doctor see them.
    const staffAdmissions = await request(app).get('/api/admissions?limit=50').set(auth(staff));
    expect(staffAdmissions.status).toBe(200);
    const staffAdmission = (staffAdmissions.body.data as any[]).find((row) => row.id === admission.id);
    expect(staffAdmission.admissionReason).toBe('Post-procedure observation');
    expect(staffAdmission).not.toHaveProperty('notes');
    expect(staffAdmission).not.toHaveProperty('dischargeNotes');
    expect(JSON.stringify(staffAdmissions.body)).not.toContain(secretAdmissionNote);
    expect(JSON.stringify(staffAdmissions.body)).not.toContain(secretDischargeNote);
    const staffAdmissionDetail = await request(app).get(`/api/admissions/${admission.id}`).set(auth(staff));
    expect(staffAdmissionDetail.body.data).not.toHaveProperty('notes');
    expect(staffAdmissionDetail.body.data).not.toHaveProperty('dischargeNotes');
    expect((await request(app).get(`/api/admissions/${admission.id}`).set(auth(admin))).body.data).toMatchObject({
      notes: secretAdmissionNote,
      dischargeNotes: secretDischargeNote,
    });
    expect((await request(app).get(`/api/admissions/${admission.id}`).set(auth(doctorAccount.token))).body.data).toMatchObject({
      notes: secretAdmissionNote,
      dischargeNotes: secretDischargeNote,
    });

    // Staff operation list/detail hide pre-operative notes; admin/doctor see them.
    const staffOps = await request(app).get('/api/operations?limit=50').set(auth(staff));
    expect(staffOps.status).toBe(200);
    const staffOp = (staffOps.body.data as any[]).find((row) => row.id === operation.id);
    expect(staffOp).not.toHaveProperty('notes');
    expect(staffOp.cost).toBe('1200.00');
    expect(JSON.stringify(staffOps.body)).not.toContain(secretOperationNote);
    expect((await request(app).get(`/api/operations/${operation.id}`).set(auth(staff))).body.data).not.toHaveProperty('notes');
    expect((await request(app).get(`/api/operations/${operation.id}`).set(auth(admin))).body.data.notes).toBe(secretOperationNote);
    expect((await request(app).get(`/api/operations/${operation.id}`).set(auth(doctorAccount.token))).body.data.notes).toBe(secretOperationNote);

    // Staff patient profile and nested history omit every clinical note secret; admin/doctor retain them.
    const staffPatient = await request(app).get(`/api/patients/${patient.id}`).set(auth(staff));
    expect(staffPatient.status).toBe(200);
    const staffPatientText = JSON.stringify(staffPatient.body.data);
    for (const secret of secrets) expect(staffPatientText).not.toContain(secret);
    expect(staffPatient.body.data.consultations).toEqual([]);
    expect(staffPatient.body.data.appointments.length).toBeGreaterThanOrEqual(1);
    expect(staffPatient.body.data.appointments[0]).not.toHaveProperty('notes');
    expect(staffPatient.body.data.admissions[0]).not.toHaveProperty('notes');
    expect(staffPatient.body.data.admissions[0]).not.toHaveProperty('dischargeNotes');
    expect(staffPatient.body.data.operations[0]).not.toHaveProperty('notes');
    const doctorPatientText = JSON.stringify((await request(app).get(`/api/patients/${patient.id}`).set(auth(doctorAccount.token))).body.data);
    for (const secret of [secretAdmissionNote, secretDischargeNote, secretOperationNote]) expect(doctorPatientText).toContain(secret);
    const adminPatientText = JSON.stringify((await request(app).get(`/api/patients/${patient.id}`).set(auth(admin))).body.data);
    for (const secret of [secretAdmissionNote, secretDischargeNote, secretOperationNote]) expect(adminPatientText).toContain(secret);

    // Search and dashboard never leak notes.
    const search = await request(app).get('/api/search?q=Clinical Notes').set(auth(staff));
    expect(search.status).toBe(200);
    for (const secret of secrets) expect(JSON.stringify(search.body)).not.toContain(secret);
    const dashboard = await request(app).get('/api/dashboard').set(auth(staff));
    expect(dashboard.status).toBe(200);
    for (const secret of secrets) expect(JSON.stringify(dashboard.body)).not.toContain(secret);

    // Staff can update schedules while notes are omitted (preserved), but cannot add/change/clear clinical notes.
    const staffReschedule = await request(app)
      .put(`/api/appointments/${appointment.id}`)
      .set(auth(staff))
      .send({
        patientId: patient.id,
        doctorId: doctor.id,
        appointmentDate: addDaysISO(todayISO(), 4),
        startTime: '11:00',
        durationMinutes: 30,
        reason: 'Routine clinical review rescheduled',
      });
    expect(staffReschedule.status).toBe(200);
    expect(staffReschedule.body.data).not.toHaveProperty('notes');
    expect((await request(app).get(`/api/appointments/${appointment.id}`).set(auth(admin))).body.data.notes).toBe(secretApptNote);

    for (const attempt of [
      { notes: 'STAFF-APPT-NOTE-CHANGE' },
      { notes: null },
    ]) {
      const response = await request(app)
        .put(`/api/appointments/${appointment.id}`)
        .set(auth(staff))
        .send({
          patientId: patient.id,
          doctorId: doctor.id,
          appointmentDate: addDaysISO(todayISO(), 4),
          startTime: '11:00',
          durationMinutes: 30,
          reason: 'Routine clinical review rescheduled',
          ...attempt,
        });
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('CLINICAL_NOTE_RESTRICTED');
    }
    const staffApptCreateWithNote = await request(app).post('/api/appointments').set(auth(staff)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: addDaysISO(todayISO(), 5),
      startTime: '12:00',
      durationMinutes: 30,
      reason: 'Staff booking with note attempt',
      notes: 'STAFF-BOOKING-NOTE',
    });
    expect(staffApptCreateWithNote.status).toBe(403);
    const staffApptCreate = await request(app).post('/api/appointments').set(auth(staff)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      appointmentDate: addDaysISO(todayISO(), 5),
      startTime: '12:00',
      durationMinutes: 30,
      reason: 'Staff booking without clinical note',
    });
    expect(staffApptCreate.status).toBe(201);
    expect(staffApptCreate.body.data).not.toHaveProperty('notes');

    const staffOpUpdate = await request(app)
      .put(`/api/operations/${operation.id}`)
      .set(auth(staff))
      .send({
        patientId: patient.id,
        doctorId: doctor.id,
        operationName: operation.operationName,
        operationDate: operation.operationDate.slice(0, 10),
        startTime: '11:00',
        durationMinutes: 60,
        cost: '1300.00',
      });
    expect(staffOpUpdate.status).toBe(200);
    expect(staffOpUpdate.body.data).not.toHaveProperty('notes');
    expect(staffOpUpdate.body.data.cost).toBe('1300.00');
    expect((await request(app).get(`/api/operations/${operation.id}`).set(auth(admin))).body.data.notes).toBe(secretOperationNote);
    for (const notes of ['STAFF-OP-NOTE-CHANGE', null]) {
      const attempt = await request(app)
        .put(`/api/operations/${operation.id}`)
        .set(auth(staff))
        .send({
          patientId: patient.id,
          doctorId: doctor.id,
          operationName: operation.operationName,
          operationDate: operation.operationDate.slice(0, 10),
          startTime: '11:00',
          durationMinutes: 60,
          cost: '1300.00',
          notes,
        });
      expect(attempt.status).toBe(403);
      expect(attempt.body.error.code).toBe('CLINICAL_NOTE_RESTRICTED');
    }
    const staffOpCreateWithNote = await request(app).post('/api/operations').set(auth(staff)).send({
      patientId: patient.id,
      doctorId: doctor.id,
      operationName: 'Staff operation note attempt',
      operationDate: addDaysISO(todayISO(), 32),
      startTime: '10:00',
      durationMinutes: 60,
      cost: '500.00',
      notes: 'STAFF-OP-CREATE-NOTE',
    });
    expect(staffOpCreateWithNote.status).toBe(403);

    // Staff admission/discharge writes with clinical notes are restricted; note-free workflow still succeeds.
    const patientTwo = await createPatient(admin, { fullName: 'Staff Note Restriction Patient' });
    const cabinTwo = await createCabin(admin);
    const staffAdmissionWithNote = await request(app).post('/api/admissions').set(auth(staff)).send({
      patientId: patientTwo.id,
      cabinId: cabinTwo.id,
      doctorId: doctor.id,
      admissionReason: 'Observation',
      notes: 'STAFF-ADMISSION-NOTE',
    });
    expect(staffAdmissionWithNote.status).toBe(403);
    expect((await request(app).get(`/api/patients/${patientTwo.id}`).set(auth(admin))).body.data.status).toBe('active');
    const staffAdmissionCreated = await request(app).post('/api/admissions').set(auth(staff)).send({
      patientId: patientTwo.id,
      cabinId: cabinTwo.id,
      doctorId: doctor.id,
      admissionReason: 'Observation',
    });
    expect(staffAdmissionCreated.status).toBe(201);
    expect(staffAdmissionCreated.body.data).not.toHaveProperty('notes');
    const staffDischargeWithNote = await request(app)
      .post(`/api/admissions/${staffAdmissionCreated.body.data.id}/discharge`)
      .set(auth(staff))
      .send({ dischargeNotes: 'STAFF-DISCHARGE-SUMMARY' });
    expect(staffDischargeWithNote.status).toBe(403);
    const staffDischarge = await request(app)
      .post(`/api/admissions/${staffAdmissionCreated.body.data.id}/discharge`)
      .set(auth(staff))
      .send({});
    expect(staffDischarge.status).toBe(200);
    expect(staffDischarge.body.data).not.toHaveProperty('dischargeNotes');
    expect(staffDischarge.body.data.status).toBe('discharged');
  });
});

describe('Historical notification patient context', () => {
  test('appointment and operation reassignment hides unrelated historical patient notifications while preserving authorized history', async () => {
    const admin = await adminToken();
    const staff = await staffToken();
    const dept = await createDepartment(admin);
    const doctorA = await createDoctor(admin, dept.id, { fullName: 'Notification Context Doctor A' });
    const doctorB = await createDoctor(admin, dept.id, { fullName: 'Notification Context Doctor B' });
    const accountA = await createDoctorAccount(admin, doctorA.id, 'notif.context.a@medora.health');
    const accountB = await createDoctorAccount(admin, doctorB.id, 'notif.context.b@medora.health');

    // --- Appointment reassignment, original patient loses care relationship ---
    const apptPatientOriginal = await createPatient(admin, { fullName: 'NOTIF-APPT-ORIGINAL' });
    const apptPatientNew = await createPatient(admin, { fullName: 'NOTIF-APPT-REASSIGNED' });
    const apptDate = addDaysISO(todayISO(), 3);
    const appt = await createAppointment(admin, apptPatientOriginal.id, doctorA.id, {
      appointmentDate: apptDate,
      startTime: '09:00',
      reason: 'Appointment context test',
    });
    const apptNotif = (await dbRows<any>(
      "SELECT id, patient_id, resource_id FROM notifications WHERE user_id = ? AND type = 'appointment_booked' AND resource_id = ? ORDER BY id DESC LIMIT 1",
      [accountA.user.id, appt.id],
    ))[0];
    expect(apptNotif).toBeTruthy();
    expect(Number(apptNotif.patient_id)).toBe(apptPatientOriginal.id);
    expect((await request(app).get('/api/notifications?limit=50').set(auth(accountA.token))).body.data.some((n: any) => n.message.includes('NOTIF-APPT-ORIGINAL'))).toBe(true);

    const reassignedAppt = await request(app)
      .put(`/api/appointments/${appt.id}`)
      .set(auth(admin))
      .send({
        patientId: apptPatientNew.id,
        doctorId: doctorA.id,
        appointmentDate: apptDate,
        startTime: '09:00',
        durationMinutes: 30,
        reason: 'Appointment reassigned to another patient',
      });
    expect(reassignedAppt.status).toBe(200);
    expect(reassignedAppt.body.data.patientId).toBe(apptPatientNew.id);

    const listAfterApptReassign = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listAfterApptReassign.status).toBe(200);
    expect(JSON.stringify(listAfterApptReassign.body.data)).not.toContain('NOTIF-APPT-ORIGINAL');
    expect(listAfterApptReassign.body.data.some((n: any) => n.id === apptNotif.id)).toBe(false);
    expect(listAfterApptReassign.body.meta.unreadCount).toBe((listAfterApptReassign.body.data as any[]).filter((n) => !n.isRead).length);
    expect((await request(app).patch(`/api/notifications/${apptNotif.id}/read`).set(auth(accountA.token))).status).toBe(404);

    // Doctor B must never see Doctor A's assignment notifications.
    const listB = await request(app).get('/api/notifications?limit=50').set(auth(accountB.token));
    expect(listB.status).toBe(200);
    expect(JSON.stringify(listB.body.data)).not.toContain('NOTIF-APPT');

    // Staff retain the original administrative notification after clinical reassignment.
    const staffNotifications = await request(app).get('/api/notifications?limit=50').set(auth(staff));
    expect(staffNotifications.status).toBe(200);
    expect(JSON.stringify(staffNotifications.body.data)).toContain('NOTIF-APPT-ORIGINAL');

    // --- Appointment reassignment, original patient remains authorized through another appointment ---
    const preservedApptPatient = await createPatient(admin, { fullName: 'NOTIF-APPT-STILL-AUTHORIZED' });
    const preservedApptNewPatient = await createPatient(admin, { fullName: 'NOTIF-APPT-MOVED-TO' });
    const preservedTargetAppt = await createAppointment(admin, preservedApptPatient.id, doctorA.id, {
      appointmentDate: addDaysISO(todayISO(), 4),
      startTime: '09:00',
      reason: 'Target appointment for context preservation',
    });
    await createAppointment(admin, preservedApptPatient.id, doctorA.id, {
      appointmentDate: addDaysISO(todayISO(), 5),
      startTime: '09:00',
      reason: 'Ongoing care relation',
    });
    const preservedApptNotif = (await dbRows<any>(
      "SELECT id, patient_id FROM notifications WHERE user_id = ? AND type = 'appointment_booked' AND resource_id = ? ORDER BY id DESC LIMIT 1",
      [accountA.user.id, preservedTargetAppt.id],
    ))[0];
    expect(Number(preservedApptNotif.patient_id)).toBe(preservedApptPatient.id);
    const reassignPreservedAppt = await request(app)
      .put(`/api/appointments/${preservedTargetAppt.id}`)
      .set(auth(admin))
      .send({
        patientId: preservedApptNewPatient.id,
        doctorId: doctorA.id,
        appointmentDate: addDaysISO(todayISO(), 4),
        startTime: '09:00',
        durationMinutes: 30,
        reason: 'Reassigned while another care relation remains',
      });
    expect(reassignPreservedAppt.status).toBe(200);
    const listAfterPreservedAppt = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listAfterPreservedAppt.body.data.some((n: any) => n.id === preservedApptNotif.id && n.message.includes('NOTIF-APPT-STILL-AUTHORIZED'))).toBe(true);

    // --- Operation reassignment, original patient loses care relationship ---
    const opPatientOriginal = await createPatient(admin, { fullName: 'NOTIF-OP-ORIGINAL' });
    const opPatientNew = await createPatient(admin, { fullName: 'NOTIF-OP-REASSIGNED' });
    const opDate = addDaysISO(todayISO(), 6);
    const operation = await createOperation(admin, opPatientOriginal.id, doctorA.id, {
      operationDate: opDate,
      startTime: '10:00',
      operationName: 'Notification context procedure',
    });
    const opNotif = (await dbRows<any>(
      "SELECT id, patient_id FROM notifications WHERE user_id = ? AND type = 'operation_scheduled' AND resource_id = ? ORDER BY id DESC LIMIT 1",
      [accountA.user.id, operation.id],
    ))[0];
    expect(Number(opNotif.patient_id)).toBe(opPatientOriginal.id);
    const reassignedOp = await request(app)
      .put(`/api/operations/${operation.id}`)
      .set(auth(admin))
      .send({
        patientId: opPatientNew.id,
        doctorId: doctorA.id,
        operationName: 'Notification context procedure',
        operationDate: opDate,
        startTime: '10:00',
        durationMinutes: 60,
        cost: '1000.00',
      });
    expect(reassignedOp.status).toBe(200);
    expect(reassignedOp.body.data.patientId).toBe(opPatientNew.id);
    const listAfterOpReassign = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(JSON.stringify(listAfterOpReassign.body.data)).not.toContain('NOTIF-OP-ORIGINAL');
    expect(listAfterOpReassign.body.data.some((n: any) => n.id === opNotif.id)).toBe(false);
    expect((await request(app).patch(`/api/notifications/${opNotif.id}/read`).set(auth(accountA.token))).status).toBe(404);

    // --- Operation reassignment, original patient still authorized via another appointment ---
    const preservedOpPatient = await createPatient(admin, { fullName: 'NOTIF-OP-STILL-AUTHORIZED' });
    const preservedOpNewPatient = await createPatient(admin, { fullName: 'NOTIF-OP-MOVED-TO' });
    await createAppointment(admin, preservedOpPatient.id, doctorA.id, {
      appointmentDate: addDaysISO(todayISO(), 7),
      startTime: '09:00',
      reason: 'Ongoing care relation for operation context',
    });
    const preservedOp = await createOperation(admin, preservedOpPatient.id, doctorA.id, {
      operationDate: addDaysISO(todayISO(), 8),
      startTime: '10:00',
      operationName: 'Preserved notification operation',
    });
    const preservedOpNotif = (await dbRows<any>(
      "SELECT id, patient_id FROM notifications WHERE user_id = ? AND type = 'operation_scheduled' AND resource_id = ? ORDER BY id DESC LIMIT 1",
      [accountA.user.id, preservedOp.id],
    ))[0];
    expect(Number(preservedOpNotif.patient_id)).toBe(preservedOpPatient.id);
    const reassignPreservedOp = await request(app)
      .put(`/api/operations/${preservedOp.id}`)
      .set(auth(admin))
      .send({
        patientId: preservedOpNewPatient.id,
        doctorId: doctorA.id,
        operationName: 'Preserved notification operation',
        operationDate: addDaysISO(todayISO(), 8),
        startTime: '10:00',
        durationMinutes: 60,
        cost: '1000.00',
      });
    expect(reassignPreservedOp.status).toBe(200);
    const listAfterPreservedOp = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listAfterPreservedOp.body.data.some((n: any) => n.id === preservedOpNotif.id && n.message.includes('NOTIF-OP-STILL-AUTHORIZED'))).toBe(true);

    // Insert a legacy notification with verifiable resource metadata but no original patient context: hidden from Doctor.
    const [legacyInsert] = await pool.execute(
      `INSERT INTO notifications (user_id, type, title, message, link, resource_type, resource_id, patient_id)
       VALUES (?, 'appointment_booked', 'Legacy missing patient context', 'Legacy message', '/appointments', 'appointment', ?, NULL)`,
      [accountA.user.id, appt.id],
    );
    const legacyId = Number((legacyInsert as { insertId: number }).insertId);
    const listWithLegacy = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(listWithLegacy.body.data.some((n: any) => n.id === legacyId)).toBe(false);
    expect(listWithLegacy.body.meta.unreadCount).toBe((listWithLegacy.body.data as any[]).filter((n) => !n.isRead).length);
    expect((await request(app).patch(`/api/notifications/${legacyId}/read`).set(auth(accountA.token))).status).toBe(404);

    // Mark-all only marks authorized rows; hidden reassigned and legacy rows remain unread in storage.
    const markAll = await request(app).post('/api/notifications/read-all').set(auth(accountA.token));
    expect(markAll.status).toBe(200);
    const afterMarkAll = await request(app).get('/api/notifications?limit=50').set(auth(accountA.token));
    expect(afterMarkAll.body.meta.unreadCount).toBe(0);
    expect((afterMarkAll.body.data as any[]).every((n) => n.isRead)).toBe(true);
    const hiddenRows = await dbRows<{ id: number; is_read: number }>(
      'SELECT id, is_read FROM notifications WHERE id IN (?, ?, ?)',
      [apptNotif.id, opNotif.id, legacyId],
    );
    expect(hiddenRows).toHaveLength(3);
    expect(hiddenRows.every((row) => Number(row.is_read) === 0)).toBe(true);
  });
});
