import { Request } from 'express';
import { DbConnection, pool } from '../config/db';
import { insertActivityLog } from '../repositories/activityLogRepository';

export interface AuditEntry {
  userId: number | null;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  description: string;
  ipAddress?: string | null;
}

/**
 * Extract the client IP in a proxy-safe, human-readable form.
 */
export function clientIp(req: Request): string | null {
  const ip = req.ip || req.socket.remoteAddress || null;
  if (!ip) return null;
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

/**
 * Persist an audit log entry. Pass the active transaction connection so the
 * business change and its audit record commit or roll back atomically.
 */
export async function audit(entry: AuditEntry, db: DbConnection = pool): Promise<void> {
  await insertActivityLog(entry, db);
}

export function auditFromRequest(
  req: Request,
  action: string,
  resourceType: string,
  resourceId: string | number | null,
  description: string,
  userId?: number | null,
  db: DbConnection = pool,
): Promise<void> {
  return audit(
    {
      userId: userId !== undefined ? userId : req.auth?.id ?? null,
      action,
      resourceType,
      resourceId,
      description,
      ipAddress: clientIp(req),
    },
    db,
  );
}
