import { DbConnection, pool } from '../config/db';
import {
  findNotificationById,
  insertNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyActiveUsers,
  NotificationInput,
  NotificationRecipient,
  NotifyActiveUsersInput,
  NotificationRow,
} from '../repositories/notificationRepository';
import { AppError } from '../utils/AppError';
import type { UserRole } from '../types/auth';

export interface NotificationDto {
  id: number;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationActor {
  id: number;
  role: UserRole;
  doctorId?: number | null;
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

function recipientFromActor(actor: NotificationActor): NotificationRecipient {
  return { userId: actor.id, role: actor.role, doctorId: actor.doctorId ?? null };
}

export async function notifyUser(input: NotificationInput, db: DbConnection = pool): Promise<void> {
  await insertNotification(input, db);
}

export async function notifyOthers(
  input: NotifyActiveUsersInput,
  db: DbConnection = pool,
): Promise<void> {
  await notifyActiveUsers(input, db);
}

export async function getNotifications(actor: NotificationActor, limit = 20): Promise<{ items: NotificationDto[]; unreadCount: number }> {
  const { rows, unreadCount } = await listNotifications(recipientFromActor(actor), limit);
  return { items: rows.map(toDto), unreadCount };
}

export async function readNotification(actor: NotificationActor, notificationId: number): Promise<NotificationDto> {
  const recipient = recipientFromActor(actor);
  const existing = await findNotificationById(notificationId, recipient);
  if (!existing) throw AppError.notFound('Notification');
  if (!existing.isRead) await markNotificationRead(notificationId, recipient);
  return toDto({ ...existing, isRead: 1 });
}

export async function readAllNotifications(actor: NotificationActor): Promise<number> {
  return markAllNotificationsRead(recipientFromActor(actor));
}
