import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';

export interface NotificationRow extends RowDataPacket {
  id: number;
  userId: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: number | boolean;
  createdAt: string;
}

export interface NotificationInput {
  userId: number;
  type: string;
  title: string;
  message: string;
  link?: string | null;
}

export async function insertNotification(input: NotificationInput, db: DbConnection = pool): Promise<void> {
  await executeStatement(
    db,
    'INSERT INTO notifications (user_id, type, title, message, link) VALUES (?, ?, ?, ?, ?)',
    [input.userId, input.type, input.title.slice(0, 150), input.message.slice(0, 300), input.link ?? null],
  );
}

/**
 * Fan out a notification to all active users (optionally restricted to roles),
 * excluding the user who performed the action. Uses a single INSERT…SELECT.
 */
export async function notifyActiveUsers(
  input: {
    type: string;
    title: string;
    message: string;
    link?: string | null;
    excludeUserId?: number | null;
    roles?: ('admin' | 'staff')[];
  },
  db: DbConnection = pool,
): Promise<void> {
  const params: unknown[] = [input.type, input.title.slice(0, 150), input.message.slice(0, 300), input.link ?? null];
  let sql = `INSERT INTO notifications (user_id, type, title, message, link)
             SELECT id, ?, ?, ?, ? FROM users WHERE status = 'active'`;
  if (input.roles && input.roles.length > 0) {
    sql += ` AND role IN (${input.roles.map(() => '?').join(', ')})`;
    params.push(...input.roles);
  }
  if (input.excludeUserId) {
    sql += ' AND id <> ?';
    params.push(input.excludeUserId);
  }
  await executeStatement(db, sql, params);
}

export async function listNotifications(
  userId: number,
  limit: number,
  db: DbConnection = pool,
): Promise<{ rows: NotificationRow[]; unreadCount: number }> {
  const rows = await queryRows<NotificationRow>(
    db,
    `SELECT id, user_id AS userId, type, title, message, link, is_read AS isRead, created_at AS createdAt
     FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
    [userId, limit],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = 0',
    [userId],
  );
  return { rows, unreadCount: Number(countRows[0]?.total ?? 0) };
}

export async function findNotificationById(id: number, userId: number, db: DbConnection = pool): Promise<NotificationRow | null> {
  const rows = await queryRows<NotificationRow>(
    db,
    `SELECT id, user_id AS userId, type, title, message, link, is_read AS isRead, created_at AS createdAt
     FROM notifications WHERE id = ? AND user_id = ? LIMIT 1`,
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function markNotificationRead(id: number, userId: number, db: DbConnection = pool): Promise<boolean> {
  const result = await executeStatement(
    db,
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  return result.affectedRows > 0;
}

export async function markAllNotificationsRead(userId: number, db: DbConnection = pool): Promise<number> {
  const result = await executeStatement(db, 'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [userId]);
  return result.affectedRows;
}
