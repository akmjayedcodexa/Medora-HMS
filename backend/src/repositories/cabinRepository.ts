import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type CabinType = 'general' | 'vip' | 'icu';
export type CabinStatus = 'available' | 'occupied' | 'maintenance';

export interface CabinRow extends RowDataPacket {
  id: number;
  cabinNumber: string;
  floor: number;
  cabinType: CabinType;
  dailyRate: string;
  status: CabinStatus;
  notes: string | null;
  admissionCount: number;
  activeAdmissionCode: string | null;
  occupantName: string | null;
  occupiedSince: string | null;
  createdAt: string;
  updatedAt: string;
}

const CABIN_COLUMNS = `
  c.id, c.cabin_number AS cabinNumber, c.floor, c.cabin_type AS cabinType, c.daily_rate AS dailyRate,
  c.status, c.notes, (SELECT COUNT(*) FROM admissions a WHERE a.cabin_id = c.id) AS admissionCount,
  (SELECT a.admission_code FROM admissions a WHERE a.cabin_id = c.id AND a.status = 'admitted' LIMIT 1) AS activeAdmissionCode,
  (SELECT p.full_name FROM admissions a INNER JOIN patients p ON p.id = a.patient_id WHERE a.cabin_id = c.id AND a.status = 'admitted' LIMIT 1) AS occupantName,
  (SELECT a.admitted_at FROM admissions a WHERE a.cabin_id = c.id AND a.status = 'admitted' LIMIT 1) AS occupiedSince,
  c.created_at AS createdAt, c.updated_at AS updatedAt
`;

export interface CabinSummary {
  total: number;
  available: number;
  occupied: number;
  maintenance: number;
  occupancyRate: number;
  byType: { cabinType: CabinType; total: number; available: number; occupied: number; maintenance: number }[];
  floors: number[];
}

export async function getCabinSummary(db: DbConnection = pool, assignedDoctorId?: number): Promise<CabinSummary> {
  const scopeSql = assignedDoctorId
    ? "WHERE EXISTS (SELECT 1 FROM admissions a WHERE a.cabin_id = cabins.id AND a.doctor_id = ? AND a.status = 'admitted')"
    : '';
  const scopeParams = assignedDoctorId ? [assignedDoctorId] : [];
  const rows = await queryRows<RowDataPacket & { cabinType: CabinType; status: CabinStatus; total: number }>(
    db,
    `SELECT cabin_type AS cabinType, status, COUNT(*) AS total FROM cabins ${scopeSql} GROUP BY cabin_type, status`,
    scopeParams,
  );
  const typeOrder: CabinType[] = ['general', 'vip', 'icu'];
  const byType = typeOrder.map((cabinType) => ({ cabinType, total: 0, available: 0, occupied: 0, maintenance: 0 }));
  const totals = { total: 0, available: 0, occupied: 0, maintenance: 0 };
  for (const row of rows) {
    const count = Number(row.total);
    const entry = byType.find((item) => item.cabinType === row.cabinType);
    if (entry) {
      entry[row.status] += count;
      entry.total += count;
    }
    totals[row.status] += count;
    totals.total += count;
  }
  const floorRows = await queryRows<RowDataPacket & { floor: number }>(
    db,
    `SELECT DISTINCT floor FROM cabins ${scopeSql} ORDER BY floor ASC`,
    scopeParams,
  );
  return {
    ...totals,
    occupancyRate: totals.total === 0 ? 0 : Math.round((totals.occupied / totals.total) * 1000) / 10,
    byType,
    floors: floorRows.map((row) => Number(row.floor)),
  };
}

export interface ListCabinsFilters {
  search?: string;
  status?: CabinStatus;
  cabinType?: CabinType;
  floor?: number;
  assignedDoctorId?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  cabinNumber: 'c.cabin_number',
  floor: 'c.floor',
  cabinType: 'c.cabin_type',
  dailyRate: 'c.daily_rate',
  status: 'c.status',
  createdAt: 'c.created_at',
};

export async function listCabins(
  filters: ListCabinsFilters,
  db: DbConnection = pool,
): Promise<{ rows: CabinRow[]; total: number; summary: CabinSummary }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(c.cabin_number LIKE ? OR c.notes LIKE ?)');
    params.push(like, like);
  }
  if (filters.status) {
    where.push('c.status = ?');
    params.push(filters.status);
  }
  if (filters.cabinType) {
    where.push('c.cabin_type = ?');
    params.push(filters.cabinType);
  }
  if (filters.floor !== undefined) {
    where.push('c.floor = ?');
    params.push(filters.floor);
  }
  if (filters.assignedDoctorId) {
    where.push("EXISTS (SELECT 1 FROM admissions a WHERE a.cabin_id = c.id AND a.doctor_id = ? AND a.status = 'admitted')");
    params.push(filters.assignedDoctorId);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'cabinNumber'] ?? 'c.cabin_number';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<CabinRow>(
    db,
    `SELECT ${CABIN_COLUMNS} FROM cabins c ${whereSql}
     ORDER BY ${sortColumn} ${direction}, c.floor ASC, c.cabin_number ASC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM cabins c ${whereSql}`,
    params,
  );
  const summary = await getCabinSummary(db, filters.assignedDoctorId);
  return { rows, total: Number(countRows[0]?.total ?? 0), summary };
}

