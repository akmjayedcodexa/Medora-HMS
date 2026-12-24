import { executeStatement, pool, queryRows, DbConnection } from '../config/db';
import { RowDataPacket } from 'mysql2/promise';

export type ChallengePurpose = 'password_change' | 'mfa_login' | 'mfa_enrollment';

export interface AuthChallengeRow extends RowDataPacket {
  jti: string;
  userId: number;
  purpose: ChallengePurpose;
  expiresAt: string;
  attempts: number;
  usedAt: string | null;
  createdAt: string;
}

const COLUMNS = 'jti, user_id AS userId, purpose, expires_at AS expiresAt, attempts, used_at AS usedAt, created_at AS createdAt';

export async function createAuthChallenge(
  data: { jti: string; userId: number; purpose: ChallengePurpose; expiresAt: Date },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    'INSERT INTO auth_challenges (jti, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)',
    [data.jti, data.userId, data.purpose, data.expiresAt],
  );
}

export async function findValidAuthChallenge(
  jti: string,
  userId: number,
  purpose: ChallengePurpose,
  db: DbConnection = pool,
): Promise<AuthChallengeRow | null> {
  const rows = await queryRows<AuthChallengeRow>(
    db,
    `SELECT ${COLUMNS} FROM auth_challenges
     WHERE jti = ? AND user_id = ? AND purpose = ? AND used_at IS NULL AND attempts < 5 AND expires_at > NOW()
     LIMIT 1`,
    [jti, userId, purpose],
  );
  return rows[0] ?? null;
}

/** Atomically consume a challenge; returns true only for the winning request. */
export async function consumeAuthChallenge(
  jti: string,
  userId: number,
  purpose: ChallengePurpose,
  db: DbConnection = pool,
): Promise<boolean> {
  const result = await executeStatement(
    db,
    `UPDATE auth_challenges
     SET used_at = NOW()
     WHERE jti = ? AND user_id = ? AND purpose = ? AND used_at IS NULL AND attempts < 5 AND expires_at > NOW()`,
    [jti, userId, purpose],
  );
  return result.affectedRows > 0;
}

/** Record a failed attempt; returns the new attempt count. */
export async function incrementChallengeAttempts(jti: string, db: DbConnection = pool): Promise<number> {
  await executeStatement(db, 'UPDATE auth_challenges SET attempts = attempts + 1 WHERE jti = ?', [jti]);
  const rows = await queryRows<RowDataPacket & { attempts: number }>(
    db,
    'SELECT attempts FROM auth_challenges WHERE jti = ?',
    [jti],
  );
  return Number(rows[0]?.attempts ?? 0);
}

/** Expire a challenge immediately after too many failed verification attempts. */
export async function invalidateChallenge(jti: string, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE auth_challenges SET used_at = NOW() WHERE jti = ?', [jti]);
}

export async function invalidateUserChallenges(userId: number, db: DbConnection = pool): Promise<void> {
  await executeStatement(db, 'UPDATE auth_challenges SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL', [userId]);
}

export async function cleanupExpiredChallenges(db: DbConnection = pool): Promise<void> {
  await executeStatement(db, "DELETE FROM auth_challenges WHERE expires_at < DATE_SUB(NOW(), INTERVAL 1 DAY)");
}
