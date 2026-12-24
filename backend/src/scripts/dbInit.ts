import fs from 'fs';
import path from 'path';
import mysql from 'mysql2/promise';
import { env } from '../config/env';
import { mysqlConnectionSecurityOptions } from '../config/mysqlConnection';

export interface InitCliOptions {
  withSeed: boolean;
  reset: boolean;
  force: boolean;
}

export type InitDecision =
  | { ok: true; options: InitCliOptions }
  | { ok: false; message: string };

/**
 * Pure guard for destructive CLI flags, kept separate from the database code
 * so it can be unit-tested. Initialization is non-destructive unless both
 * --reset and --force are supplied, and production resets require an explicit
 * ALLOW_DB_RESET=true environment opt-in.
 */
export function resolveInitOptions(
  argv: string[],
  nodeEnv: string = env.nodeEnv,
  allowResetEnv: string | undefined = process.env.ALLOW_DB_RESET,
  databaseName: string = env.db.name,
  allowDemoSeedEnv: string | undefined = process.env.ALLOW_DEMO_SEED,
): InitDecision {
  const args = new Set(argv);
  const options: InitCliOptions = {
    withSeed: args.has('--seed'),
    reset: args.has('--reset'),
    force: args.has('--force'),
  };
  if (options.withSeed && nodeEnv === 'production' && allowDemoSeedEnv !== 'true') {
    return {
      ok: false,
      message:
        'Refusing to load demonstration data while NODE_ENV=production.\n' +
        'Demo accounts use well-known passwords and are never seeded by the production CLI.\n' +
        'Use `npm run db:schema` and create the first administrator with `npm run create-admin -- ...`.',
    };
  }
  if (!options.reset) return { ok: true, options };

  if (!options.force) {
    return {
      ok: false,
      message:
        `Refusing to reset database \`${databaseName}\` without confirmation.\n` +
        'This operation permanently deletes all data in that database.\n' +
        'If you are sure, run: npm run db:reset -- --force',
    };
  }
  if (nodeEnv === 'production' && allowResetEnv !== 'true') {
    return {
      ok: false,
      message:
        'Refusing to reset a database while NODE_ENV=production.\n' +
        'Set ALLOW_DB_RESET=true only if you have a verified backup and really intend to wipe it.',
    };
  }
  return { ok: true, options };
}

/**
 * Database initializer.
 *
 * Default (safe) behaviour — non-destructive:
 *   - creates the database if it does not exist;
 *   - applies database/schema.sql only when the database has no tables yet;
 *   - loads demo data only when the schema was just created and --seed is passed;
 *   - if the database already contains tables, nothing is changed.
 *
 * Destructive reset (explicit opt-in):
 *   --reset --force   drops and recreates the database, then applies the schema
 *                     (and demo data when --seed is also passed).
 *
 * Usage:
 *   npm run db:init              safe init + demo data (fresh database only)
 *   npm run db:schema            safe init, empty schema (fresh database only)
 *   npm run db:reset -- --force  destructive reset + demo data
 */
async function main(): Promise<void> {
  const databaseName = env.isTest ? env.db.testName : env.db.name;
  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) {
    throw new Error('Database name may only contain letters, numbers and underscores.');
  }

  const decision = resolveInitOptions(process.argv.slice(2), env.nodeEnv, process.env.ALLOW_DB_RESET, databaseName, process.env.ALLOW_DEMO_SEED);
  if (!decision.ok) {
    console.error(decision.message);
    process.exit(1);
  }
  const { withSeed, reset } = decision.options;
  const force = decision.options.force;
  // Hard production guard for the real CLI: demo seeding is never performed in
  // production, even if a legacy ALLOW_DEMO_SEED=true override is present.
  if (env.isProduction && withSeed) {
    console.error('Refusing to load demonstration data while NODE_ENV=production. Use db:schema and create the first administrator with create-admin.');
    process.exit(1);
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
    ...mysqlConnectionSecurityOptions(),
  });

  try {
    const [dbRows] = await connection.query<mysql.RowDataPacket[]>(
      'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
      [databaseName],
    );
    const exists = dbRows.length > 0;
    let tableCount = 0;
    if (exists) {
      const [countRows] = await connection.query<mysql.RowDataPacket[]>(
        'SELECT COUNT(*) AS total FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
        [databaseName],
      );
      tableCount = Number(countRows[0]?.total ?? 0);
    }

    if (reset) {
      console.log(`Resetting database \`${databaseName}\` (--reset --force) …`);
      await connection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
      await createAndPopulate(connection, databaseName, schemaSql, seedSql);
      return;
    }

    if (exists && tableCount > 0) {
      console.log(
        `Database \`${databaseName}\` already contains ${tableCount} table${tableCount === 1 ? '' : 's'} — nothing was changed.\n` +
          'Database initialization is non-destructive by default.\n' +
          'To begin from a clean, empty schema, choose a new database name or drop the existing one manually.\n' +
          'To wipe this database and reload demonstration data, run: npm run db:reset -- --force',
      );
      return;
    }

    if (!exists) {
      console.log(`Creating database \`${databaseName}\` …`);
    } else {
      console.log(`Database \`${databaseName}\` exists but has no tables — applying schema …`);
    }
    if (!exists) {
      await connection.query(
        `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
    }
    await connection.query(`USE \`${databaseName}\``);
    await connection.query(schemaSql);
    console.log('  ✓ schema applied (InnoDB, foreign keys)');
    if (seedSql) {
      await connection.query(seedSql);
      console.log('  ✓ demonstration data loaded');
      console.log('    Admin: admin@medora.health / Admin@12345');
      console.log('    Staff: staff@medora.health / Staff@12345');
      console.log('    Doctor: aisha.rahman@medora.health / Doctor@12345');
      console.log('    (Development demo accounts only — change or remove them before any real deployment.)');
    }
    console.log(`Database \`${databaseName}\` is ready.`);
  } finally {
    await connection.end();
  }
}

async function createAndPopulate(
  connection: mysql.Connection,
  databaseName: string,
  schemaSql: string,
  seedSql: string | null,
): Promise<void> {
  await connection.query(
    `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  await connection.query(`USE \`${databaseName}\``);
  await connection.query(schemaSql);
  console.log('  ✓ schema applied (InnoDB, foreign keys)');
  if (seedSql) {
    await connection.query(seedSql);
    console.log('  ✓ demonstration data loaded');
    console.log('    Admin: admin@medora.health / Admin@12345');
    console.log('    Staff: staff@medora.health / Staff@12345');
    console.log('    Doctor: aisha.rahman@medora.health / Doctor@12345');
    console.log('    (Development demo accounts only — change or remove them before any real deployment.)');
  }
  console.log(`Database \`${databaseName}\` is ready.`);
}

// Only execute when run as a script (importing the guard helpers must be side-effect free).
if (typeof require !== 'undefined' && require.main === module) {
  main().catch((error) => {
    console.error('Database initialization failed:', error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
