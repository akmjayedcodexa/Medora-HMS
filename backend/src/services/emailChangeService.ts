import { env, isEmailPasswordRecoveryEnabled } from '../config/env';
import { DbConnection, withTransaction } from '../config/db';
import {
  findUserByEmail,
  findUserByIdForUpdate,
  incrementTokenVersion,
  toPublicUser,
  updateLinkedDoctorEmail,
  updateUserEmail,
  UserRow,
} from '../repositories/userRepository';
import {
  cleanupExpiredEmailChangeTokens,
  consumeEmailChangeToken,
  createEmailChangeToken,
  findEmailChangeTokenForUpdate,
  invalidateEmailChangeTokensForUser,
} from '../repositories/emailChangeRepository';
import { invalidatePasswordResetTokensForUser } from '../repositories/passwordResetRepository';
import { invalidateUserChallenges } from '../repositories/authChallengeRepository';
import { AppError } from '../utils/AppError';
import { generateOpaqueToken, hashOpaqueValue } from '../utils/crypto';
import {
  sendEmailChangeVerificationEmail,
  sendEmailChangedNotification,
  trackBackgroundDelivery,
} from '../utils/mailService';
import { audit } from './auditService';
import { verifySensitiveStepUp } from './stepUpService';

interface RequestMeta {
  ipAddress?: string | null;
}

export interface AdminActorContext extends RequestMeta {
  userId: number;
  tokenVersion: number;
}

const INVALID_EMAIL_TOKEN_MESSAGE = 'This email verification link is invalid or has expired.';

function isDuplicateEntry(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ER_DUP_ENTRY';
}

function isExpiredMysqlDate(value: string): boolean {
  const parsed = new Date(value.replace(' ', 'T'));
  return Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now();
}

async function applyEmailChange(
  conn: DbConnection,
  user: UserRow,
  newEmail: string,
): Promise<void> {
  try {
    await updateUserEmail(user.id, newEmail, conn);
  } catch (error) {
    if (isDuplicateEntry(error)) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
        { field: 'newEmail', message: 'This email is already registered.' },
      ]);
    }
    throw error;
  }
  if (user.doctorId) {
    await updateLinkedDoctorEmail(user.doctorId, newEmail, conn);
  }
}

/** Self-service verified email change request (requires SMTP + password/MFA step-up). */
export async function requestOwnEmailChange(
  userId: number,
  input: { newEmail: string; currentPassword: string; mfaCode?: string },
  expectedTokenVersion: number,
  meta: RequestMeta,
): Promise<{ message: string }> {
  if (!isEmailPasswordRecoveryEnabled()) {
    throw new AppError(
      503,
      'EMAIL_CHANGE_REQUIRES_ADMINISTRATOR',
      'Email changes require administrator assistance while email delivery is disabled. Contact a system administrator.',
    );
  }
  const prepared = await withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    if (user.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (input.newEmail === user.email) {
      throw AppError.unprocessable('Please correct the highlighted fields.', [
        { field: 'newEmail', message: 'Enter a different email address.' },
      ]);
    }
    const owner = await findUserByEmail(input.newEmail, conn);
    if (owner && owner.id !== user.id) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
        { field: 'newEmail', message: 'This email is already registered.' },
      ]);
    }
    await verifySensitiveStepUp(user, input.currentPassword, input.mfaCode, conn);

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + env.emailChangeTtlMinutes * 60 * 1000);
    await createEmailChangeToken(
      {
        userId: user.id,
        newEmail: input.newEmail,
        tokenHash: hashOpaqueValue(rawToken),
        expiresAt,
        requestedIp: meta.ipAddress ?? null,
      },
      conn,
    );
    await audit(
      {
        userId: user.id,
        action: 'profile.email_change_requested',
        resourceType: 'user',
        resourceId: user.id,
        description: `Email change verification requested to ${input.newEmail}`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
    await cleanupExpiredEmailChangeTokens(conn);
    return { rawToken, fullName: user.fullName, newEmail: input.newEmail };
  });

  const confirmUrl = `${env.appUrl}/confirm-email-change#token=${encodeURIComponent(prepared.rawToken)}`;
  try {
    await sendEmailChangeVerificationEmail(prepared.newEmail, prepared.fullName, confirmUrl, env.emailChangeTtlMinutes);
  } catch {
    await invalidateEmailChangeTokensForUser(userId);
    throw new AppError(
      503,
      'EMAIL_CHANGE_DELIVERY_FAILED',
      'The verification email could not be delivered right now. No email change was made; please try again later.',
    );
  }
  return {
    message: `A verification link was sent to ${prepared.newEmail}. Your current email remains active until you confirm it.`,
  };
}

