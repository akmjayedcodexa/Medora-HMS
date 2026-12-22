import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type ConsultationStatus = 'draft' | 'finalized';

export interface ConsultationRow extends RowDataPacket {
  id: number;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  doctorPhotoPath: string | null;
  appointmentId: number | null;
  appointmentCode: string | null;
  admissionId: number | null;
  admissionCode: string | null;
  consultationAt: string;
  chiefComplaint: string;
  clinicalObservations: string | null;
  diagnosis: string | null;
  treatmentPlan: string | null;
  followUpDate: string | null;
  additionalNotes: string | null;
  status: ConsultationStatus;
  finalizedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultationBaseRow extends RowDataPacket {
  id: number;
  patientId: number;
  doctorId: number;
  appointmentId: number | null;
  admissionId: number | null;
  consultationAt: string;
  chiefComplaint: string;
  clinicalObservations: string | null;
  diagnosis: string | null;
  treatmentPlan: string | null;
  followUpDate: string | null;
  additionalNotes: string | null;
  status: ConsultationStatus;
  finalizedAt: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultationRevisionRow extends RowDataPacket {
  id: number;
  consultationId: number;
  version: number;
  snapshot: string;
  reason: string;
  changedBy: number | null;
  changedByName: string | null;
  changedAt: string;
}

const CONSULTATION_SELECT = `
  SELECT c.id, c.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
         p.photo_path AS patientPhotoPath,
         c.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization,
         d.photo_path AS doctorPhotoPath,
         c.appointment_id AS appointmentId, a.appointment_code AS appointmentCode,
         c.admission_id AS admissionId, adm.admission_code AS admissionCode,
         c.consultation_at AS consultationAt, c.chief_complaint AS chiefComplaint,
         c.clinical_observations AS clinicalObservations, c.diagnosis, c.treatment_plan AS treatmentPlan,
         c.follow_up_date AS followUpDate, c.additional_notes AS additionalNotes,
         c.status, c.finalized_at AS finalizedAt, c.created_by AS createdBy,
         c.created_at AS createdAt, c.updated_at AS updatedAt
  FROM consultations c
  INNER JOIN patients p ON p.id = c.patient_id
  INNER JOIN doctors d ON d.id = c.doctor_id
  LEFT JOIN appointments a ON a.id = c.appointment_id
  LEFT JOIN admissions adm ON adm.id = c.admission_id
`;

export interface ListConsultationsFilters {
  patientId?: number;
  doctorId?: number;
  authorizedDoctorId?: number;
  status?: ConsultationStatus;
  search?: string;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export async function listConsultations(
  filters: ListConsultationsFilters,
  db: DbConnection = pool,
): Promise<{ rows: ConsultationRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.patientId) {
    where.push('c.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.doctorId) {
    where.push('c.doctor_id = ?');
    params.push(filters.doctorId);
  }
  if (filters.authorizedDoctorId) {
    where.push(`c.patient_id IN (
      SELECT patient_id FROM appointments WHERE doctor_id = ? AND status <> 'cancelled'
      UNION SELECT patient_id FROM admissions WHERE doctor_id = ?
      UNION SELECT patient_id FROM operations WHERE doctor_id = ? AND status <> 'cancelled'
      UNION SELECT patient_id FROM consultations WHERE doctor_id = ?
    )`);
    params.push(filters.authorizedDoctorId, filters.authorizedDoctorId, filters.authorizedDoctorId, filters.authorizedDoctorId);
  }
  if (filters.status) {
    where.push('c.status = ?');
    params.push(filters.status);
  }
  if (filters.from) {
    where.push('c.consultation_at >= ?');
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    where.push('c.consultation_at <= ?');
    params.push(`${filters.to} 23:59:59`);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(c.chief_complaint LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR d.full_name LIKE ?)');
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await queryRows<ConsultationRow>(
    db,
    `${CONSULTATION_SELECT} ${whereSql} ORDER BY c.consultation_at DESC, c.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM consultations c
     INNER JOIN patients p ON p.id = c.patient_id
     INNER JOIN doctors d ON d.id = c.doctor_id
     ${whereSql}`,
    params,
  );
  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function listConsultationsByPatient(patientId: number, db: DbConnection = pool): Promise<ConsultationRow[]> {
  return queryRows<ConsultationRow>(
    db,
    `${CONSULTATION_SELECT} WHERE c.patient_id = ? ORDER BY c.consultation_at DESC, c.id DESC`,
    [patientId],
  );
}

export async function findConsultationById(id: number, db: DbConnection = pool): Promise<ConsultationRow | null> {
  const rows = await queryRows<ConsultationRow>(db, `${CONSULTATION_SELECT} WHERE c.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findConsultationBaseForUpdate(id: number, db: DbConnection): Promise<ConsultationBaseRow | null> {
  const rows = await queryRows<ConsultationBaseRow>(
    db,
    `SELECT c.id, c.patient_id AS patientId, c.doctor_id AS doctorId, c.appointment_id AS appointmentId,
            c.admission_id AS admissionId, c.consultation_at AS consultationAt, c.chief_complaint AS chiefComplaint,
            c.clinical_observations AS clinicalObservations, c.diagnosis, c.treatment_plan AS treatmentPlan,
            c.follow_up_date AS followUpDate, c.additional_notes AS additionalNotes, c.status,
            c.finalized_at AS finalizedAt, c.created_by AS createdBy, c.created_at AS createdAt, c.updated_at AS updatedAt
     FROM consultations c WHERE c.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export interface ConsultationContentInput {
  appointmentId: number | null;
  admissionId: number | null;
  consultationAt: string;
  chiefComplaint: string;
  clinicalObservations: string | null;
  diagnosis: string | null;
  treatmentPlan: string | null;
  followUpDate: string | null;
  additionalNotes: string | null;
}

export async function insertConsultation(
  data: ConsultationContentInput & { patientId: number; doctorId: number; status: ConsultationStatus; createdBy: number | null },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO consultations
       (patient_id, doctor_id, appointment_id, admission_id, consultation_at, chief_complaint,
        clinical_observations, diagnosis, treatment_plan, follow_up_date, additional_notes, status, finalized_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(? = 'finalized', NOW(), NULL), ?)`,
    [
      data.patientId,
      data.doctorId,
      data.appointmentId,
      data.admissionId,
      data.consultationAt,
      data.chiefComplaint,
      data.clinicalObservations,
      data.diagnosis,
      data.treatmentPlan,
      data.followUpDate,
      data.additionalNotes,
      data.status,
      data.status,
      data.createdBy,
    ],
  );
  return result.insertId;
}

export async function updateConsultationContent(id: number, data: ConsultationContentInput, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    `UPDATE consultations
     SET appointment_id = ?, admission_id = ?, consultation_at = ?, chief_complaint = ?, clinical_observations = ?,
         diagnosis = ?, treatment_plan = ?, follow_up_date = ?, additional_notes = ?
     WHERE id = ?`,
    [
      data.appointmentId,
      data.admissionId,
      data.consultationAt,
      data.chiefComplaint,
      data.clinicalObservations,
      data.diagnosis,
      data.treatmentPlan,
      data.followUpDate,
      data.additionalNotes,
      id,
    ],
  );
}

export async function finalizeConsultationRow(id: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, "UPDATE consultations SET status = 'finalized', finalized_at = NOW() WHERE id = ?", [id]);
}

export async function latestRevisionVersion(consultationId: number, db: DbConnection = pool): Promise<number> {
  const rows = await queryRows<RowDataPacket & { version: number | null }>(
    db,
    'SELECT MAX(version) AS version FROM consultation_revisions WHERE consultation_id = ?',
    [consultationId],
  );
  return Number(rows[0]?.version ?? 0);
}

export async function insertConsultationRevision(
  data: { consultationId: number; version: number; snapshot: string; reason: string; changedBy: number | null },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `INSERT INTO consultation_revisions (consultation_id, version, snapshot, reason, changed_by)
     VALUES (?, ?, ?, ?, ?)`,
    [data.consultationId, data.version, data.snapshot, data.reason, data.changedBy],
  );
}

export async function listConsultationRevisions(consultationId: number, db: DbConnection = pool): Promise<ConsultationRevisionRow[]> {
  return queryRows<ConsultationRevisionRow>(
    db,
    `SELECT r.id, r.consultation_id AS consultationId, r.version, r.snapshot, r.reason,
            r.changed_by AS changedBy, u.full_name AS changedByName, r.changed_at AS changedAt
     FROM consultation_revisions r
     LEFT JOIN users u ON u.id = r.changed_by
     WHERE r.consultation_id = ?
     ORDER BY r.version DESC, r.id DESC`,
    [consultationId],
  );
}
