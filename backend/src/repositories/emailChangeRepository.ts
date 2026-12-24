import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';

export interface EmailChangeTokenRow extends RowDataPacket {
  id: number;
  userId: number;
  newEmail: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  requestedIp: string | null;
  createdAt: string;
}

const COLUMNS = `id, user_id AS userId, new_email AS newEmail, token_hash AS tokenHash,
  expires_at AS expiresAt, used_at AS usedAt, requested_ip AS requestedIp, created_at AS createdAt`;

export async function invalidateEmailChangeTokensForUser(userId: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE email_change_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId]);
}

export async function createEmailChangeToken(
  data: { userId: number; newEmail: string; tokenHash: string; expiresAt: Date; requestedIp?: string | null },
  db: DbConnection = pool,
): Promise<number> {
  await invalidateEmailChangeTokensForUser(data.userId, db);
  const result = await executeStatement(
    db,
    'INSERT INTO email_change_tokens (user_id, new_email, token_hash, expires_at, requested_ip) VALUES (?, ?, ?, ?, ?)',
    [data.userId, data.newEmail, data.tokenHash, data.expiresAt, data.requestedIp ?? null],
  );
  return result.insertId;
}

export async function findEmailChangeTokenForUpdate(tokenHash: string, db: DbConnection): Promise<EmailChangeTokenRow | null> {
  const rows = await queryRows<EmailChangeTokenRow>(
    db,
    `SELECT ${COLUMNS} FROM email_change_tokens WHERE token_hash = ? LIMIT 1 FOR UPDATE`,
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function consumeEmailChangeToken(id: number, db: DbConnection = pool): Promise<boolean> {
  const result = await executeStatement(db, 'UPDATE email_change_tokens SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [id]);
  return result.affectedRows > 0;
}

export async function cleanupExpiredEmailChangeTokens(db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM email_change_tokens WHERE expires_at < DATE_SUB(NOW(), INTERVAL 1 DAY)');
}
