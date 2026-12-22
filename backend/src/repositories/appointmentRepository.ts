import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type AppointmentStatus = 'scheduled' | 'completed' | 'cancelled' | 'no_show';

export interface AppointmentRow extends RowDataPacket {
  id: number;
  appointmentCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  patientPhotoPath: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  departmentId: number;
  departmentName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentBaseRow extends RowDataPacket {
  id: number;
  appointmentCode: string;
  patientId: number;
  doctorId: number;
  departmentId: number;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string;
  notes: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

const APPOINTMENT_SELECT = `
  SELECT a.id, a.appointment_code AS appointmentCode,
         a.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName, p.phone AS patientPhone, p.photo_path AS patientPhotoPath,
         a.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization,
         a.department_id AS departmentId, dep.name AS departmentName,
         a.appointment_date AS appointmentDate, a.start_time AS startTime, a.end_time AS endTime,
         a.status, a.reason, a.notes, a.created_by AS createdBy, u.full_name AS createdByName,
         a.created_at AS createdAt, a.updated_at AS updatedAt
  FROM appointments a
  INNER JOIN patients p ON p.id = a.patient_id
  INNER JOIN doctors d ON d.id = a.doctor_id
  INNER JOIN departments dep ON dep.id = a.department_id
  LEFT JOIN users u ON u.id = a.created_by
`;

export interface ListAppointmentsFilters {
  search?: string;
  status?: AppointmentStatus;
  doctorId?: number;
  patientId?: number;
  departmentId?: number;
  from?: string;
  to?: string;
  summaryDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  appointmentDate: 'a.appointment_date',
  startTime: 'a.start_time',
  patientName: 'p.full_name',
  doctorName: 'd.full_name',
  departmentName: 'dep.name',
  status: 'a.status',
  createdAt: 'a.created_at',
  appointmentCode: 'a.appointment_code',
};

export async function listAppointments(
  filters: ListAppointmentsFilters,
  db: DbConnection = pool,
): Promise<{ rows: AppointmentRow[]; total: number; summary: { scheduled: number; completed: number; cancelled: number; noShow: number } }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push('a.status = ?');
    params.push(filters.status);
  }
  if (filters.doctorId) {
    where.push('a.doctor_id = ?');
    params.push(filters.doctorId);
  }
  if (filters.patientId) {
    where.push('a.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.departmentId) {
    where.push('a.department_id = ?');
    params.push(filters.departmentId);
  }
  if (filters.from) {
    where.push('a.appointment_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('a.appointment_date <= ?');
    params.push(filters.to);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(a.appointment_code LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR d.full_name LIKE ? OR a.reason LIKE ?)');
    params.push(like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'appointmentDate'] ?? 'a.appointment_date';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<AppointmentRow>(
    db,
    `${APPOINTMENT_SELECT} ${whereSql}
     ORDER BY ${sortColumn} ${direction}, a.start_time ${direction}, a.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  // The count query uses the same joins because filters reference joined tables.
  const countJoined = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total
     FROM appointments a
     INNER JOIN patients p ON p.id = a.patient_id
     INNER JOIN doctors d ON d.id = a.doctor_id
     INNER JOIN departments dep ON dep.id = a.department_id
     ${whereSql}`,
    params,
  );
  const summaryRows = filters.summaryDoctorId
    ? await queryRows<RowDataPacket & { scheduled: number; completed: number; cancelled: number; noShow: number }>(
        db,
        `SELECT
           COALESCE(SUM(status = 'scheduled'), 0) AS scheduled,
           COALESCE(SUM(status = 'completed'), 0) AS completed,
           COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
           COALESCE(SUM(status = 'no_show'), 0) AS noShow
         FROM appointments WHERE doctor_id = ?`,
        [filters.summaryDoctorId],
      )
    : await queryRows<RowDataPacket & { scheduled: number; completed: number; cancelled: number; noShow: number }>(
        db,
        `SELECT
           SUM(status = 'scheduled') AS scheduled,
           SUM(status = 'completed') AS completed,
           SUM(status = 'cancelled') AS cancelled,
           SUM(status = 'no_show') AS noShow
         FROM appointments`,
      );
  const s = summaryRows[0];
  return {
    rows,
    total: Number(countJoined[0]?.total ?? 0),
    summary: {
      scheduled: Number(s?.scheduled ?? 0),
      completed: Number(s?.completed ?? 0),
      cancelled: Number(s?.cancelled ?? 0),
      noShow: Number(s?.noShow ?? 0),
    },
  };
}

export async function findAppointmentById(id: number, db: DbConnection = pool): Promise<AppointmentRow | null> {
  const rows = await queryRows<AppointmentRow>(db, `${APPOINTMENT_SELECT} WHERE a.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findAppointmentBaseById(id: number, db: DbConnection = pool): Promise<AppointmentBaseRow | null> {
  const rows = await queryRows<AppointmentBaseRow>(
    db,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.patient_id AS patientId, a.doctor_id AS doctorId,
            a.department_id AS departmentId, a.appointment_date AS appointmentDate, a.start_time AS startTime,
            a.end_time AS endTime, a.status, a.reason, a.notes, a.created_by AS createdBy,
            a.created_at AS createdAt, a.updated_at AS updatedAt
     FROM appointments a WHERE a.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findAppointmentBaseForUpdate(id: number, db: DbConnection): Promise<AppointmentBaseRow | null> {
  const rows = await queryRows<AppointmentBaseRow>(
    db,
    `SELECT a.id, a.appointment_code AS appointmentCode, a.patient_id AS patientId, a.doctor_id AS doctorId,
            a.department_id AS departmentId, a.appointment_date AS appointmentDate, a.start_time AS startTime,
            a.end_time AS endTime, a.status, a.reason, a.notes, a.created_by AS createdBy,
            a.created_at AS createdAt, a.updated_at AS updatedAt
     FROM appointments a WHERE a.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function insertAppointment(
  data: {
    appointmentCode: string;
    patientId: number;
    doctorId: number;
    departmentId: number;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    reason: string;
    notes: string | null;
    createdBy: number | null;
  },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO appointments (appointment_code, patient_id, doctor_id, department_id, appointment_date, start_time, end_time, status, reason, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?)`,
    [
      data.appointmentCode,
      data.patientId,
      data.doctorId,
      data.departmentId,
      data.appointmentDate,
      data.startTime,
      data.endTime,
      data.reason,
      data.notes,
      data.createdBy,
    ],
  );
  return result.insertId;
}

export async function updateAppointmentRow(
  id: number,
  data: {
    patientId: number;
    doctorId: number;
    departmentId: number;
    appointmentDate: string;
    startTime: string;
    endTime: string;
    reason: string;
    notes: string | null;
  },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `UPDATE appointments
     SET patient_id = ?, doctor_id = ?, department_id = ?, appointment_date = ?, start_time = ?, end_time = ?, reason = ?, notes = ?
     WHERE id = ?`,
    [data.patientId, data.doctorId, data.departmentId, data.appointmentDate, data.startTime, data.endTime, data.reason, data.notes, id],
  );
}

export async function updateAppointmentStatus(id: number, status: AppointmentStatus, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE appointments SET status = ? WHERE id = ?', [status, id]);
}

export async function countAppointmentsInRange(from: string, to: string, db: DbConnection = pool): Promise<number> {
  const rows = await queryRows<RowDataPacket & { total: number }>(
    db,
    'SELECT COUNT(*) AS total FROM appointments WHERE appointment_date BETWEEN ? AND ?',
    [from, to],
  );
  return Number(rows[0]?.total ?? 0);
}
