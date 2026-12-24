import { Request, Response } from 'express';
import * as authService from '../services/authService';
import * as mfaService from '../services/mfaService';
import * as passwordResetService from '../services/passwordResetService';
import * as emailChangeService from '../services/emailChangeService';
import * as userService from '../services/userService';
import { env, isEmailPasswordRecoveryEnabled, isRegistrationEnabled } from '../config/env';
import { AppError } from '../utils/AppError';
import type { UploadedPhotoFile } from '../utils/profilePhoto';
import { sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { clearRefreshCookie, REFRESH_COOKIE_NAME, setRefreshCookie } from '../utils/cookies';
import { clientIp } from '../services/auditService';
import {
  ChangePasswordInput,
  ChangeRequiredPasswordInput,
  ConfirmEmailChangeInput,
  EmailChangeRequestInput,
  ForgotPasswordInput,
  LoginInput,
  MfaDisableInput,
  MfaEnableInput,
  MfaVerifyInput,
  ProfileMfaEnableInput,
  ProfileMfaSetupInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from '../validators/authValidators';

/** Development-only login helper data; never returned in production or test. */
const DEMO_ACCOUNTS = [
  { label: 'System administrator', email: 'admin@medora.health', password: 'Admin@12345', detail: 'All modules, account approvals, audit log' },
  { label: 'Hospital staff', email: 'staff@medora.health', password: 'Staff@12345', detail: 'Clinical, scheduling and billing operations' },
  { label: 'Doctor', email: 'aisha.rahman@medora.health', password: 'Doctor@12345', detail: 'Scoped clinical workspace, assigned patients and consultation notes' },
];

export async function getAuthConfig(_req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  sendSuccess(res, {
    registrationEnabled: isRegistrationEnabled(),
    emailPasswordRecoveryEnabled: isEmailPasswordRecoveryEnabled(),
  });
}

/** Development-only login helper endpoint; never mounted in production. */
export async function getDevDemoAccounts(_req: Request, res: Response): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  sendSuccess(res, env.demoCredentialsEnabled ? DEMO_ACCOUNTS : []);
}

export async function register(req: Request, res: Response): Promise<void> {
  const result = await authService.register(req.body as RegisterInput, { ipAddress: clientIp(req) });
  sendCreated(res, result, undefined);
}

export async function login(req: Request, res: Response): Promise<void> {
  const result = await authService.login(req.body as LoginInput, { ipAddress: clientIp(req) });
  if ('mfaRequired' in result || 'mfaEnrollmentRequired' in result) {
    sendSuccess(res, result);
    return;
  }
  setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
  if ('passwordChangeRequired' in result) {
    sendSuccess(res, { user: result.user, accessToken: result.accessToken, passwordChangeRequired: true });
    return;
  }
  sendSuccess(res, { user: result.user, accessToken: result.accessToken });
}

export async function verifyMfa(req: Request, res: Response): Promise<void> {
  if (!req.restricted) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  const session = await mfaService.verifyMfaLoginChallenge(req.restricted, req.body as MfaVerifyInput, {
    ipAddress: clientIp(req),
  });
  setRefreshCookie(res, session.refreshToken, session.refreshExpiresAt);
  sendSuccess(res, { user: session.user, accessToken: session.accessToken });
}

export async function startMfaEnrollment(req: Request, res: Response): Promise<void> {
  if (!req.restricted) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  const setup = await mfaService.startMfaSetupForLoginChallenge(req.restricted);
  sendSuccess(res, setup);
}

export async function completeMfaEnrollment(req: Request, res: Response): Promise<void> {
  if (!req.restricted) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  const { code } = req.body as MfaEnableInput;
  const result = await mfaService.completeLoginMfaEnrollment(req.restricted, code, { ipAddress: clientIp(req) });
  setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
  sendSuccess(res, { user: result.user, accessToken: result.accessToken, recoveryCodes: result.recoveryCodes });
}

export async function requestOwnEmailChange(req: Request, res: Response): Promise<void> {
  const result = await emailChangeService.requestOwnEmailChange(
    req.auth!.id,
    req.body as EmailChangeRequestInput,
    req.auth!.tokenVersion,
    { ipAddress: clientIp(req) },
  );
  sendSuccess(res, result);
}

export async function confirmEmailChange(req: Request, res: Response): Promise<void> {
  const result = await emailChangeService.confirmEmailChange((req.body as ConfirmEmailChangeInput).token, {
    ipAddress: clientIp(req),
  });
  clearRefreshCookie(res);
  sendSuccess(res, result);
}

export async function changeRequiredPassword(req: Request, res: Response): Promise<void> {
  await authService.changeRequiredPassword(req.auth!.id, req.body as ChangeRequiredPasswordInput, {
    ipAddress: clientIp(req),
  });
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'Temporary password changed. Please sign in with your new password.' });
}

export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const result = await passwordResetService.requestPasswordReset((req.body as ForgotPasswordInput).email, {
    ipAddress: clientIp(req),
  });
  sendSuccess(res, result);
}

export async function resetPassword(req: Request, res: Response): Promise<void> {
  const input = req.body as ResetPasswordInput;
  const result = await passwordResetService.resetPasswordWithToken(input.token, input.newPassword, {
    ipAddress: clientIp(req),
  });
  clearRefreshCookie(res);
  sendSuccess(res, result);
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
  await authService.changeOwnPassword(
    req.auth!.id,
    req.body as ChangePasswordInput,
    { ipAddress: clientIp(req) },
    req.auth!.tokenVersion,
  );
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'Password updated. All sessions have been signed out; please sign in again.' });
}

export async function startOwnMfaSetup(req: Request, res: Response): Promise<void> {
  const { currentPassword } = req.body as ProfileMfaSetupInput;
  const setup = await mfaService.startMfaSetupForAuthenticatedUser(
    req.auth!.id,
    currentPassword,
    req.auth!.tokenVersion,
    { ipAddress: clientIp(req) },
  );
  sendSuccess(res, setup);
}

export async function enableOwnMfa(req: Request, res: Response): Promise<void> {
  const { currentPassword, code } = req.body as ProfileMfaEnableInput;
  const result = await mfaService.enableMfaForAuthenticatedUser(
    req.auth!.id,
    { currentPassword, code },
    req.auth!.tokenVersion,
    { ipAddress: clientIp(req) },
  );
  setRefreshCookie(res, result.session.refreshToken, result.session.refreshExpiresAt);
  sendSuccess(res, { user: result.user, recoveryCodes: result.recoveryCodes, accessToken: result.session.accessToken });
}

export async function disableOwnMfa(req: Request, res: Response): Promise<void> {
  const input = req.body as MfaDisableInput;
  await mfaService.disableMfa(req.auth!.id, input, req.auth!.tokenVersion, { ipAddress: clientIp(req) });
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'Multi-factor authentication disabled. All sessions were signed out; please sign in again.' });
}

export async function regenerateOwnRecoveryCodes(req: Request, res: Response): Promise<void> {
  const input = req.body as MfaDisableInput;
  const recoveryCodes = await mfaService.regenerateRecoveryCodes(req.auth!.id, input, req.auth!.tokenVersion, {
    ipAddress: clientIp(req),
  });
  sendSuccess(res, { recoveryCodes });
}

export async function revokeOwnSessions(req: Request, res: Response): Promise<void> {
  await authService.revokeAllOwnSessions(req.auth!.id, { ipAddress: clientIp(req) });
  clearRefreshCookie(res);
  sendSuccess(res, { message: 'All active sessions were revoked. Please sign in again.' });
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
