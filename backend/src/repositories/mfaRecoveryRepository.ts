import { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';

export async function replaceRecoveryCodes(userId: number, codeHashes: string[], db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM user_mfa_recovery_codes WHERE user_id = ?', [userId]);
  for (const hash of codeHashes) {
    await executeStatement(db, 'INSERT INTO user_mfa_recovery_codes (user_id, code_hash) VALUES (?, ?)', [userId, hash]);
  }
}

/** Atomically mark one unused recovery code as consumed. */
export async function consumeRecoveryCode(userId: number, codeHash: string, db: DbConnection = pool): Promise<boolean> {
  const result: ResultSetHeader = await executeStatement(
    db,
    'UPDATE user_mfa_recovery_codes SET used_at = NOW() WHERE user_id = ? AND code_hash = ? AND used_at IS NULL',
    [userId, codeHash],
  );
  return result.affectedRows > 0;
}

export async function countUnusedRecoveryCodes(userId: number, db: DbConnection = pool): Promise<number> {
  const rows = await queryRows<RowDataPacket & { total: number }>(
    db,
    'SELECT COUNT(*) AS total FROM user_mfa_recovery_codes WHERE user_id = ? AND used_at IS NULL',
    [userId],
  );
  return Number(rows[0]?.total ?? 0);
}

export async function deleteRecoveryCodes(userId: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'DELETE FROM user_mfa_recovery_codes WHERE user_id = ?', [userId]);
}
