import QRCode from 'qrcode';
import { DbConnection, withTransaction } from '../config/db';
import { isMfaRequiredForRole } from '../config/env';
import {
  findUserByIdForUpdate,
  toPublicUser,
  activateUserMfa,
  claimMfaTimeStep,
  clearUserMfa,
  incrementTokenVersion,
  touchLastLogin,
  updateUserMfaPendingSecret,
  UserRow,
} from '../repositories/userRepository';
import {
  consumeAuthChallenge,
  incrementChallengeAttempts,
  invalidateChallenge,
  invalidateUserChallenges,
} from '../repositories/authChallengeRepository';
import {
  consumeRecoveryCode,
  deleteRecoveryCodes,
  replaceRecoveryCodes,
} from '../repositories/mfaRecoveryRepository';
import { AppError } from '../utils/AppError';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  recoveryCodeHash,
} from '../utils/crypto';
import { createTotpSecret, buildTotpUri, verifyTotpCode } from '../utils/totp';
import { verifyPassword } from '../utils/password';
import { audit } from './auditService';
import { buildSession, currentSecurityContext, type AuthSession } from './sessionService';
import type { RestrictedAuthContext } from '../types/express';

interface RequestMeta {
  ipAddress?: string | null;
}

export interface MfaSetupPayload {
  manualKey: string;
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

const MFA_PENDING_TTL_MS = 10 * 60 * 1000;
const MFA_MAX_CHALLENGE_ATTEMPTS = 5;

function parseMysqlDate(value: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value.replace(' ', 'T'));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function lastStepFor(user: UserRow): number | null {
  return user.mfaLastUsedStep === null || user.mfaLastUsedStep === undefined ? null : Number(user.mfaLastUsedStep);
}

/**
 * Verify a step-up TOTP code against the active secret and atomically claim
 * its time step to prevent replay. Used by sensitive operations that require
 * fresh MFA verification even inside an already-authenticated session.
 */
export async function verifyMfaStepUpCode(user: UserRow, code: string | undefined, db: DbConnection): Promise<void> {
  if (!Boolean(user.mfaEnabled) || !user.mfaSecretEncrypted) {
    if (!code) return;
    throw AppError.badRequest('MFA is not enabled for this account.', 'MFA_NOT_ENABLED');
  }
  if (!code || !/^\d{6}$/.test(code.trim())) {
    throw AppError.unprocessable('Enter the current 6-digit authenticator code to confirm this action.', [
      { field: 'mfaCode', message: 'Enter the current 6-digit authenticator code.' },
    ], 'MFA_CODE_REQUIRED');
  }
  const secret = decryptSecret(user.mfaSecretEncrypted);
  const verification = verifyTotpCode(secret, code.trim(), lastStepFor(user));
  if (!verification.valid || verification.timeStep === undefined) {
    throw new AppError(400, 'INVALID_MFA_CODE', 'The verification code is invalid. Check your authenticator app and try again.');
  }
  const claimed = await claimMfaTimeStep(user.id, verification.timeStep, db);
  if (!claimed) {
    throw new AppError(400, 'INVALID_MFA_CODE', 'The verification code has already been used. Wait for a new code and try again.');
  }
}

async function createSetupPayload(user: UserRow, db: DbConnection): Promise<MfaSetupPayload> {
  const secret = createTotpSecret();
  const encrypted = encryptSecret(secret);
  await updateUserMfaPendingSecret(user.id, encrypted, db);
  const otpauthUrl = buildTotpUri(user.email, secret);
  const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 232,
    color: { dark: '#10263C', light: '#FFFFFF' },
  });
  return { manualKey: secret, otpauthUrl, qrCodeDataUrl };
}

