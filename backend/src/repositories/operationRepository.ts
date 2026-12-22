import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type OperationStatus = 'scheduled' | 'completed' | 'cancelled';

export interface OperationRow extends RowDataPacket {
  id: number;
  operationCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  doctorId: number;
  doctorName: string;
  doctorSpecialization: string;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  cost: string;
  status: OperationStatus;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OperationBaseRow extends RowDataPacket {
  id: number;
  operationCode: string;
  patientId: number;
  doctorId: number;
  operationName: string;
  operationDate: string;
  startTime: string;
  endTime: string;
  cost: string;
  status: OperationStatus;
  notes: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

const OPERATION_SELECT = `
  SELECT o.id, o.operation_code AS operationCode,
         o.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName, p.photo_path AS patientPhotoPath,
         o.doctor_id AS doctorId, d.full_name AS doctorName, d.specialization AS doctorSpecialization,
         o.operation_name AS operationName, o.operation_date AS operationDate, o.start_time AS startTime,
         o.end_time AS endTime, o.cost, o.status, o.notes, o.created_by AS createdBy, u.full_name AS createdByName,
         o.created_at AS createdAt, o.updated_at AS updatedAt
  FROM operations o
  INNER JOIN patients p ON p.id = o.patient_id
  INNER JOIN doctors d ON d.id = o.doctor_id
  LEFT JOIN users u ON u.id = o.created_by
`;

export interface ListOperationsFilters {
  search?: string;
  status?: OperationStatus;
  doctorId?: number;
  patientId?: number;
  from?: string;
  to?: string;
  summaryDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  operationDate: 'o.operation_date',
  startTime: 'o.start_time',
  operationName: 'o.operation_name',
  patientName: 'p.full_name',
  doctorName: 'd.full_name',
  cost: 'o.cost',
  status: 'o.status',
  createdAt: 'o.created_at',
};

export async function listOperations(
  filters: ListOperationsFilters,
  db: DbConnection = pool,
): Promise<{ rows: OperationRow[]; total: number; summary: { scheduled: number; completed: number; cancelled: number; completedValue: string } }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    where.push('o.status = ?');
    params.push(filters.status);
  }
  if (filters.doctorId) {
    where.push('o.doctor_id = ?');
    params.push(filters.doctorId);
  }
  if (filters.patientId) {
    where.push('o.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.from) {
    where.push('o.operation_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('o.operation_date <= ?');
    params.push(filters.to);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(o.operation_code LIKE ? OR o.operation_name LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR d.full_name LIKE ?)');
    params.push(like, like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'operationDate'] ?? 'o.operation_date';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<OperationRow>(
    db,
    `${OPERATION_SELECT} ${whereSql}
     ORDER BY ${sortColumn} ${direction}, o.start_time ${direction}, o.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total
     FROM operations o
     INNER JOIN patients p ON p.id = o.patient_id
     INNER JOIN doctors d ON d.id = o.doctor_id
     ${whereSql}`,
    params,
  );
  const summaryRows = filters.summaryDoctorId
    ? await queryRows<RowDataPacket & { scheduled: number; completed: number; cancelled: number; completedValue: string }>(
        db,
        `SELECT
           COALESCE(SUM(status = 'scheduled' AND operation_date >= CURDATE()), 0) AS scheduled,
           COALESCE(SUM(status = 'completed'), 0) AS completed,
           COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
           CAST(COALESCE(SUM(CASE WHEN status = 'completed' THEN cost ELSE 0 END), 0) AS DECIMAL(12,2)) AS completedValue
         FROM operations WHERE doctor_id = ?`,
        [filters.summaryDoctorId],
      )
    : await queryRows<RowDataPacket & { scheduled: number; completed: number; cancelled: number; completedValue: string }>(
        db,
        `SELECT
           COALESCE(SUM(status = 'scheduled' AND operation_date >= CURDATE()), 0) AS scheduled,
           COALESCE(SUM(status = 'completed'), 0) AS completed,
           COALESCE(SUM(status = 'cancelled'), 0) AS cancelled,
           CAST(COALESCE(SUM(CASE WHEN status = 'completed' THEN cost ELSE 0 END), 0) AS DECIMAL(12,2)) AS completedValue
         FROM operations`,
      );
  const s = summaryRows[0];
  return {
    rows,
    total: Number(countRows[0]?.total ?? 0),
    summary: {
      scheduled: Number(s?.scheduled ?? 0),
      completed: Number(s?.completed ?? 0),
      cancelled: Number(s?.cancelled ?? 0),
      completedValue: String(s?.completedValue ?? '0.00'),
    },
  };
}

export async function findOperationById(id: number, db: DbConnection = pool): Promise<OperationRow | null> {
  const rows = await queryRows<OperationRow>(db, `${OPERATION_SELECT} WHERE o.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findOperationBaseById(id: number, db: DbConnection = pool): Promise<OperationBaseRow | null> {
  const rows = await queryRows<OperationBaseRow>(
    db,
    `SELECT o.id, o.operation_code AS operationCode, o.patient_id AS patientId, o.doctor_id AS doctorId,
            o.operation_name AS operationName, o.operation_date AS operationDate, o.start_time AS startTime,
            o.end_time AS endTime, o.cost, o.status, o.notes, o.created_by AS createdBy,
            o.created_at AS createdAt, o.updated_at AS updatedAt
     FROM operations o WHERE o.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findOperationBaseForUpdate(id: number, db: DbConnection): Promise<OperationBaseRow | null> {
  const rows = await queryRows<OperationBaseRow>(
    db,
    `SELECT o.id, o.operation_code AS operationCode, o.patient_id AS patientId, o.doctor_id AS doctorId,
            o.operation_name AS operationName, o.operation_date AS operationDate, o.start_time AS startTime,
            o.end_time AS endTime, o.cost, o.status, o.notes, o.created_by AS createdBy,
            o.created_at AS createdAt, o.updated_at AS updatedAt
     FROM operations o WHERE o.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function insertOperation(
  data: {
    operationCode: string;
    patientId: number;
    doctorId: number;
    operationName: string;
    operationDate: string;
    startTime: string;
    endTime: string;
    cost: string;
    notes: string | null;
    createdBy: number | null;
  },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO operations (operation_code, patient_id, doctor_id, operation_name, operation_date, start_time, end_time, cost, status, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
    [
      data.operationCode,
      data.patientId,
      data.doctorId,
      data.operationName,
      data.operationDate,
      data.startTime,
      data.endTime,
      data.cost,
      data.notes,
      data.createdBy,
    ],
  );
  return result.insertId;
}

export async function updateOperationRow(
  id: number,
  data: {
    patientId: number;
    doctorId: number;
    operationName: string;
    operationDate: string;
    startTime: string;
    endTime: string;
    cost: string;
    notes: string | null;
  },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `UPDATE operations
     SET patient_id = ?, doctor_id = ?, operation_name = ?, operation_date = ?, start_time = ?, end_time = ?, cost = ?, notes = ?
     WHERE id = ?`,
    [data.patientId, data.doctorId, data.operationName, data.operationDate, data.startTime, data.endTime, data.cost, data.notes, id],
  );
}

export async function updateOperationStatus(id: number, status: OperationStatus, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE operations SET status = ? WHERE id = ?', [status, id]);
}

/** Completed operations for a patient within a date range (used for invoice generation). */
export async function findBillableOperationsForPatient(
  patientId: number,
  startDate: string,
  endDate: string,
  db: DbConnection = pool,
): Promise<OperationRow[]> {
  return queryRows<OperationRow>(
    db,
    `${OPERATION_SELECT}
     WHERE o.patient_id = ? AND o.status = 'completed' AND o.operation_date BETWEEN ? AND ?
     ORDER BY o.operation_date ASC, o.start_time ASC`,
    [patientId, startDate, endDate],
  );
}
