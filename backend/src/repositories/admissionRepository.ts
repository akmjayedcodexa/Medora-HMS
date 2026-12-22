import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type AdmissionStatus = 'admitted' | 'discharged';

export interface AdmissionRow extends RowDataPacket {
  id: number;
  admissionCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  patientPhotoPath: string | null;
  cabinId: number;
  cabinNumber: string;
  cabinType: 'general' | 'vip' | 'icu';
  floor: number;
  dailyRate: string;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  admittedAt: string;
  expectedDischargeDate: string | null;
  dischargedAt: string | null;
  status: AdmissionStatus;
  admissionReason: string;
  notes: string | null;
  dischargeNotes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  invoiceId: number | null;
  invoiceNumber: string | null;
  invoiceStatus: 'unpaid' | 'paid' | null;
}

export interface AdmissionBaseRow extends RowDataPacket {
  id: number;
  admissionCode: string;
  patientId: number;
  cabinId: number;
  doctorId: number;
  admittedAt: string;
  expectedDischargeDate: string | null;
  dischargedAt: string | null;
  status: AdmissionStatus;
  admissionReason: string;
  notes: string | null;
  dischargeNotes: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

const ADMISSION_SELECT = `
  SELECT a.id, a.admission_code AS admissionCode,
         a.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName, p.phone AS patientPhone, p.photo_path AS patientPhotoPath,
         a.cabin_id AS cabinId, c.cabin_number AS cabinNumber, c.cabin_type AS cabinType, c.floor, c.daily_rate AS dailyRate,
         a.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization,
         a.admitted_at AS admittedAt, a.expected_discharge_date AS expectedDischargeDate, a.discharged_at AS dischargedAt,
         a.status, a.admission_reason AS admissionReason, a.notes, a.discharge_notes AS dischargeNotes,
         a.created_by AS createdBy, u.full_name AS createdByName, a.created_at AS createdAt, a.updated_at AS updatedAt,
         inv.id AS invoiceId, inv.invoice_number AS invoiceNumber, inv.status AS invoiceStatus
  FROM admissions a
  INNER JOIN patients p ON p.id = a.patient_id
  INNER JOIN cabins c ON c.id = a.cabin_id
  INNER JOIN doctors d ON d.id = a.doctor_id
  LEFT JOIN users u ON u.id = a.created_by
  LEFT JOIN invoices inv ON inv.admission_id = a.id
`;

export interface ListAdmissionsFilters {
  search?: string;
  status?: AdmissionStatus;
  patientId?: number;
  doctorId?: number;
  cabinId?: number;
  from?: string;
  to?: string;
  summaryDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  admittedAt: 'a.admitted_at',
  dischargedAt: 'a.discharged_at',
  patientName: 'p.full_name',
  cabinNumber: 'c.cabin_number',
  doctorName: 'd.full_name',
  status: 'a.status',
  createdAt: 'a.created_at',
  admissionCode: 'a.admission_code',
};

export async function listAdmissions(
  filters: ListAdmissionsFilters,
  db: DbConnection = pool,
): Promise<{ rows: AdmissionRow[]; total: number; summary: { admitted: number; discharged: number } }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push('a.status = ?');
    params.push(filters.status);
  }
  if (filters.patientId) {
    where.push('a.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.doctorId) {
    where.push('a.doctor_id = ?');
    params.push(filters.doctorId);
  }
  if (filters.cabinId) {
    where.push('a.cabin_id = ?');
    params.push(filters.cabinId);
  }
  if (filters.from) {
    where.push('a.admitted_at >= ?');
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    where.push('a.admitted_at <= ?');
    params.push(`${filters.to} 23:59:59`);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(a.admission_code LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR c.cabin_number LIKE ? OR d.full_name LIKE ?)');
    params.push(like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'admittedAt'] ?? 'a.admitted_at';
  const sortExpr = sortColumn === 'a.discharged_at' ? 'a.discharged_at IS NULL, a.discharged_at' : sortColumn;
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<AdmissionRow>(
    db,
    `${ADMISSION_SELECT} ${whereSql}
     ORDER BY ${sortExpr} ${direction}, a.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total
     FROM admissions a
     INNER JOIN patients p ON p.id = a.patient_id
     INNER JOIN cabins c ON c.id = a.cabin_id
     INNER JOIN doctors d ON d.id = a.doctor_id
     ${whereSql}`,
    params,
  );
  const summaryRows = filters.summaryDoctorId
    ? await queryRows<RowDataPacket & { admitted: number; discharged: number }>(
        db,
        `SELECT COALESCE(SUM(status = 'admitted'), 0) AS admitted, COALESCE(SUM(status = 'discharged'), 0) AS discharged
         FROM admissions WHERE doctor_id = ?`,
        [filters.summaryDoctorId],
      )
    : await queryRows<RowDataPacket & { admitted: number; discharged: number }>(
        db,
        `SELECT COALESCE(SUM(status = 'admitted'), 0) AS admitted, COALESCE(SUM(status = 'discharged'), 0) AS discharged FROM admissions`,
      );
  return {
    rows,
    total: Number(countRows[0]?.total ?? 0),
    summary: { admitted: Number(summaryRows[0]?.admitted ?? 0), discharged: Number(summaryRows[0]?.discharged ?? 0) },
  };
}

export async function findAdmissionById(id: number, db: DbConnection = pool): Promise<AdmissionRow | null> {
  const rows = await queryRows<AdmissionRow>(db, `${ADMISSION_SELECT} WHERE a.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findAdmissionBaseById(id: number, db: DbConnection = pool): Promise<AdmissionBaseRow | null> {
  const rows = await queryRows<AdmissionBaseRow>(
    db,
    `SELECT a.id, a.admission_code AS admissionCode, a.patient_id AS patientId, a.cabin_id AS cabinId, a.doctor_id AS doctorId,
            a.admitted_at AS admittedAt, a.expected_discharge_date AS expectedDischargeDate, a.discharged_at AS dischargedAt,
            a.status, a.admission_reason AS admissionReason, a.notes, a.discharge_notes AS dischargeNotes,
            a.created_by AS createdBy, a.created_at AS createdAt, a.updated_at AS updatedAt
     FROM admissions a WHERE a.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findAdmissionBaseForUpdate(id: number, db: DbConnection): Promise<AdmissionBaseRow | null> {
  const rows = await queryRows<AdmissionBaseRow>(
    db,
    `SELECT a.id, a.admission_code AS admissionCode, a.patient_id AS patientId, a.cabin_id AS cabinId, a.doctor_id AS doctorId,
            a.admitted_at AS admittedAt, a.expected_discharge_date AS expectedDischargeDate, a.discharged_at AS dischargedAt,
            a.status, a.admission_reason AS admissionReason, a.notes, a.discharge_notes AS dischargeNotes,
            a.created_by AS createdBy, a.created_at AS createdAt, a.updated_at AS updatedAt
     FROM admissions a WHERE a.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findActiveAdmissionByPatient(patientId: number, db: DbConnection = pool): Promise<AdmissionBaseRow | null> {
  const rows = await queryRows<AdmissionBaseRow>(
    db,
    `SELECT a.id, a.admission_code AS admissionCode, a.patient_id AS patientId, a.cabin_id AS cabinId, a.doctor_id AS doctorId,
            a.admitted_at AS admittedAt, a.expected_discharge_date AS expectedDischargeDate, a.discharged_at AS dischargedAt,
            a.status, a.admission_reason AS admissionReason, a.notes, a.discharge_notes AS dischargeNotes,
            a.created_by AS createdBy, a.created_at AS createdAt, a.updated_at AS updatedAt
     FROM admissions a WHERE a.patient_id = ? AND a.status = 'admitted' LIMIT 1`,
    [patientId],
  );
  return rows[0] ?? null;
}

export async function insertAdmission(
  data: {
    admissionCode: string;
    patientId: number;
    cabinId: number;
    doctorId: number;
    expectedDischargeDate: string | null;
    admissionReason: string;
    notes: string | null;
    createdBy: number | null;
  },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO admissions (admission_code, patient_id, cabin_id, doctor_id, admitted_at, expected_discharge_date, status, admission_reason, notes, created_by)
     VALUES (?, ?, ?, ?, NOW(), ?, 'admitted', ?, ?, ?)`,
    [
      data.admissionCode,
      data.patientId,
      data.cabinId,
      data.doctorId,
      data.expectedDischargeDate,
      data.admissionReason,
      data.notes,
      data.createdBy,
    ],
  );
  return result.insertId;
}

export async function markAdmissionDischarged(id: number, dischargeNotes: string | null, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    "UPDATE admissions SET status = 'discharged', discharged_at = NOW(), discharge_notes = ? WHERE id = ?",
    [dischargeNotes, id],
  );
}
