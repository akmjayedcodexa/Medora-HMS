import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';

/**
 * Recreate the configured database from database/schema.sql and, when --seed
 * is passed, load database/seed.sql (fictional demonstration records).
 *
 * WARNING: this drops and recreates the target database.
 * Usage: npm run db:init (schema + demo data) | npm run db:schema (empty schema)
 */
async function main(): Promise<void> {
  const withSeed = process.argv.includes('--seed');
  const databaseName = env.isTest ? env.db.testName : env.db.name;
  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
    throw new Error('Database name may only contain letters, numbers and underscores.');
  }

  const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
  const seedPath = path.resolve(__dirname, '../../../database/seed.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  const seedSql = withSeed ? fs.readFileSync(seedPath, 'utf8') : null;

  const connection = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    console.log(`Recreating database \`${databaseName}\` …`);
    await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    await connection.query(
      `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
    await connection.query(`USE \`${databaseName}\``);
    await connection.query(schemaSql);
    console.log('  ✓ schema applied (14 tables, InnoDB, foreign keys)');
    if (seedSql) {
      await connection.query(seedSql);
      console.log('  ✓ demonstration data loaded');
      console.log('    Admin: admin@medora.health / Admin@12345');
      console.log('    Staff: staff@medora.health / Staff@12345');
      console.log('    (Development demo accounts only — change or remove them before any real deployment.)');
    }
    console.log(`Database \`${databaseName}\` is ready.`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('Database initialization failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
