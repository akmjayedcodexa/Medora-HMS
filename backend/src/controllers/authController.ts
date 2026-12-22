import { Request, Response } from 'express';
import * as authService from '../services/authService';
import * as userService from '../services/userService';
import { AppError } from '../utils/AppError';
import type { UploadedPhotoFile } from '../utils/profilePhoto';
import { sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { clearRefreshCookie, REFRESH_COOKIE_NAME, setRefreshCookie } from '../utils/cookies';
import { clientIp } from '../services/auditService';
import { ChangePasswordInput, LoginInput, RegisterInput, UpdateProfileInput } from '../validators/authValidators';

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.register(req.body as RegisterInput, { ipAddress: clientIp(req) });
  sendCreated(res, result, undefined);
}

export async function login(req: Request, res: Response): Promise<void> {
  const session = await authService.login(req.body as LoginInput, { ipAddress: clientIp(req) });
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  sendSuccess(res, { user: session.user, accessToken: session.accessToken });
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const session = await authService.refreshSession(token);
    setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
    sendSuccess(res, { user: session.user, accessToken: session.accessToken });
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  const header = req.headers.authorization;
  const accessToken = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  await authService.logout(accessToken, refreshToken, { ipAddress: clientIp(req) });
  clearRefreshCookie(res);
  sendNoContent(res);
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await authService.getCurrentUser(req.auth!.id);
  sendSuccess(res, user);
}

// ----- Profile endpoints (/api/profile) -----

export async function getProfile(req: Request, res: Response): Promise<void> {
  const user = await authService.getCurrentUser(req.auth!.id);
  sendSuccess(res, user);
}

export async function updateProfile(req: Request, res: Response): Promise<void> {
  const user = await authService.updateOwnProfile(req.auth!.id, req.body as UpdateProfileInput, {
    ipAddress: clientIp(req),
  });
  sendSuccess(res, user);
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  await authService.changeOwnPassword(req.auth!.id, req.body as ChangePasswordInput, { ipAddress: clientIp(req) });
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'Password updated. All sessions have been signed out; please sign in again.' });
}

// ----- Profile photo endpoints (/api/profile/photo) -----

export async function uploadOwnPhoto(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    throw AppError.unprocessable('Choose a JPEG, PNG or WebP image to upload.', [
      { field: 'photo', message: 'Attach a single image using the "photo" field (max 5 MB).' },
    ]);
  }
  const user = await userService.updateOwnPhoto(req.auth!.id, req.file as UploadedPhotoFile, { ipAddress: clientIp(req) });
  sendSuccess(res, user);
}

export async function removeOwnPhoto(req: Request, res: Response): Promise<void> {
  const user = await userService.removeOwnPhoto(req.auth!.id, { ipAddress: clientIp(req) });
  sendSuccess(res, user);
}
