import { env, isEmailPasswordRecoveryEnabled } from '../config/env';
import { withTransaction } from '../config/db';
import { findUserByEmail, findUserByIdForUpdate, incrementTokenVersion, updateUserPasswordState } from '../repositories/userRepository';
import { invalidateEmailChangeTokensForUser } from '../repositories/emailChangeRepository';
import { invalidateUserChallenges } from '../repositories/authChallengeRepository';
import {
  cleanupExpiredPasswordResetTokens,
  consumePasswordResetToken,
  createPasswordResetToken,
  findPasswordResetTokenForUpdate,
  invalidatePasswordResetTokensForUser,
} from '../repositories/passwordResetRepository';
import { AppError } from '../utils/AppError';
import { generateOpaqueToken, hashOpaqueValue } from '../utils/crypto';
import { hashPassword, verifyPassword } from '../utils/password';
import { sendPasswordResetEmail, trackBackgroundDelivery } from '../utils/mailService';
import { sanitizeErrorForLog } from '../utils/logSanitizer';
import { logger } from '../utils/logger';
import { audit } from './auditService';

interface RequestMeta {
  ipAddress?: string | null;
}

const GENERIC_REQUEST_MESSAGE = 'If an account matches that email address, password reset instructions will be sent.';
const TIMING_BASELINE_MS = 15;

function timingDelay(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, TIMING_BASELINE_MS));
}

export function emailPasswordRecoveryAvailable(): boolean {
  return isEmailPasswordRecoveryEnabled();
}

export async function requestPasswordReset(email: string, meta: RequestMeta = {}): Promise<{ message: string }> {
  if (!isEmailPasswordRecoveryEnabled()) {
    throw new AppError(
      503,
      'PASSWORD_RECOVERY_UNAVAILABLE',
      'Email password recovery is not configured. Contact a system administrator for an assisted password reset.',
    );
  }
  const user = await findUserByEmail(email);
  if (user && user.status === 'active') {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueValue(rawToken);
    const expiresAt = new Date(Date.now() + env.passwordResetTtlMinutes * 60 * 1000);

    await withTransaction(async (conn) => {
      await createPasswordResetToken(
        { userId: user.id, tokenHash, expiresAt, requestedIp: meta.ipAddress ?? null },
        conn,
      );
      await audit(
        {
          userId: user.id,
          action: 'auth.password_reset_requested',
          resourceType: 'user',
          resourceId: user.id,
          description: `Password reset email requested for ${user.email}`,
          ipAddress: meta.ipAddress ?? null,
        },
        conn,
      );
      await cleanupExpiredPasswordResetTokens(conn);
    });

    // Token is carried in the URL fragment so it is never sent to Nginx/HTTP
    // access logs. Delivery is asynchronous and failures are recorded internally
    // without changing the public response for any account.
    const resetUrl = `${env.appUrl}/reset-password#token=${encodeURIComponent(rawToken)}`;
    const delivery = sendPasswordResetEmail(user.email, user.fullName, resetUrl, env.passwordResetTtlMinutes)
      .catch(async (error) => {
        await invalidatePasswordResetTokensForUser(user.id).catch(() => undefined);
        logger.warn('mail.password_reset_delivery_failed', {
          userId: user.id,
          error: sanitizeErrorForLog(error),
        });
      });
    trackBackgroundDelivery(delivery);
  }
  // Apply the same minimum response baseline to existing and nonexistent
  // accounts; SMTP delivery no longer blocks or alters the status/body.
  await timingDelay();
  return { message: GENERIC_REQUEST_MESSAGE };
}

const INVALID_RESET_MESSAGE = 'This password reset link is invalid or has expired. Request a new reset link or contact a system administrator.';

export async function resetPasswordWithToken(
  token: string,
  newPassword: string,
  meta: RequestMeta = {},
): Promise<{ message: string }> {
  const tokenHash = hashOpaqueValue(token);
  await withTransaction(async (conn) => {
    const record = await findPasswordResetTokenForUpdate(tokenHash, conn);
    if (!record || record.usedAt) throw AppError.badRequest(INVALID_RESET_MESSAGE, 'INVALID_RESET_TOKEN');
    const expiresAt = new Date(record.expiresAt.replace(' ', 'T'));
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw AppError.badRequest(INVALID_RESET_MESSAGE, 'INVALID_RESET_TOKEN');
    }
    const user = await findUserByIdForUpdate(record.userId, conn);
    if (!user || user.status !== 'active') throw AppError.badRequest(INVALID_RESET_MESSAGE, 'INVALID_RESET_TOKEN');

    const sameAsCurrent = await verifyPassword(newPassword, user.passwordHash);
    if (sameAsCurrent) {
      throw AppError.unprocessable('Please correct the highlighted fields.', [
        { field: 'newPassword', message: 'New password must differ from your current password.' },
      ]);
    }
    const newHash = await hashPassword(newPassword);
    const consumed = await consumePasswordResetToken(record.id, conn);
    if (!consumed) throw AppError.badRequest(INVALID_RESET_MESSAGE, 'INVALID_RESET_TOKEN');
    await updateUserPasswordState(user.id, newHash, false, conn);
    await incrementTokenVersion(user.id, conn);
    await invalidatePasswordResetTokensForUser(user.id, conn);
    await invalidateEmailChangeTokensForUser(user.id, conn);
    await invalidateUserChallenges(user.id, conn);
    await audit(
      {
        userId: user.id,
        action: 'auth.password_reset',
        resourceType: 'user',
        resourceId: user.id,
        description: `${user.fullName} completed a password reset; all earlier sessions were invalidated`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
  return { message: 'Your password has been reset. Sign in with your new password.' };
}