export async function findCabinById(id: number, db: DbConnection = pool): Promise<CabinRow | null> {
  const rows = await queryRows<CabinRow>(db, `SELECT ${CABIN_COLUMNS} FROM cabins c WHERE c.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

/** Plain row + row lock (no correlated subqueries) for admission transactions. */
export async function findCabinForUpdate(id: number, db: DbConnection): Promise<CabinRow | null> {
  const rows = await queryRows<CabinRow>(
    db,
    `SELECT c.id, c.cabin_number AS cabinNumber, c.floor, c.cabin_type AS cabinType, c.daily_rate AS dailyRate,
            c.status, c.notes, 0 AS admissionCount, NULL AS activeAdmissionCode, NULL AS occupantName,
            NULL AS occupiedSince, c.created_at AS createdAt, c.updated_at AS updatedAt
     FROM cabins c WHERE c.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findCabinByNumber(cabinNumber: string, excludeId?: number, db: DbConnection = pool): Promise<CabinRow | null> {
  const params: unknown[] = [cabinNumber];
  let sql = `SELECT ${CABIN_COLUMNS} FROM cabins c WHERE c.cabin_number = ?`;
  if (excludeId) {
    sql += ' AND c.id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const rows = await queryRows<CabinRow>(db, sql, params);
  return rows[0] ?? null;
}

export async function insertCabin(
  data: { cabinNumber: string; floor: number; cabinType: CabinType; dailyRate: string; status: CabinStatus; notes: string | null },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    'INSERT INTO cabins (cabin_number, floor, cabin_type, daily_rate, status, notes) VALUES (?, ?, ?, ?, ?, ?)',
    [data.cabinNumber, data.floor, data.cabinType, data.dailyRate, data.status, data.notes],
  );
  return result.insertId;
}

export async function updateCabinRow(
  id: number,
  data: { cabinNumber: string; floor: number; cabinType: CabinType; dailyRate: string; notes: string | null; status?: CabinStatus },
  db: DbConnection = pool,
): Promise<void> {
  if (data.status) {
    await executeStatement(
      db,
      'UPDATE cabins SET cabin_number = ?, floor = ?, cabin_type = ?, daily_rate = ?, notes = ?, status = ? WHERE id = ?',
      [data.cabinNumber, data.floor, data.cabinType, data.dailyRate, data.notes, data.status, id],
    );
  } else {
    await executeStatement(
      db,
      'UPDATE cabins SET cabin_number = ?, floor = ?, cabin_type = ?, daily_rate = ?, notes = ? WHERE id = ?',
      [data.cabinNumber, data.floor, data.cabinType, data.dailyRate, data.notes, id],
    );
  }
}

export async function updateCabinStatus(id: number, status: CabinStatus, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE cabins SET status = ? WHERE id = ?', [status, id]);
}

export async function deleteCabinRow(id: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM cabins WHERE id = ?', [id]);
}

export async function countCabinAdmissions(id: number, db: DbConnection = pool): Promise<number> {
  const rows = await queryRows<RowDataPacket & { total: number }>(db, 'SELECT COUNT(*) AS total FROM admissions WHERE cabin_id = ?', [id]);
  return Number(rows[0]?.total ?? 0);
}

/** Discharged stays whose invoice has not been issued yet (their cabin charge would change if rate/type changes). */
export async function countUninvoicedDischargedAdmissions(id: number, db: DbConnection = pool): Promise<number> {
  const rows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total
     FROM admissions a
     LEFT JOIN invoices inv ON inv.admission_id = a.id
     WHERE a.cabin_id = ? AND a.status = 'discharged' AND inv.id IS NULL`,
    [id],
  );
  return Number(rows[0]?.total ?? 0);
}

/** True when the cabin currently houses an admitted patient under the doctor's care. */
export async function doctorHasCabinAccess(doctorId: number, cabinId: number, db: DbConnection = pool): Promise<boolean> {
  const rows = await queryRows<RowDataPacket & { allowed: number }>(
    db,
    "SELECT 1 AS allowed FROM admissions WHERE cabin_id = ? AND doctor_id = ? AND status = 'admitted' LIMIT 1",
    [cabinId, doctorId],
  );
  return rows.length > 0;
}
