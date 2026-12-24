import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { env } from '../../src/config/env';
import { pool } from '../../src/config/db';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const TEST_DB = env.db.testName;

const TABLES = [
  'auth_challenges',
  'email_change_tokens',
  'user_mfa_recovery_codes',
  'password_reset_tokens',
  'patient_clinical_history',
  'consultation_revisions',
  'consultations',
  'notifications',
  'revoked_tokens',
  'activity_logs',
  'invoice_payments',
  'invoice_items',
  'invoices',
  'operations',
  'admissions',
  'appointments',
  'cabins',
  'patients',
  'doctors',
  'departments',
  'users',
];

/** Create the isolated test database and apply database/schema.sql. */
export async function ensureTestDatabase(): Promise<void> {
  if (TEST_DB !== 'medora_hms_test') {
    throw new Error(`Refusing to run tests against non-test database: ${TEST_DB}`);
  }
  const schemaSql = fs.readFileSync(path.join(REPO_ROOT, 'database/schema.sql'), 'utf8');
  const connection = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    multipleStatements: true,
  });
  try {
    await connection.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``);
    await connection.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.query(`USE \`${TEST_DB}\``);
    await connection.query(schemaSql);
  } finally {
    await connection.end();
  }
}

export const TEST_PASSWORDS = {
  admin: 'Admin@12345',
  staff: 'Staff@12345',
  pending: 'Demo@12345',
};

/**
 * Truncate every table and insert baseline accounts:
 *  1 admin@medora.health  (admin, active)
 *  2 staff@medora.health  (staff, active)
 *  3 pending@medora.health (staff, pending)
 */
export async function resetTestData(): Promise<void> {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const table of TABLES) {
      await conn.query(`TRUNCATE TABLE \`${table}\``);
    }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    const rounds = 4;
    const adminHash = bcrypt.hashSync(TEST_PASSWORDS.admin, rounds);
    const staffHash = bcrypt.hashSync(TEST_PASSWORDS.staff, rounds);
    const pendingHash = bcrypt.hashSync(TEST_PASSWORDS.pending, rounds);

    await conn.query(
      `INSERT INTO users (id, full_name, email, password_hash, role, status, approved_at, created_at)
       VALUES (?, ?, ?, ?, 'admin', 'active', NOW(), NOW())`,
      [1, 'Test Administrator', 'admin@medora.health', adminHash],
    );
    await conn.query('UPDATE users SET approved_by = 1 WHERE id = 1');
    await conn.query(
      `INSERT INTO users (id, full_name, email, password_hash, role, status, approved_by, approved_at, created_at)
       VALUES (?, ?, ?, ?, 'staff', 'active', 1, NOW(), NOW())`,
      [2, 'Test Staff Member', 'staff@medora.health', staffHash],
    );
    await conn.query(
      `INSERT INTO users (id, full_name, email, password_hash, role, status, created_at)
       VALUES (?, ?, ?, ?, 'staff', 'pending', NOW())`,
      [3, 'Pending Applicant', 'pending@medora.health', pendingHash],
    );
    await conn.query('ALTER TABLE users AUTO_INCREMENT = 4');
  } finally {
    conn.release();
  }
}
