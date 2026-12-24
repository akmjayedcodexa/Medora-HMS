import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { mysqlConnectionSecurityOptions } from '../config/mysqlConnection';

/**
 * Non-destructive migration runner.
 *
 * Applies every database/migrations/*.sql file that has not been recorded in
 * schema_migrations yet. Migration files must be idempotent and must not drop
 * or truncate existing tables. Safe to run repeatedly.
 *
 * Usage: npm run db:migrate
 */
async function main(): Promise<void> {
  const databaseName = env.isTest ? env.db.testName : env.db.name;
  const migrationsDir = path.resolve(__dirname, '../../../database/migrations');

  if (!fs.existsSync(migrationsDir)) {
    console.log('No database/migrations directory found — nothing to migrate.');
    return;
  }
  const files = fs
    .readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const connection = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    database: databaseName,
    multipleStatements: true,
    charset: 'utf8mb4',
    ...mysqlConnectionSecurityOptions(),
  });

  try {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         version VARCHAR(255) NOT NULL,
         applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
         PRIMARY KEY (version)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );
    const [rows] = await connection.query<mysql.RowDataPacket[]>('SELECT version FROM schema_migrations');
    const applied = new Set(rows.map((row) => String(row.version)));

    let appliedCount = 0;
    for (const file of files) {
      if (applied.has(file)) {
        console.log(`  • ${file} (already applied)`);
        continue;
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      console.log(`Applying migration ${file} …`);
      await connection.query(sql);
      await connection.query('INSERT IGNORE INTO schema_migrations (version) VALUES (?)', [file]);
      appliedCount += 1;
      console.log(`  ✓ ${file} applied`);
    }
    console.log(
      appliedCount === 0
        ? `Database \`${databaseName}\` is up to date — no migrations applied.`
        : `Applied ${appliedCount} migration(s) to \`${databaseName}\` without deleting existing data.`,
    );
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('Unknown database')) {
    console.error(`Database not found. Run "npm run db:init" first. (${message})`);
  } else {
    console.error('Database migration failed:', message);
  }
  process.exit(1);
});
