import fs from 'fs';
import type { PoolOptions } from 'mysql2/promise';
import { env } from './env';

export function mysqlSslOptions(): PoolOptions['ssl'] {
  if (!env.db.ssl) return undefined;
  if (env.db.sslCaPath) {
    return { ca: fs.readFileSync(env.db.sslCaPath, 'utf8'), rejectUnauthorized: true };
  }
  return { rejectUnauthorized: true };
}

export function mysqlServerPublicKeyOption(): { serverPublicKey?: string } {
  if (!env.db.serverPublicKeyPath) return {};
  return { serverPublicKey: fs.readFileSync(env.db.serverPublicKeyPath, 'utf8') };
}

export function mysqlConnectionSecurityOptions(): Pick<PoolOptions, 'ssl' | 'serverPublicKey'> {
  return {
    ssl: mysqlSslOptions(),
    ...mysqlServerPublicKeyOption(),
  };
}
