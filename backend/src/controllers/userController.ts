import { Request, Response } from 'express';
import { AppError } from '../utils/AppError';
import * as userService from '../services/userService';
import * as emailChangeService from '../services/emailChangeService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/userValidators';
import { currentPasswordConfirmationSchema, emailChangeRequestSchema } from '../validators/authValidators';
import { clearRefreshCookie } from '../utils/cookies';
import { sendStoredProfilePhoto } from '../utils/photoResponse';
import type { UploadedPhotoFile } from '../utils/profilePhoto';

function actor(req: Request): { userId: number; ipAddress: string | null; tokenVersion: number } {
  return { userId: req.auth!.id, ipAddress: clientIp(req), tokenVersion: req.auth!.tokenVersion };
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListUsersQuery;
  const result = await userService.listUsers(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { counts: result.counts }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.getUser(parseIdParam(req)));
}

export async function photo(req: Request, res: Response): Promise<void> {
  const reference = await userService.getUserPhotoReference(parseIdParam(req), { id: req.auth!.id, role: req.auth!.role });
  if (!reference.photoPath) throw AppError.notFound('Profile photo');
  sendStoredProfilePhoto(res, reference.kind, reference.photoPath);
}

export async function create(req: Request, res: Response): Promise<void> {
  const created = await userService.createUser(req.body as CreateUserInput, actor(req), req.file as UploadedPhotoFile | undefined);
  sendCreated(res, created);
}

export async function update(req: Request, res: Response): Promise<void> {
  const updated = await userService.updateUser(parseIdParam(req), req.body as UpdateUserInput, actor(req), {
    file: req.file as UploadedPhotoFile | undefined,
  });
  sendSuccess(res, updated);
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

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const { currentPassword, mfaCode } = currentPasswordConfirmationSchema.parse(req.body);
  sendSuccess(res, await userService.resetUserPasswordByAdmin(parseIdParam(req), currentPassword, actor(req), mfaCode));
}

export async function resetMfa(req: Request, res: Response): Promise<void> {
  const { currentPassword, mfaCode } = currentPasswordConfirmationSchema.parse(req.body);
  sendSuccess(res, await userService.resetUserMfaByAdmin(parseIdParam(req), currentPassword, actor(req), mfaCode));
}

export async function changeEmail(req: Request, res: Response): Promise<void> {
  const id = parseIdParam(req);
  const input = emailChangeRequestSchema.parse(req.body);
  const updated = await emailChangeService.adminChangeUserEmail(
    id,
    { newEmail: input.newEmail, currentPassword: input.currentPassword, mfaCode: input.mfaCode },
    actor(req),
  );
  if (id === req.auth!.id) clearRefreshCookie(res);
  sendSuccess(res, updated);
}

export async function revokeSessions(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await userService.revokeUserSessions(parseIdParam(req), actor(req)));
}
