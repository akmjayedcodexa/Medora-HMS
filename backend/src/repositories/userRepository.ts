import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { UserRole, UserStatus } from '../types/auth';
import { escapeLike } from '../utils/http';

export interface UserRow extends RowDataPacket {
  id: number;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  tokenVersion: number;
  approvedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const USER_COLUMNS = `
  u.id, u.full_name AS fullName, u.email, u.password_hash AS passwordHash,
  u.role, u.status, u.token_version AS tokenVersion, u.approved_by AS approvedBy,
  u.approved_at AS approvedAt, u.last_login_at AS lastLoginAt,
  u.created_at AS createdAt, u.updated_at AS updatedAt
`;

export async function findUserByEmail(email: string, db: DbConnection = pool): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM users u WHERE u.email = ? LIMIT 1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(id: number, db: DbConnection = pool): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM users u WHERE u.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

/** Lock a user row inside an administrative transaction. */
export async function findUserByIdForUpdate(id: number, db: DbConnection): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM users u WHERE u.id = ? LIMIT 1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function insertUser(
  data: { fullName: string; email: string; passwordHash: string; role: UserRole; status: UserStatus; approvedBy?: number | null },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO users (full_name, email, password_hash, role, status, approved_by, approved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      data.fullName,
      data.email,
      data.passwordHash,
      data.role,
      data.status,
      data.approvedBy ?? null,
      data.status === 'active' && data.approvedBy ? new Date() : null,
    ],
  );
  return result.insertId;
}

export async function updateUserProfileRow(
  id: number,
  data: { fullName: string; email: string },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(db, 'UPDATE users SET full_name = ?, email = ? WHERE id = ?', [data.fullName, data.email, id]);
}

export async function updateUserPassword(id: number, passwordHash: string, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
}

export async function updateUserAdminFields(
  id: number,
  data: { fullName: string; email: string; role: UserRole },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(db, 'UPDATE users SET full_name = ?, email = ?, role = ? WHERE id = ?', [
    data.fullName,
    data.email,
    data.role,
    id,
  ]);
}

export async function updateUserStatus(
  id: number,
  status: UserStatus,
  approverId: number | null = null,
  db: DbConnection = pool,
): Promise<void> {
  // Only approval (which supplies an approver id) records approval metadata.
  // Unblocking also sets status='active' but must preserve the original approver.
  await executeStatement(
    db,
    `UPDATE users
     SET status = ?,
         approved_by = CASE WHEN ? = 'active' AND ? IS NOT NULL THEN ? ELSE approved_by END,
         approved_at = CASE WHEN ? = 'active' AND ? IS NOT NULL THEN NOW() ELSE approved_at END
     WHERE id = ?`,
    [status, status, approverId, approverId, status, approverId, id],
  );
}

/**
 * Lock every currently active administrator row inside a transaction so
 * concurrent role changes / blocks are serialised before counting admins.
 */
export async function lockActiveAdminsForUpdate(db: DbConnection): Promise<number[]> {
  const rows = await queryRows<RowDataPacket & { id: number }>(
    db,
    "SELECT id FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id ASC FOR UPDATE",
  );
  return rows.map((row) => Number(row.id));
}

export async function incrementTokenVersion(id: number, db: DbConnection = pool): Promise<number> {
  await executeStatement(db, 'UPDATE users SET token_version = token_version + 1 WHERE id = ?', [id]);
  const rows = await queryRows<RowDataPacket & { tokenVersion: number }>(
    db,
    'SELECT token_version AS tokenVersion FROM users WHERE id = ?',
    [id],
  );
  return rows[0]?.tokenVersion ?? 0;
}

export async function touchLastLogin(id: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE users SET last_login_at = NOW() WHERE id = ?', [id]);
}

export async function countActiveAdmins(excludeUserId?: number, db: DbConnection = pool): Promise<number> {
  const params: unknown[] = [];
  let sql = "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND status = 'active'";
  if (excludeUserId !== undefined) {
    sql += ' AND id <> ?';
    params.push(excludeUserId);
  }
  const rows = await queryRows<RowDataPacket & { total: number }>(db, sql, params);
  return Number(rows[0]?.total ?? 0);
}

export interface ListUsersFilters {
  search?: string;
  status?: UserStatus;
  role?: UserRole;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const USER_SORT_COLUMNS: Record<string, string> = {
  fullName: 'u.full_name',
  email: 'u.email',
  role: 'u.role',
  status: 'u.status',
  createdAt: 'u.created_at',
  lastLoginAt: 'u.last_login_at',
};

export async function listUsers(
  filters: ListUsersFilters,
  db: DbConnection = pool,
): Promise<{ rows: UserRow[]; total: number; counts: Record<string, number> }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.search) {
    where.push('(u.full_name LIKE ? OR u.email LIKE ?)');
    const like = `%${escapeLike(filters.search)}%`;
    params.push(like, like);
  }
  if (filters.status) {
    where.push('u.status = ?');
    params.push(filters.status);
  }
  if (filters.role) {
    where.push('u.role = ?');
    params.push(filters.role);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = USER_SORT_COLUMNS[filters.sortBy ?? 'createdAt'] ?? 'u.created_at';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';

  const rows = await queryRows<UserRow>(
    db,
    `SELECT ${USER_COLUMNS} FROM users u ${whereSql}
     ORDER BY ${sortColumn} ${direction}, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM users u ${whereSql}`,
    params,
  );
  const statusRows = await queryRows<RowDataPacket & { status: string; total: number }>(
    db,
    'SELECT status, COUNT(*) AS total FROM users GROUP BY status',
  );
  const counts: Record<string, number> = { pending: 0, active: 0, blocked: 0, rejected: 0 };
  for (const row of statusRows) counts[row.status] = Number(row.total);
  return { rows, total: Number(countRows[0]?.total ?? 0), counts };
}

/** Remove password hashes from user rows before returning them from the API. */
export function toPublicUser(row: UserRow): {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  approvedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
} {
  return {
    id: row.id,
    fullName: row.fullName,
    email: row.email,
    role: row.role,
    status: row.status,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
  };
}
