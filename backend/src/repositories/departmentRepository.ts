import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export interface DepartmentRow extends RowDataPacket {
  id: number;
  name: string;
  code: string;
  description: string | null;
  location: string | null;
  phone: string | null;
  doctorCount: number;
  createdAt: string;
  updatedAt: string;
}

const DEPARTMENT_SELECT = `
  SELECT d.id, d.name, d.code, d.description, d.location, d.phone,
         (SELECT COUNT(*) FROM doctors doc WHERE doc.department_id = d.id AND doc.is_archived = 0) AS doctorCount,
         d.created_at AS createdAt, d.updated_at AS updatedAt
  FROM departments d
`;

export async function listDepartments(search?: string, db: DbConnection = pool): Promise<DepartmentRow[]> {
  const params: unknown[] = [];
  let where = '';
  if (search) {
    where = 'WHERE d.name LIKE ? OR d.code LIKE ? OR d.description LIKE ?';
    const like = `%${escapeLike(search)}%`;
    params.push(like, like, like);
  }
  return queryRows<DepartmentRow>(db, `${DEPARTMENT_SELECT} ${where} ORDER BY d.name ASC`, params);
}

export async function findDepartmentById(id: number, db: DbConnection = pool): Promise<DepartmentRow | null> {
  const rows = await queryRows<DepartmentRow>(db, `${DEPARTMENT_SELECT} WHERE d.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

export async function findDepartmentConflict(
  name: string,
  code: string,
  excludeId?: number,
  db: DbConnection = pool,
): Promise<{ id: number; name: string; code: string } | null> {
  const params: unknown[] = [name, code];
  let sql = 'SELECT id, name, code FROM departments WHERE (name = ? OR code = ?)';
  if (excludeId) {
    sql += ' AND id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const rows = await queryRows<RowDataPacket & { id: number; name: string; code: string }>(db, sql, params);
  return rows[0] ?? null;
}

export async function insertDepartment(
  data: { name: string; code: string; description: string | null; location: string | null; phone: string | null },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    'INSERT INTO departments (name, code, description, location, phone) VALUES (?, ?, ?, ?, ?)',
    [data.name, data.code, data.description, data.location, data.phone],
  );
  return result.insertId;
}

export async function updateDepartmentRow(
  id: number,
  data: { name: string; code: string; description: string | null; location: string | null; phone: string | null },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    'UPDATE departments SET name = ?, code = ?, description = ?, location = ?, phone = ? WHERE id = ?',
    [data.name, data.code, data.description, data.location, data.phone, id],
  );
}

export async function countDepartmentReferences(
  id: number,
  db: DbConnection = pool,
): Promise<{ doctors: number; appointments: number }> {
  const rows = await queryRows<RowDataPacket & { doctors: number; appointments: number }>(
    db,
    `SELECT
       (SELECT COUNT(*) FROM doctors WHERE department_id = ?) AS doctors,
       (SELECT COUNT(*) FROM appointments WHERE department_id = ?) AS appointments`,
    [id, id],
  );
  return { doctors: Number(rows[0]?.doctors ?? 0), appointments: Number(rows[0]?.appointments ?? 0) };
}

export async function deleteDepartmentRow(id: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM departments WHERE id = ?', [id]);
}
