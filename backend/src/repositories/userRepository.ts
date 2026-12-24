import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { UserRole, UserPublic, UserStatus } from '../types/auth';
import { escapeLike } from '../utils/http';

export interface UserRow extends RowDataPacket {
  id: number;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  photoPath: string | null;
  doctorId: number | null;
  doctorName: string | null;
  doctorCode: string | null;
  doctorSpecialization: string | null;
  doctorPhotoPath: string | null;
  doctorArchived: number | null;
  tokenVersion: number;
  mustChangePassword: number;
  mfaEnabled: number;
  mfaSecretEncrypted: string | null;
  mfaPendingSecretEncrypted: string | null;
  mfaPendingCreatedAt: string | null;
  mfaEnrolledAt: string | null;
  mfaLastUsedStep: number | null;
  approvedBy: number | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const USER_COLUMNS = `
  u.id, u.full_name AS fullName, u.email, u.password_hash AS passwordHash,
  u.role, u.status, u.photo_path AS photoPath,
  u.doctor_id AS doctorId, doc.full_name AS doctorName, doc.doctor_code AS doctorCode,
  doc.specialization AS doctorSpecialization, doc.photo_path AS doctorPhotoPath, doc.is_archived AS doctorArchived,
  u.token_version AS tokenVersion, u.must_change_password AS mustChangePassword,
  u.mfa_enabled AS mfaEnabled, u.mfa_secret_encrypted AS mfaSecretEncrypted,
  u.mfa_pending_secret_encrypted AS mfaPendingSecretEncrypted,
  u.mfa_pending_created_at AS mfaPendingCreatedAt, u.mfa_enrolled_at AS mfaEnrolledAt,
  u.mfa_last_used_step AS mfaLastUsedStep, u.approved_by AS approvedBy,
  u.approved_at AS approvedAt, u.last_login_at AS lastLoginAt,
  u.created_at AS createdAt, u.updated_at AS updatedAt
`;

const USER_FROM = `users u LEFT JOIN doctors doc ON doc.id = u.doctor_id`;

export async function findUserByEmail(email: string, db: DbConnection = pool): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM ${USER_FROM} WHERE u.email = ? LIMIT 1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(id: number, db: DbConnection = pool): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM ${USER_FROM} WHERE u.id = ? LIMIT 1`, [id]);
  return rows[0] ?? null;
}

/** Lock a user row inside an administrative transaction. */
export async function findUserByIdForUpdate(id: number, db: DbConnection): Promise<UserRow | null> {
  const rows = await queryRows<UserRow>(db, `SELECT ${USER_COLUMNS} FROM ${USER_FROM} WHERE u.id = ? LIMIT 1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function findUserByDoctorId(doctorId: number, excludeId?: number, db: DbConnection = pool): Promise<UserRow | null> {
  const params: unknown[] = [doctorId];
  let sql = `SELECT ${USER_COLUMNS} FROM ${USER_FROM} WHERE u.doctor_id = ?`;
  if (excludeId) {
    sql += ' AND u.id <> ?';
    params.push(excludeId);
  }
  sql += ' LIMIT 1';
  const rows = await queryRows<UserRow>(db, sql, params);
  return rows[0] ?? null;
}

export async function insertUser(
  data: {
    fullName: string;
    email: string;
    passwordHash: string;
    role: UserRole;
    status: UserStatus;
    approvedBy?: number | null;
    doctorId?: number | null;
    photoPath?: string | null;
    mustChangePassword?: boolean;
  },
  db: DbConnection = pool,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO users (full_name, email, password_hash, role, status, photo_path, doctor_id, approved_by, approved_at, must_change_password)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.fullName,
      data.email,
      data.passwordHash,
      data.role,
      data.status,
      data.photoPath ?? null,
      data.doctorId ?? null,
      data.approvedBy ?? null,
      data.status === 'active' && data.approvedBy ? new Date() : null,
      data.mustChangePassword ? 1 : 0,
    ],
  );
  return result.insertId;
}

export async function updateUserEmail(id: number, email: string, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE users SET email = ? WHERE id = ?', [email, id]);
}

