import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';

export interface PasswordResetTokenRow extends RowDataPacket {
  id: number;
  userId: number;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  requestedIp: string | null;
  createdAt: string;
}

const COLUMNS = 'id, user_id AS userId, token_hash AS tokenHash, expires_at AS expiresAt, used_at AS usedAt, requested_ip AS requestedIp, created_at AS createdAt';

export async function createPasswordResetToken(
  data: { userId: number; tokenHash: string; expiresAt: Date; requestedIp?: string | null },
  db: DbConnection = pool,
): Promise<number> {
  // A new request supersedes any earlier unused token for the account.
  await executeStatement(db, 'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [data.userId]);
  const result = await executeStatement(
    db,
    'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip) VALUES (?, ?, ?, ?)',
    [data.userId, data.tokenHash, data.expiresAt, data.requestedIp ?? null],
  );
  return result.insertId;
}

export async function findPasswordResetTokenForUpdate(
  tokenHash: string,
  db: DbConnection,
): Promise<PasswordResetTokenRow | null> {
  const rows = await queryRows<PasswordResetTokenRow>(
    db,
    `SELECT ${COLUMNS} FROM password_reset_tokens WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function consumePasswordResetToken(id: number, db: DbConnection = pool): Promise<boolean> {
  const result = await executeStatement(
    db,
    'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ? AND used_at IS NULL',
    [id],
  );
  return result.affectedRows > 0;
}

export async function invalidatePasswordResetTokensForUser(userId: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId]);
}

export async function cleanupExpiredPasswordResetTokens(db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM password_reset_tokens WHERE expires_at < DATE_SUB(NOW(), INTERVAL 1 DAY)');
}
