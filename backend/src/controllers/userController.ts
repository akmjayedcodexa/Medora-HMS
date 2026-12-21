import { Request, Response } from 'express';
import * as userService from '../services/userService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendSuccess } from '../utils/http';
import { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/userValidators';

function actor(req: Request): { userId: number; ipAddress: string | null } {
  return { userId: req.auth!.id, ipAddress: clientIp(req) };
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListUsersQuery;
  const result = await userService.listUsers(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { counts: result.counts }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.getUser(parseIdParam(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  sendCreated(res, await userService.createUser(req.body as CreateUserInput, actor(req)));
}

export async function update(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.updateUser(parseIdParam(req), req.body as UpdateUserInput, actor(req)));
}

export async function approve(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.approveUser(parseIdParam(req), actor(req)));
}

export async function reject(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.rejectUser(parseIdParam(req), actor(req)));
}

export async function block(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.blockUser(parseIdParam(req), actor(req)));
}

export async function unblock(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.unblockUser(parseIdParam(req), actor(req)));
}