/** Complete an email change from possession of the single-use emailed token. */
export async function confirmEmailChange(rawToken: string, meta: RequestMeta = {}): Promise<{ email: string; message: string }> {
  const tokenHash = hashOpaqueValue(rawToken);
  const result = await withTransaction(async (conn) => {
    const record = await findEmailChangeTokenForUpdate(tokenHash, conn);
    if (!record || record.usedAt || isExpiredMysqlDate(record.expiresAt)) {
      throw AppError.badRequest(INVALID_EMAIL_TOKEN_MESSAGE, 'INVALID_EMAIL_CHANGE_TOKEN');
    }
    const user = await findUserByIdForUpdate(record.userId, conn);
    if (!user || user.status !== 'active') {
      throw AppError.badRequest(INVALID_EMAIL_TOKEN_MESSAGE, 'INVALID_EMAIL_CHANGE_TOKEN');
    }
    const newEmail = record.newEmail.trim().toLowerCase();
    if (newEmail === user.email) {
      throw AppError.badRequest(INVALID_EMAIL_TOKEN_MESSAGE, 'INVALID_EMAIL_CHANGE_TOKEN');
    }
    const owner = await findUserByEmail(newEmail, conn);
    if (owner && owner.id !== user.id) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE');
    }
    const consumed = await consumeEmailChangeToken(record.id, conn);
    if (!consumed) {
      throw AppError.badRequest(INVALID_EMAIL_TOKEN_MESSAGE, 'INVALID_EMAIL_CHANGE_TOKEN');
    }
    await applyEmailChange(conn, user, newEmail);
    await incrementTokenVersion(user.id, conn);
    await invalidatePasswordResetTokensForUser(user.id, conn);
    await invalidateEmailChangeTokensForUser(user.id, conn);
    await invalidateUserChallenges(user.id, conn);
    await audit(
      {
        userId: user.id,
        action: 'profile.email_changed',
        resourceType: 'user',
        resourceId: user.id,
        description: `Email address confirmed and changed from ${user.email} to ${newEmail}; all earlier sessions were revoked`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
    return { oldEmail: user.email, fullName: user.fullName, email: newEmail };
  });

  if (isEmailPasswordRecoveryEnabled()) {
    trackBackgroundDelivery(
      sendEmailChangedNotification(result.oldEmail, result.fullName, result.email).catch(() => undefined),
    );
  }
  return { email: result.email, message: 'Email address confirmed. Please sign in again with your new email address.' };
}

/**
 * Administrator-assisted email change, permitted only when SMTP is not
 * configured (otherwise ownership of the new address must be verified).
 */
export async function adminChangeUserEmail(
  targetId: number,
  input: { newEmail: string; currentPassword: string; mfaCode?: string },
  actor: AdminActorContext,
): Promise<ReturnType<typeof toPublicUser>> {
  if (isEmailPasswordRecoveryEnabled()) {
    throw AppError.conflict(
      'Email delivery is enabled. The account holder must verify the new address from Profile settings.',
      'EMAIL_CHANGE_VERIFICATION_REQUIRED',
    );
  }
  return withTransaction(async (conn) => {
    const admin = await findUserByIdForUpdate(actor.userId, conn);
    if (!admin || admin.status !== 'active' || admin.role !== 'admin') {
      throw AppError.forbidden('Administrator authorization is required.', 'INSUFFICIENT_ROLE');
    }
    if (admin.tokenVersion !== actor.tokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    await verifySensitiveStepUp(admin, input.currentPassword, input.mfaCode, conn, 'INVALID_ADMIN_PASSWORD');

    const target = await findUserByIdForUpdate(targetId, conn);
    if (!target) throw AppError.notFound('User');
    if (target.status === 'rejected') {
      throw AppError.conflict('Rejected accounts cannot receive an email address change.', 'USER_NOT_ACTIVE');
    }
    if (input.newEmail === target.email) {
      throw AppError.unprocessable('Please correct the highlighted fields.', [
        { field: 'newEmail', message: 'Enter a different email address.' },
      ]);
    }
    const owner = await findUserByEmail(input.newEmail, conn);
    if (owner && owner.id !== target.id) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
        { field: 'newEmail', message: 'This email is already registered.' },
      ]);
    }
    await applyEmailChange(conn, target, input.newEmail);
    await incrementTokenVersion(target.id, conn);
    await invalidatePasswordResetTokensForUser(target.id, conn);
    await invalidateEmailChangeTokensForUser(target.id, conn);
    await invalidateUserChallenges(target.id, conn);
    await audit(
      {
        userId: actor.userId,
        action: 'user.email_changed_by_admin',
        resourceType: 'user',
        resourceId: target.id,
        description: `Administrator changed email for ${target.fullName} from ${target.email} to ${input.newEmail}; all target sessions were revoked`,
        ipAddress: actor.ipAddress ?? null,
      },
      conn,
    );
    const updated = await findUserByIdForUpdate(target.id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}
