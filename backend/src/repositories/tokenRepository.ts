import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { TokenType } from '../utils/jwt';

export async function isTokenRevoked(jti: string, db: DbConnection = pool): Promise<boolean> {
  const rows = await queryRows<RowDataPacket & { found: number }>(
    db,
    'SELECT 1 AS found FROM revoked_tokens WHERE jti = ? LIMIT 1',
    [jti],
  );
  return rows.length > 0;
}

export async function revokeToken(
  token: { jti: string; userId: number; tokenType: TokenType; expiresAt: Date },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `INSERT IGNORE INTO revoked_tokens (jti, user_id, token_type, expires_at) VALUES (?, ?, ?, ?)`,
    [token.jti, token.userId, token.tokenType, token.expiresAt],
  );
}

/** Housekeeping: purge entries whose expiry has passed. */
export async function removeExpiredTokens(db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM revoked_tokens WHERE expires_at < NOW()');
}
