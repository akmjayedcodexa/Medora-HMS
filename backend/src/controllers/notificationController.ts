import { Request, Response } from 'express';
import { z } from 'zod';
import * as notificationService from '../services/notificationService';
import { parseIdParam } from '../middleware/validate';
import { sendSuccess } from '../utils/http';

const notificationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(15),
});

function actor(req: Request) {
  return {
    id: req.auth!.id,
    role: req.auth!.role,
    doctorId: req.auth!.doctorId ?? null,
  };
}

export async function list(req: Request, res: Response): Promise<void> {
  const { limit } = notificationQuerySchema.parse(req.query);
  const result = await notificationService.getNotifications(actor(req), limit);
  sendSuccess(res, result.items, { unreadCount: result.unreadCount });
}

export async function markRead(req: Request, res: Response): Promise<void> {
  const notification = await notificationService.readNotification(actor(req), parseIdParam(req));
  sendSuccess(res, notification);
}

export async function markAllRead(req: Request, res: Response): Promise<void> {
  const updated = await notificationService.readAllNotifications(actor(req));
  sendSuccess(res, { updated });
}