/** Start optional MFA enrollment from Profile after re-verifying the current password. */
export async function startMfaSetupForAuthenticatedUser(
  userId: number,
  currentPassword: string,
  expectedTokenVersion: number,
  meta: RequestMeta,
): Promise<MfaSetupPayload> {
  const user = await withTransaction(async (conn) => {
    const locked = await findUserByIdForUpdate(userId, conn);
    if (!locked) throw AppError.notFound('User');
    if (locked.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (Boolean(locked.mfaEnabled)) {
      throw AppError.conflict('Multi-factor authentication is already enabled on this account.', 'MFA_ALREADY_ENABLED');
    }
    const ok = await verifyPassword(currentPassword, locked.passwordHash);
    if (!ok) throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    const payload = await createSetupPayload(locked, conn);
    await audit(
      {
        userId,
        action: 'auth.mfa_setup_started',
        resourceType: 'user',
        resourceId: userId,
        description: `${locked.fullName} started MFA enrollment after password confirmation`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
    return payload;
  });
  return user;
}

/** Start mandatory enrollment from the restricted login challenge (password was just verified). */
export async function startMfaSetupForLoginChallenge(restricted: RestrictedAuthContext): Promise<MfaSetupPayload> {
  return withTransaction(async (conn) => {
    const locked = await findUserByIdForUpdate(restricted.userId, conn);
    if (!locked) throw AppError.notFound('User');
    if (locked.tokenVersion !== restricted.tokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (Boolean(locked.mfaEnabled)) {
      throw AppError.conflict('Multi-factor authentication is already enabled on this account.', 'MFA_ALREADY_ENABLED');
    }
    return createSetupPayload(locked, conn);
  });
}

async function enableMfaInTransaction(
  conn: DbConnection,
  user: UserRow,
  code: string,
  meta: RequestMeta & { actorUserId: number },
  auditAction: string,
  auditDescription: string,
): Promise<{ recoveryCodes: string[] }> {
  if (Boolean(user.mfaEnabled)) {
    throw AppError.conflict('Multi-factor authentication is already enabled on this account.', 'MFA_ALREADY_ENABLED');
  }
  if (!user.mfaPendingSecretEncrypted) {
    throw AppError.conflict('Start multi-factor authentication setup before verifying a code.', 'MFA_SETUP_NOT_STARTED');
  }
  const createdAt = parseMysqlDate(user.mfaPendingCreatedAt);
  if (!createdAt || Date.now() - createdAt.getTime() > MFA_PENDING_TTL_MS) {
    throw AppError.badRequest('This MFA setup has expired. Start again to receive a new QR code.', 'MFA_SETUP_EXPIRED');
  }
  const secret = decryptSecret(user.mfaPendingSecretEncrypted);
  const verification = verifyTotpCode(secret, code);
  if (!verification.valid || verification.timeStep === undefined) {
    throw new AppError(400, 'INVALID_MFA_CODE', 'The verification code is invalid. Check your authenticator app and try again.');
  }
  const recoveryCodes = generateRecoveryCodes(10);
  await activateUserMfa(user.id, encryptSecret(secret), verification.timeStep, conn);
  await replaceRecoveryCodes(user.id, recoveryCodes.map(recoveryCodeHash), conn);
  // MFA activation is a security boundary: atomically invalidate every session
  // and challenge issued before the factor became active.
  await incrementTokenVersion(user.id, conn);
  await audit(
    {
      userId: meta.actorUserId,
      action: auditAction,
      resourceType: 'user',
      resourceId: user.id,
      description: auditDescription,
      ipAddress: meta.ipAddress ?? null,
    },
    conn,
  );
  return { recoveryCodes };
}

/**
 * Enable optional MFA from Profile: requires the current password and a valid
 * new authenticator code, increments token_version in the same transaction and
 * returns a fresh password+MFA session built from the transaction snapshot.
 */
export async function enableMfaForAuthenticatedUser(
  userId: number,
  input: { currentPassword: string; code: string },
  expectedTokenVersion: number,
  meta: RequestMeta,
): Promise<{ user: ReturnType<typeof toPublicUser>; recoveryCodes: string[]; session: AuthSession }> {
  const result = await withTransaction(async (conn) => {
    const locked = await findUserByIdForUpdate(userId, conn);
    if (!locked) throw AppError.notFound('User');
    if (locked.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    const passwordOk = await verifyPassword(input.currentPassword, locked.passwordHash);
    if (!passwordOk) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    }
    const { recoveryCodes } = await enableMfaInTransaction(
      conn,
      locked,
      input.code,
      { ...meta, actorUserId: userId },
      'auth.mfa_enabled',
      `${locked.fullName} enabled multi-factor authentication; all earlier sessions were invalidated`,
    );
    const updated = await findUserByIdForUpdate(userId, conn);
    if (!updated) throw AppError.notFound('User');
    return { updated, recoveryCodes };
  });
  const verifiedAt = Math.floor(Date.now() / 1000);
  const session = buildSession(result.updated, currentSecurityContext({
    authTime: verifiedAt,
    amr: ['password', 'mfa'],
    mfaAt: verifiedAt,
  }));
  return { user: toPublicUser(result.updated), recoveryCodes: result.recoveryCodes, session };
}

/** Disable MFA only after password + valid TOTP; revokes sessions/challenges atomically. */
export async function disableMfa(
  userId: number,
  input: { currentPassword: string; code: string },
  expectedTokenVersion: number,
  meta: RequestMeta,
): Promise<void> {
  await withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    if (user.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (!Boolean(user.mfaEnabled)) {
      throw AppError.conflict('Multi-factor authentication is not enabled on this account.', 'MFA_NOT_ENABLED');
    }
    if (isMfaRequiredForRole(user.role)) {
      throw AppError.conflict(
        'Multi-factor authentication is required for your role and cannot be disabled.',
        'MFA_REQUIRED_BY_POLICY',
      );
    }
    const passwordOk = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!passwordOk) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    }
    await verifyMfaStepUpCode(user, input.code, conn);
    await clearUserMfa(user.id, conn);
    await deleteRecoveryCodes(user.id, conn);
    await invalidateUserChallenges(user.id, conn);
    await incrementTokenVersion(user.id, conn);
    await audit(
      {
        userId,
        action: 'auth.mfa_disabled',
        resourceType: 'user',
        resourceId: userId,
        description: `${user.fullName} disabled multi-factor authentication; all sessions were invalidated`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
}

/** Generate replacement recovery codes (requires password + valid TOTP; shown once). */
export async function regenerateRecoveryCodes(
  userId: number,
  input: { currentPassword: string; code: string },
  expectedTokenVersion: number,
  meta: RequestMeta,
): Promise<string[]> {
  return withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    if (user.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (!Boolean(user.mfaEnabled)) {
      throw AppError.conflict('Enable multi-factor authentication before generating recovery codes.', 'MFA_NOT_ENABLED');
    }
    const passwordOk = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!passwordOk) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    }
    await verifyMfaStepUpCode(user, input.code, conn);
    const codes = generateRecoveryCodes(10);
    await replaceRecoveryCodes(user.id, codes.map(recoveryCodeHash), conn);
    await audit(
      {
        userId,
        action: 'auth.mfa_recovery_codes_regenerated',
        resourceType: 'user',
        resourceId: userId,
        description: `${user.fullName} regenerated MFA recovery codes`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
    return codes;
  });
}

async function recordFailedChallengeAttempt(jti: string, userId: number, meta: RequestMeta): Promise<number> {
  const attempts = await incrementChallengeAttempts(jti);
  if (attempts >= MFA_MAX_CHALLENGE_ATTEMPTS) await invalidateChallenge(jti);
  await audit({
    userId,
    action: 'auth.mfa_failed',
    resourceType: 'auth',
    resourceId: userId,
    description: `Failed MFA verification attempt (${attempts}/${MFA_MAX_CHALLENGE_ATTEMPTS})`,
    ipAddress: meta.ipAddress ?? null,
  });
  return attempts;
}

/**
 * Complete mandatory MFA enrollment during login. Activates MFA, increments
 * token version, consumes the single-use challenge and returns a fresh
 * password+MFA session built from the verified transactional row snapshot.
 */
export async function completeLoginMfaEnrollment(
  restricted: RestrictedAuthContext,
  code: string,
  meta: RequestMeta,
): Promise<AuthSession & { recoveryCodes: string[] }> {
  try {
    const result = await withTransaction(async (conn) => {
      const locked = await findUserByIdForUpdate(restricted.userId, conn);
      if (!locked) throw AppError.notFound('User');
      if (locked.tokenVersion !== restricted.tokenVersion) {
        throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
      }
      const enabled = await enableMfaInTransaction(
        conn,
        locked,
        code,
        { ...meta, actorUserId: locked.id },
        'auth.mfa_enrolled',
        `${locked.fullName} enrolled in multi-factor authentication`,
      );
      const consumed = await consumeAuthChallenge(restricted.jti, locked.id, 'mfa_enrollment', conn);
      if (!consumed) {
        throw AppError.unauthorized('This security verification has expired or was already used. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      await touchLastLogin(locked.id, conn);
      await audit(
        {
          userId: locked.id,
          action: 'auth.login',
          resourceType: 'auth',
          resourceId: locked.id,
          description: `${locked.doctorId && locked.doctorName ? locked.doctorName : locked.fullName} signed in successfully after MFA enrollment`,
          ipAddress: meta.ipAddress ?? null,
        },
        conn,
      );
      const updated = await findUserByIdForUpdate(locked.id, conn);
      if (!updated) throw AppError.notFound('User');
      return { updated, recoveryCodes: enabled.recoveryCodes };
    });
    const verifiedAt = Math.floor(Date.now() / 1000);
    const session = buildSession(result.updated, currentSecurityContext({
      authTime: restricted.authTime,
      amr: ['password', 'mfa'],
      mfaAt: verifiedAt,
    }));
    return { ...session, recoveryCodes: result.recoveryCodes };
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVALID_MFA_CODE') {
      await recordFailedChallengeAttempt(restricted.jti, restricted.userId, meta);
    }
    throw error;
  }
}

/**
 * Verify a TOTP or recovery code for an MFA login challenge and issue a full
 * password+MFA session using the locked transactional snapshot. Recovery-code
 * use also increments token_version (emergency recovery revokes older sessions).
 */
export async function verifyMfaLoginChallenge(
  restricted: RestrictedAuthContext,
  input: { code?: string; recoveryCode?: string },
  meta: RequestMeta,
): Promise<AuthSession> {
  const verifiedAt = Math.floor(Date.now() / 1000);
  try {
    const result = await withTransaction(async (conn) => {
      const locked = await findUserByIdForUpdate(restricted.userId, conn);
      if (!locked) throw AppError.notFound('User');
      if (locked.tokenVersion !== restricted.tokenVersion) {
        throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
      }
      if (!Boolean(locked.mfaEnabled) || !locked.mfaSecretEncrypted) {
        throw AppError.unauthorized('MFA is not active for this account. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }

      let verified = false;
      let usedRecovery = false;
      if (input.code) {
        const secret = decryptSecret(locked.mfaSecretEncrypted);
        const verification = verifyTotpCode(secret, input.code, lastStepFor(locked));
        if (verification.valid && verification.timeStep !== undefined) {
          verified = await claimMfaTimeStep(locked.id, verification.timeStep, conn);
        }
      } else if (input.recoveryCode) {
        const hash = recoveryCodeHash(input.recoveryCode);
        verified = await consumeRecoveryCode(locked.id, hash, conn);
        usedRecovery = verified;
      }
      if (!verified) {
        throw new AppError(401, 'INVALID_MFA_CODE', 'The verification code is invalid or has already been used.');
      }
      const consumed = await consumeAuthChallenge(restricted.jti, locked.id, 'mfa_login', conn);
      if (!consumed) {
        throw AppError.unauthorized('This security verification has expired or was already used. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
      }
      if (usedRecovery) {
        // Emergency security recovery revokes every previously issued session.
        await incrementTokenVersion(locked.id, conn);
      }
      await touchLastLogin(locked.id, conn);
      await audit(
        {
          userId: locked.id,
          action: usedRecovery ? 'auth.mfa_recovery_used' : 'auth.mfa_verified',
          resourceType: 'auth',
          resourceId: locked.id,
          description: usedRecovery
            ? `${locked.fullName} signed in using a single-use MFA recovery code; all earlier sessions were revoked`
            : `${locked.fullName} passed multi-factor authentication`,
          ipAddress: meta.ipAddress ?? null,
        },
        conn,
      );
      const updated = await findUserByIdForUpdate(locked.id, conn);
      if (!updated) throw AppError.notFound('User');
      return { updated, usedRecovery };
    });
    const session = buildSession(result.updated, currentSecurityContext({
      authTime: restricted.authTime,
      amr: result.usedRecovery ? ['password', 'recovery_code'] : ['password', 'mfa'],
      mfaAt: verifiedAt,
    }));
    return session;
  } catch (error) {
    if (error instanceof AppError && error.code === 'INVALID_MFA_CODE') {
      await recordFailedChallengeAttempt(restricted.jti, restricted.userId, meta);
    }
    throw error;
  }
}
