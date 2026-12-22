import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export interface ActivityLogRow extends RowDataPacket {
  id: number;
  userId: number | null;
  userName: string | null;
  userEmail: string | null;
  userRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  description: string;
  ipAddress: string | null;
  userPhotoPath: string | null;
  createdAt: string;
}

export async function insertActivityLog(
  data: {
    userId: number | null;
    action: string;
    resourceType: string;
    resourceId?: string | number | null;
    description: string;
    ipAddress?: string | null;
  },
  db: DbConnection = pool,
): Promise<void> {
  await executeStatement(
    db,
    `INSERT INTO activity_logs (user_id, \`action\`, resource_type, resource_id, description, ip_address)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      data.userId,
      data.action,
      data.resourceType,
      data.resourceId !== undefined && data.resourceId !== null ? String(data.resourceId) : null,
      data.description.slice(0, 255),
      data.ipAddress ?? null,
    ],
  );
}

export interface ListActivityFilters {
  search?: string;
  action?: string;
  resourceType?: string;
  userId?: number;
  from?: string;
  to?: string;
  limit: number;
  offset: number;
}

export async function listActivityLogs(
  filters: ListActivityFilters,
  db: DbConnection = pool,
): Promise<{ rows: ActivityLogRow[]; total: number }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.search) {
    where.push('(l.description LIKE ? OR l.`action` LIKE ? OR l.resource_id LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR doc.full_name LIKE ?)');
    const like = `%${escapeLike(filters.search)}%`;
    params.push(like, like, like, like, like, like);
  }
  if (filters.action) {
    where.push('l.`action` = ?');
    params.push(filters.action);
  }
  if (filters.resourceType) {
    where.push('l.resource_type = ?');
    params.push(filters.resourceType);
  }
  if (filters.userId) {
    where.push('l.user_id = ?');
    params.push(filters.userId);
  }
  if (filters.from) {
    where.push('l.created_at >= ?');
    params.push(`${filters.from} 00:00:00`);
  }
  if (filters.to) {
    where.push('l.created_at <= ?');
    params.push(`${filters.to} 23:59:59`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = await queryRows<ActivityLogRow>(
    db,
    `SELECT l.id, l.user_id AS userId, u.full_name AS userName, u.email AS userEmail, u.role AS userRole,
            COALESCE(doc.photo_path, u.photo_path) AS userPhotoPath,
            l.\`action\`, l.resource_type AS resourceType, l.resource_id AS resourceId,
            l.description, l.ip_address AS ipAddress, l.created_at AS createdAt
     FROM activity_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN doctors doc ON doc.id = u.doctor_id
     ${whereSql}
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM activity_logs l
     LEFT JOIN users u ON u.id = l.user_id
     LEFT JOIN doctors doc ON doc.id = u.doctor_id
     ${whereSql}`,
    params,
  );
  return { rows, total: Number(countRows[0]?.total ?? 0) };
}

export async function findAuditFacets(db: DbConnection = pool): Promise<{ actions: string[]; resourceTypes: string[] }> {
  const actionRows = await queryRows<RowDataPacket & { value: string }>(
    db,
    'SELECT DISTINCT `action` AS value FROM activity_logs ORDER BY `action` ASC',
  );
  const resourceRows = await queryRows<RowDataPacket & { value: string }>(
    db,
    'SELECT DISTINCT resource_type AS value FROM activity_logs ORDER BY resource_type ASC',
  );
  return {
    actions: actionRows.map((row) => row.value),
    resourceTypes: resourceRows.map((row) => row.value),
  };
}
