import { DbConnection, pool } from '../config/db';
import {
  insertNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyActiveUsers,
  NotificationRow,
} from '../repositories/notificationRepository';
import { AppError } from '../utils/AppError';

export interface NotificationDto {
  id: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

function toDto(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    link: row.link,
    isRead: Boolean(row.isRead),
    createdAt: row.createdAt,
  };
}

export async function notifyUser(input: { userId: number; type: string; title: string; message: string; link?: string | null }, db: DbConnection = pool): Promise<void> {
  await insertNotification(input, db);
}

export async function notifyOthers(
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
  await notifyActiveUsers(input, db);
}

export async function getNotifications(userId: number, limit = 20): Promise<{ items: NotificationDto[]; unreadCount: number }> {
  const { rows, unreadCount } = await listNotifications(userId, limit);
  return { items: rows.map(toDto), unreadCount };
}

export async function readNotification(userId: number, notificationId: number): Promise<NotificationDto> {
  const ok = await markNotificationRead(notificationId, userId);
  if (!ok) throw AppError.notFound('Notification');
  const { rows } = await listNotifications(userId, 100);
  const row = rows.find((item) => item.id === notificationId);
  if (!row) throw AppError.notFound('Notification');
  return toDto(row);
}

export async function readAllNotifications(userId: number): Promise<number> {
  return markAllNotificationsRead(userId);
}
