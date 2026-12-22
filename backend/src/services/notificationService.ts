import { DbConnection, pool } from '../config/db';
import {
  findNotificationById,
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
  const existing = await findNotificationById(notificationId, userId);
  if (!existing) throw AppError.notFound('Notification');
  if (!existing.isRead) await markNotificationRead(notificationId, userId);
  return toDto({ ...existing, isRead: 1 });
}

export async function readAllNotifications(userId: number): Promise<number> {
  return markAllNotificationsRead(userId);
}
