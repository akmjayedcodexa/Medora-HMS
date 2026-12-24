import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { env } from './env';
import { mysqlConnectionSecurityOptions } from './mysqlConnection';

/**
 * Shared MySQL pool. DATE/DATETIME/TIMESTAMP values are returned as strings
 * ("YYYY-MM-DD HH:mm:ss") so that API responses and local date comparisons
 * are deterministic, and DECIMAL values stay as exact strings (never floats).
 */
export const pool: Pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.isTest ? env.db.testName : env.db.name,
  ...mysqlConnectionSecurityOptions(),
  waitForConnections: true,
  connectionLimit: env.isTest ? 5 : 12,
  queueLimit: 0,
  charset: 'utf8mb4',
  dateStrings: true,
  decimalNumbers: false,
  supportBigNumbers: true,
  bigNumberStrings: false,
});

export type DbConnection = Pool | PoolConnection;

/**
 * Run a unit of work inside a single MySQL transaction. The connection is
 * always released, and any thrown error triggers a rollback.
 */
export async function withTransaction<T>(work: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await work(conn);
    await conn.commit();
    return result;
  } catch (error) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback errors so the original failure is surfaced.
    }
    throw error;
  } finally {
    conn.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}

/** Convenience helper used by repositories: returns rows typed by the caller. */
export async function queryRows<T extends RowDataPacket>(
  db: DbConnection,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const [rows] = await db.query<T[]>(sql, params);
  return rows;
}

/** Convenience helper for INSERT/UPDATE/DELETE statements. */
export async function executeStatement(
  db: DbConnection,
  sql: string,
  params: unknown[] = [],
): Promise<ResultSetHeader> {
  const [result] = await db.query<ResultSetHeader>(sql, params);
  return result;
}