export async function updateLinkedDoctorEmail(doctorId: number, email: string, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE doctors SET email = ? WHERE id = ?', [email, doctorId]);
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

/** Set a new password and first-login requirement atomically. Caller bumps token_version separately. */
export async function updateUserPasswordState(
  id: number,
  passwordHash: string,
  mustChangePassword: boolean,
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(db, 'UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?', [
    passwordHash,
    mustChangePassword ? 1 : 0,
    id,
  ]);
}

export async function updateUserMfaPendingSecret(
  id: number,
  encryptedSecret: string | null,
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    'UPDATE users SET mfa_pending_secret_encrypted = ?, mfa_pending_created_at = CASE WHEN ? IS NULL THEN NULL ELSE NOW() END WHERE id = ?',
    [encryptedSecret, encryptedSecret, id],
  );
}

export async function activateUserMfa(
  id: number,
  encryptedSecret: string,
  lastUsedStep: number | null,
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `UPDATE users
     SET mfa_enabled = 1,
         mfa_secret_encrypted = ?,
         mfa_pending_secret_encrypted = NULL,
         mfa_pending_created_at = NULL,
         mfa_enrolled_at = NOW(),
         mfa_last_used_step = COALESCE(?, mfa_last_used_step)
     WHERE id = ?`,
    [encryptedSecret, lastUsedStep, id],
  );
}

/** Atomically advance the user's last accepted TOTP time step (replay protection). */
export async function claimMfaTimeStep(id: number, timeStep: number, db: DbConnection = pool): Promise<boolean> {
  const result = await executeStatement(
    db,
    `UPDATE users
     SET mfa_last_used_step = ?
     WHERE id = ? AND (mfa_last_used_step IS NULL OR mfa_last_used_step < ?)`,
    [timeStep, id, timeStep],
  );
  return result.affectedRows > 0;
}

export async function clearUserMfa(id: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    `UPDATE users
     SET mfa_enabled = 0,
         mfa_secret_encrypted = NULL,
         mfa_pending_secret_encrypted = NULL,
         mfa_pending_created_at = NULL,
         mfa_enrolled_at = NULL,
         mfa_last_used_step = NULL
     WHERE id = ?`,
    [id],
  );
}

export async function updateUserPhoto(id: number, photoPath: string | null, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE users SET photo_path = ? WHERE id = ?', [photoPath, id]);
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

/** Keep a linked clinical doctor record aligned when its account identity changes. */
export async function updateLinkedDoctorIdentity(
  doctorId: number,
  data: { fullName: string; email: string },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(db, 'UPDATE doctors SET full_name = ?, email = ? WHERE id = ?', [data.fullName, data.email, doctorId]);
}

/** Keep the account row's stored name aligned when the linked clinical doctor is renamed. */
export async function syncLinkedAccountName(doctorId: number, fullName: string, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE users SET full_name = ? WHERE doctor_id = ?', [fullName, doctorId]);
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
  fullName: 'COALESCE(doc.full_name, u.full_name)',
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
    where.push('(u.full_name LIKE ? OR u.email LIKE ? OR doc.full_name LIKE ?)');
    const like = `%${escapeLike(filters.search)}%`;
    params.push(like, like, like);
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
    `SELECT ${USER_COLUMNS} FROM ${USER_FROM} ${whereSql}
     ORDER BY ${sortColumn} ${direction}, u.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM ${USER_FROM} ${whereSql}`,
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

/** Remove password hashes and internal fields before returning users from the API. */
export function toPublicUser(row: UserRow): UserPublic {
  const linkedDoctor = Boolean(row.doctorId);
  return {
    id: row.id,
    // For linked Doctor accounts the clinical doctor record is the identity source of truth.
    fullName: linkedDoctor && row.doctorName ? row.doctorName : row.fullName,
    email: row.email,
    role: row.role,
    status: row.status,
    photoPath: linkedDoctor ? row.doctorPhotoPath ?? null : row.photoPath ?? null,
    doctorId: row.doctorId ?? null,
    doctorName: linkedDoctor ? row.doctorName ?? null : null,
    doctorCode: linkedDoctor ? row.doctorCode ?? null : null,
    doctorSpecialization: linkedDoctor ? row.doctorSpecialization ?? null : null,
    approvedBy: row.approvedBy,
    approvedAt: row.approvedAt,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    mustChangePassword: Boolean(row.mustChangePassword),
    mfaEnabled: Boolean(row.mfaEnabled),
    mfaEnrolledAt: row.mfaEnrolledAt,
  };
}
