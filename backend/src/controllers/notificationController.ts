import { Request, Response } from 'express';
import { z } from 'zod';
import * as notificationService from '../services/notificationService';
import { parseIdParam } from '../middleware/validate';
import { sendSuccess } from '../utils/http';

const notificationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

export async function list(req: Request, res: Response): Promise<void> {
  const { limit } = notificationQuerySchema.parse(req.query);
  const result = await notificationService.getNotifications(req.auth!.id, limit);
  sendSuccess(res, result.items, { unreadCount: result.unreadCount });
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const notification = await notificationService.readNotification(req.auth!.id, parseIdParam(req));
  sendSuccess(res, notification);
}

export async function markAllRead(req: Request, res: Response): Promise<void> {
  const updated = await notificationService.readAllNotifications(req.auth!.id);
  sendSuccess(res, { updated });
}
