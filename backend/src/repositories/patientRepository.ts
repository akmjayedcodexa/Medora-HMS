import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type PatientStatus = 'active' | 'admitted' | 'discharged' | 'archived';
export type PatientGender = 'male' | 'female' | 'other';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';

export interface PatientRow extends RowDataPacket {
  id: number;
  patientCode: string;
  fullName: string;
  dateOfBirth: string;
  gender: PatientGender;
  phone: string;
  email: string | null;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  photoPath: string | null;
  allergies: string | null;
  existingConditions: string | null;
  medicalHistory: string | null;
  clinicalVersion: number;
  status: PatientStatus;
  archivedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

const PATIENT_COLUMNS = `
  p.id, p.patient_code AS patientCode, p.full_name AS fullName, p.date_of_birth AS dateOfBirth,
  p.gender, p.phone, p.email, p.address, p.blood_group AS bloodGroup,
  p.emergency_contact_name AS emergencyContactName, p.emergency_contact_phone AS emergencyContactPhone,
  p.photo_path AS photoPath, p.allergies, p.existing_conditions AS existingConditions, p.medical_history AS medicalHistory,
  p.clinical_version AS clinicalVersion, p.status, p.archived_at AS archivedAt, p.created_by AS createdBy,
  p.created_at AS createdAt, p.updated_at AS updatedAt
`;

/** SQL predicate selecting patients inside a doctor's authorized care relationships (4 doctorId params). */
export const DOCTOR_PATIENT_SCOPE_SQL = `p.id IN (
  SELECT patient_id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM admissions WHERE doctor_id = ?
  UNION SELECT patient_id FROM operations WHERE doctor_id = ? AND status <> 'cancelled'
  UNION SELECT patient_id FROM consultations WHERE doctor_id = ?
)`;

export interface ListPatientsFilters {
  search?: string;
  status?: PatientStatus;
  gender?: PatientGender;
  authorizedDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  fullName: 'p.full_name',
  patientCode: 'p.patient_code',
  createdAt: 'p.created_at',
  dateOfBirth: 'p.date_of_birth',
  status: 'p.status',
};

export async function listPatients(
  filters: ListPatientsFilters,
  db: DbConnection = pool,
): Promise<{ rows: PatientRow[]; total: number; summary: Record<string, number> }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push('p.status = ?');
    params.push(filters.status);
  } else {
    where.push("p.status <> 'archived'");
  }
  if (filters.authorizedDoctorId) {
    where.push(DOCTOR_PATIENT_SCOPE_SQL);
    params.push(filters.authorizedDoctorId, filters.authorizedDoctorId, filters.authorizedDoctorId, filters.authorizedDoctorId);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(p.full_name LIKE ? OR p.patient_code LIKE ? OR p.phone LIKE ?)');
    params.push(like, like, like);
  }
  if (filters.gender) {
    where.push('p.gender = ?');
    params.push(filters.gender);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'createdAt'] ?? 'p.created_at';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<PatientRow>(
    db,
    `SELECT ${PATIENT_COLUMNS} FROM patients p ${whereSql} ORDER BY ${sortColumn} ${direction}, p.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(db, `SELECT COUNT(*) AS total FROM patients p ${whereSql}`, params);
  const summaryParams: unknown[] = [];
  let summaryWhere = '';
  if (filters.authorizedDoctorId) {
    summaryWhere = `WHERE ${DOCTOR_PATIENT_SCOPE_SQL}`;
    summaryParams.push(
      filters.authorizedDoctorId,
      filters.authorizedDoctorId,
      filters.authorizedDoctorId,
      filters.authorizedDoctorId,
    );
  }
  const summaryRows = await queryRows<RowDataPacket & { status: string; total: number }>(
    db,
    `SELECT p.status, COUNT(*) AS total FROM patients p ${summaryWhere} GROUP BY p.status`,
    summaryParams,
  );
  const summary: Record<string, number> = { active: 0, admitted: 0, discharged: 0, archived: 0, totalRegistered: 0 };
  for (const row of summaryRows) {
    summary[row.status] = Number(row.total);
    if (row.status !== 'archived') summary.totalRegistered += Number(row.total);
  }
  return { rows, total: Number(countRows[0]?.total ?? 0), summary };
}

export async function findPatientById(id: number, db: DbConnection = pool): Promise<PatientRow | null> {
  const rows = await queryRows<PatientRow>(db, `SELECT ${PATIENT_COLUMNS} FROM patients p WHERE p.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

/** Row-level lock used by admission/discharge transactions. */
export async function findPatientForUpdate(id: number, db: DbConnection): Promise<PatientRow | null> {
  const rows = await queryRows<PatientRow>(db, `SELECT ${PATIENT_COLUMNS} FROM patients p WHERE p.id = ? LIMIT 1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export interface PatientMutableFields {
  fullName: string;
  dateOfBirth: string;
  gender: PatientGender;
  phone: string;
  email: string | null;
  address: string;
  bloodGroup: BloodGroup;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  photoPath?: string | null;
  allergies?: string | null;
  existingConditions?: string | null;
  medicalHistory?: string | null;
}

export async function insertPatient(
  data: PatientMutableFields & { patientCode: string; createdBy: number | null },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO patients (patient_code, full_name, date_of_birth, gender, phone, email, address, blood_group,
                           emergency_contact_name, emergency_contact_phone, photo_path, allergies, existing_conditions,
                           medical_history, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
    [
      data.patientCode,
      data.fullName,
      data.dateOfBirth,
      data.gender,
      data.phone,
      data.email,
      data.address,
      data.bloodGroup,
      data.emergencyContactName,
      data.emergencyContactPhone,
      data.photoPath ?? null,
      data.allergies ?? null,
      data.existingConditions ?? null,
      data.medicalHistory ?? null,
      data.createdBy,
    ],
  );
  return result.insertId;
}

export async function updatePatientRow(
  id: number,
  data: PatientMutableFields & {
    photoPath: string | null;
    allergies: string | null;
    existingConditions: string | null;
    medicalHistory: string | null;
    clinicalVersion: number;
  },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `UPDATE patients SET full_name = ?, date_of_birth = ?, gender = ?, phone = ?, email = ?, address = ?, blood_group = ?,
                         emergency_contact_name = ?, emergency_contact_phone = ?, photo_path = ?, allergies = ?,
                         existing_conditions = ?, medical_history = ?, clinical_version = ?
     WHERE id = ?`,
    [
      data.fullName,
      data.dateOfBirth,
      data.gender,
      data.phone,
      data.email,
      data.address,
      data.bloodGroup,
      data.emergencyContactName,
      data.emergencyContactPhone,
      data.photoPath,
      data.allergies,
      data.existingConditions,
      data.medicalHistory,
      data.clinicalVersion,
      id,
    ],
  );
}

/** Narrowly scoped update of only the three clinical-summary fields with optimistic locking. */
export async function updatePatientClinicalFields(
  id: number,
  data: { allergies: string | null; existingConditions: string | null; medicalHistory: string | null; clinicalVersion: number },
  expectedVersion: number,
  db: DbConnection = pool,
): Promise<boolean> {
  const result = await executeStatement(
    db,
    `UPDATE patients
     SET allergies = ?, existing_conditions = ?, medical_history = ?, clinical_version = ?
     WHERE id = ? AND clinical_version = ?`,
    [data.allergies, data.existingConditions, data.medicalHistory, data.clinicalVersion, id, expectedVersion],
  );
  return result.affectedRows > 0;
}

export interface PatientClinicalHistoryInput {
  patientId: number;
  version: number;
  previous: { allergies: string | null; existingConditions: string | null; medicalHistory: string | null };
  next: { allergies: string | null; existingConditions: string | null; medicalHistory: string | null };
  changedFields: string[];
  changedByUserId: number | null;
  changedByRole: 'admin' | 'doctor';
  doctorId: number | null;
  changeSource: 'clinical_summary' | 'patient_update';
}

export async function insertPatientClinicalHistory(data: PatientClinicalHistoryInput, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    `INSERT INTO patient_clinical_history
       (patient_id, version, previous_allergies, previous_existing_conditions, previous_medical_history,
        new_allergies, new_existing_conditions, new_medical_history, changed_fields,
        changed_by_user_id, changed_by_role, doctor_id, change_source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.patientId,
      data.version,
      data.previous.allergies,
      data.previous.existingConditions,
      data.previous.medicalHistory,
      data.next.allergies,
      data.next.existingConditions,
      data.next.medicalHistory,
      JSON.stringify(data.changedFields),
      data.changedByUserId,
      data.changedByRole,
      data.doctorId,
      data.changeSource,
    ],
  );
}

export async function listPatientClinicalHistory(patientId: number, db: DbConnection = pool): Promise<RowDataPacket[]> {
  return queryRows<RowDataPacket>(
    db,
    `SELECT id, patient_id AS patientId, version, previous_allergies AS previousAllergies,
            previous_existing_conditions AS previousExistingConditions, previous_medical_history AS previousMedicalHistory,
            new_allergies AS newAllergies, new_existing_conditions AS newExistingConditions,
            new_medical_history AS newMedicalHistory, changed_fields AS changedFields,
            changed_by_user_id AS changedByUserId, changed_by_role AS changedByRole,
            doctor_id AS doctorId, change_source AS changeSource, changed_at AS changedAt
     FROM patient_clinical_history WHERE patient_id = ? ORDER BY version DESC, id DESC`,
    [patientId],
  );
}

export async function updatePatientStatus(id: number, status: PatientStatus, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE patients SET status = ? WHERE id = ?', [status, id]);
}

export async function setPatientArchived(id: number, archived: boolean, db: DbConnection = pool): Promise<void> {
  if (archived) {
    await executeStatement(db, "UPDATE patients SET status = 'archived', archived_at = NOW() WHERE id = ?", [id]);
  } else {
    await executeStatement(db, "UPDATE patients SET status = 'active', archived_at = NULL WHERE id = ?", [id]);
  }
}

export async function countPatientArchiveBlockers(
  id: number,
  db: DbConnection = pool,
): Promise<{ activeAdmission: number; upcomingAppointments: number; scheduledOperations: number; unpaidInvoices: number }> {
  const rows = await queryRows<
    RowDataPacket & { activeAdmission: number; upcomingAppointments: number; scheduledOperations: number; unpaidInvoices: number }
  >(
    db,
    `SELECT
       (SELECT COUNT(*) FROM admissions WHERE patient_id = ? AND status = 'admitted') AS activeAdmission,
       (SELECT COUNT(*) FROM appointments WHERE patient_id = ? AND status = 'scheduled' AND appointment_date >= CURDATE()) AS upcomingAppointments,
       (SELECT COUNT(*) FROM operations WHERE patient_id = ? AND status = 'scheduled' AND operation_date >= CURDATE()) AS scheduledOperations,
       (SELECT COUNT(*) FROM invoices WHERE patient_id = ? AND status = 'unpaid') AS unpaidInvoices`,
    [id, id, id, id],
  );
  const row = rows[0];
  return {
    activeAdmission: Number(row?.activeAdmission ?? 0),
    upcomingAppointments: Number(row?.upcomingAppointments ?? 0),
    scheduledOperations: Number(row?.scheduledOperations ?? 0),
    unpaidInvoices: Number(row?.unpaidInvoices ?? 0),
  };
}

export async function getPatientClinicalHistory(
  patientId: number,
  db: DbConnection = pool,
  options: { includeBilling?: boolean } = {},
): Promise<{
  appointments: RowDataPacket[];
  admissions: RowDataPacket[];
  operations: RowDataPacket[];
  invoices: RowDataPacket[];
}> {
  const appointments = await queryRows<RowDataPacket>(
    db,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.appointment_date AS appointmentDate,
            a.start_time AS startTime, a.end_time AS endTime, a.status, a.reason,
            a.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization,
            a.department_id AS departmentId, dep.name AS departmentName
     FROM appointments a
     INNER JOIN doctors d ON d.id = a.doctor_id
     INNER JOIN departments dep ON dep.id = a.department_id
     WHERE a.patient_id = ?
     ORDER BY a.appointment_date DESC, a.start_time DESC`,
    [patientId],
  );
  const admissions = await queryRows<RowDataPacket>(
    db,
    `SELECT a.id, a.admission_code AS admissionCode, a.admitted_at AS admittedAt, a.expected_discharge_date AS expectedDischargeDate,
            a.discharged_at AS dischargedAt, a.status, a.admission_reason AS admissionReason, a.notes, a.discharge_notes AS dischargeNotes,
            a.cabin_id AS cabinId, c.cabin_number AS cabinNumber, c.cabin_type AS cabinType, c.floor, c.daily_rate AS dailyRate,
            d.id AS doctorId, d.full_name AS doctorName,
            inv.id AS invoiceId, inv.invoice_number AS invoiceNumber, inv.status AS invoiceStatus
     FROM admissions a
     INNER JOIN cabins c ON c.id = a.cabin_id
     INNER JOIN doctors d ON d.id = a.doctor_id
     LEFT JOIN invoices inv ON inv.admission_id = a.id
     WHERE a.patient_id = ?
     ORDER BY a.admitted_at DESC`,
    [patientId],
  );
  const operations = await queryRows<RowDataPacket>(
    db,
    `SELECT o.id, o.operation_code AS operationCode, o.operation_name AS operationName, o.operation_date AS operationDate,
            o.start_time AS startTime, o.end_time AS endTime, o.cost, o.status, o.notes,
            o.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization
     FROM operations o INNER JOIN doctors d ON d.id = o.doctor_id
     WHERE o.patient_id = ?
     ORDER BY o.operation_date DESC, o.start_time DESC`,
    [patientId],
  );
  const invoices =
    options.includeBilling === false
      ? []
      : await queryRows<RowDataPacket>(
          db,
          `SELECT inv.id, inv.invoice_number AS invoiceNumber,
                  inv.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
                  inv.admission_id AS admissionId, a.admission_code AS admissionCode,
                  inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt, inv.notes,
                  CAST(COALESCE(t.total, 0) AS DECIMAL(12,2)) AS totalAmount,
                  CAST(COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS amountPaid,
                  CAST(COALESCE(t.total, 0) - COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS balanceDue,
                  inv.created_at AS createdAt, inv.updated_at AS updatedAt
           FROM invoices inv
           INNER JOIN patients p ON p.id = inv.patient_id
           LEFT JOIN admissions a ON a.id = inv.admission_id
           LEFT JOIN (SELECT invoice_id, SUM(quantity * unit_price) AS total FROM invoice_items GROUP BY invoice_id) t ON t.invoice_id = inv.id
           LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM invoice_payments GROUP BY invoice_id) pay ON pay.invoice_id = inv.id
           WHERE inv.patient_id = ?
           ORDER BY inv.issued_date DESC, inv.id DESC`,
          [patientId],
        );
  return { appointments, admissions, operations, invoices };
}
