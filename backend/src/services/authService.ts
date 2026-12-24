import { withTransaction } from '../config/db';
import { isMfaRequiredForRole, isRegistrationEnabled } from '../config/env';
import {
  findUserByEmail,
  findUserById,
  findUserByIdForUpdate,
  incrementTokenVersion,
  insertUser,
  toPublicUser,
  touchLastLogin,
  updateLinkedDoctorIdentity,
  updateUserPasswordState,
  updateUserProfileRow,
  UserRow,
} from '../repositories/userRepository';
import { claimTokenRevocation, isTokenRevoked, removeExpiredTokens, revokeToken } from '../repositories/tokenRepository';
import { createAuthChallenge, invalidateUserChallenges } from '../repositories/authChallengeRepository';
import { invalidatePasswordResetTokensForUser } from '../repositories/passwordResetRepository';
import { invalidateEmailChangeTokensForUser } from '../repositories/emailChangeRepository';
import { AppError } from '../utils/AppError';
import { generateTokenId } from '../utils/codes';
import { hashPassword, verifyPassword } from '../utils/password';
import {
  claimsToExpiryDate,
  hasMfaAssurance,
  signRestrictedToken,
  TokenClaims,
  verifyAccessToken,
  verifyRefreshToken,
  type AuthMethod,
  type SessionSecurityContext,
} from '../utils/jwt';
import { audit } from './auditService';
import { notifyOthers, notifyUser } from './notificationService';
import {
  buildPasswordChangeAccessToken,
  buildPasswordChangeRefreshToken,
  buildSession,
  type AuthSession,
} from './sessionService';
import { verifyMfaStepUpCode } from './mfaService';
import {
  ChangePasswordInput,
  ChangeRequiredPasswordInput,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
} from '../validators/authValidators';
import type { DbConnection } from '../config/db';

export type { AuthSession };

interface RequestMeta {
  ipAddress?: string | null;
}

export type LoginResult =
  | AuthSession
  | (AuthSession & { passwordChangeRequired: true })
  | { mfaRequired: true; challengeToken: string; expiresAt: string }
  | { mfaEnrollmentRequired: true; enrollmentToken: string; expiresAt: string };

function epochSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

function accountDisplayName(user: UserRow): string {
  return user.doctorId && user.doctorName ? user.doctorName : user.fullName;
}

function assertActiveAccount(user: UserRow): void {
  if (user.role === 'doctor' && (!user.doctorId || !user.doctorName || Number(user.doctorArchived) === 1)) {
    throw new AppError(403, 'DOCTOR_PROFILE_UNAVAILABLE', 'Your linked clinical doctor record is archived or unavailable. Contact a system administrator.');
  }
  if (user.status === 'pending') {
    throw new AppError(403, 'ACCOUNT_PENDING', 'Your account is awaiting administrator approval.');
  }
  if (user.status === 'rejected') {
    throw new AppError(403, 'ACCOUNT_REJECTED', 'Your registration was not approved. Contact a system administrator.');
  }
  if (user.status === 'blocked') {
    throw new AppError(403, 'ACCOUNT_BLOCKED', 'Your account has been blocked. Contact a system administrator.');
  }
}

async function auditFailedLogin(user: UserRow | null, email: string, reason: string, meta: RequestMeta): Promise<void> {
  await audit({
    userId: user?.id ?? null,
    action: 'auth.login_failed',
    resourceType: 'auth',
    resourceId: user?.id ?? null,
    description: `Failed sign-in attempt for ${email} (${reason})`,
    ipAddress: meta.ipAddress ?? null,
  });
}

async function issueChallenge(
  conn: DbConnection,
  user: UserRow,
  type: 'mfa_login' | 'mfa_enrollment',
  expiresInSeconds: number,
  security: SessionSecurityContext,
): Promise<{ token: string; expiresAt: Date }> {
  const jti = generateTokenId();
  const signed = signRestrictedToken(
    type,
    { id: user.id, role: user.role, tokenVersion: user.tokenVersion },
    jti,
    expiresInSeconds,
    security,
  );
  await createAuthChallenge({ jti, userId: user.id, purpose: type, expiresAt: signed.expiresAt }, conn);
  return { token: signed.token, expiresAt: signed.expiresAt };
}

export async function register(input: RegisterInput, meta: RequestMeta = {}): Promise<{ id: number; fullName: string; email: string; status: string }> {
  if (!isRegistrationEnabled()) {
    throw AppError.forbidden(
      'Public staff registration is disabled. Contact a system administrator to have an account created.',
      'REGISTRATION_DISABLED',
    );
  }
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE');
  }
  const passwordHash = await hashPassword(input.password);

  return withTransaction(async (conn) => {
    // New public registrations always start as pending staff accounts.
    const userId = await insertUser(
      { fullName: input.fullName, email: input.email, passwordHash, role: 'staff', status: 'pending' },
      conn,
    );
    await audit(
      {
        userId,
        action: 'user.registered',
        resourceType: 'user',
        resourceId: userId,
        description: `New staff account requested by ${input.fullName} (${input.email})`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'account_request',
        title: 'New account approval request',
        message: `${input.fullName} (${input.email}) has requested staff access and is awaiting review.`,
        link: '/admin/users',
        roles: ['admin'],
        resourceType: 'user',
        resourceId: userId,
      },
      conn,
    );
    return { id: userId, fullName: input.fullName, email: input.email, status: 'pending' };
  });
}

export async function login(input: LoginInput, meta: RequestMeta = {}): Promise<LoginResult> {
  const user = await findUserByEmail(input.email);
  // Perform a bcrypt comparison even for unknown emails to keep timing uniform.
  const passwordOk = user
    ? await verifyPassword(input.password, user.passwordHash)
    : await verifyPassword(input.password, '$2a$12$C6UzMDM.H6dfI/f/IKcEe.9xC5FqX1fJ5a5q5xh5r5r5r5r5r5r5r5r');
  if (!user || !passwordOk) {
    await auditFailedLogin(user, input.email, 'invalid credentials', meta);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
  }

  let failureReason = 'account not active';
  try {
    return await withTransaction(async (conn) => {
      const locked = await findUserByIdForUpdate(user.id, conn);
      if (!locked || locked.passwordHash !== user.passwordHash) {
        failureReason = 'invalid credentials';
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
      }
      assertActiveAccount(locked);
      const now = epochSeconds();
      const passwordSecurity: SessionSecurityContext = { authTime: now, amr: ['password'], mfaAt: null };

      // Temporary passwords get only the narrowly scoped password-change token.
      if (Boolean(locked.mustChangePassword)) {
        const accessToken = buildPasswordChangeAccessToken(locked, passwordSecurity);
        const refresh = buildPasswordChangeRefreshToken(locked, passwordSecurity);
        await audit(
          {
            userId: locked.id,
            action: 'auth.password_change_required',
            resourceType: 'auth',
            resourceId: locked.id,
            description: `${accountDisplayName(locked)} must change their temporary password before signing in`,
            ipAddress: meta.ipAddress ?? null,
          },
          conn,
        );
        return {
          user: toPublicUser(locked),
          accessToken,
          refreshToken: refresh.token,
          refreshExpiresAt: refresh.expiresAt,
          passwordChangeRequired: true as const,
        };
      }

      if (Boolean(locked.mfaEnabled)) {
        const challenge = await issueChallenge(conn, locked, 'mfa_login', 5 * 60, passwordSecurity);
        await audit(
          {
            userId: locked.id,
            action: 'auth.mfa_challenge_issued',
            resourceType: 'auth',
            resourceId: locked.id,
            description: `MFA verification required for ${accountDisplayName(locked)}`,
            ipAddress: meta.ipAddress ?? null,
          },
          conn,
        );
        return { mfaRequired: true as const, challengeToken: challenge.token, expiresAt: challenge.expiresAt.toISOString() };
      }

      if (isMfaRequiredForRole(locked.role)) {
        const challenge = await issueChallenge(conn, locked, 'mfa_enrollment', 10 * 60, passwordSecurity);
        await audit(
          {
            userId: locked.id,
            action: 'auth.mfa_enrollment_required',
            resourceType: 'auth',
            resourceId: locked.id,
            description: `MFA enrollment required for ${accountDisplayName(locked)}`,
            ipAddress: meta.ipAddress ?? null,
          },
          conn,
        );
        return { mfaEnrollmentRequired: true as const, enrollmentToken: challenge.token, expiresAt: challenge.expiresAt.toISOString() };
      }

      const session = buildSession(locked, passwordSecurity);
      await touchLastLogin(locked.id, conn);
      await removeExpiredTokens(conn);
      await audit(
        {
          userId: locked.id,
          action: 'auth.login',
          resourceType: 'auth',
          resourceId: locked.id,
          description: `${accountDisplayName(locked)} signed in successfully`,
          ipAddress: meta.ipAddress ?? null,
        },
        conn,
      );
      return session;
    });
  } catch (error) {
    if (
      error instanceof AppError &&
      ['INVALID_CREDENTIALS', 'ACCOUNT_PENDING', 'ACCOUNT_REJECTED', 'ACCOUNT_BLOCKED', 'DOCTOR_PROFILE_UNAVAILABLE'].includes(error.code)
    ) {
      await auditFailedLogin(user, input.email, failureReason, meta);
    }
    throw error;
  }
}

export async function refreshSession(rawRefreshToken: string | undefined): Promise<AuthSession> {
  if (!rawRefreshToken) {
    throw AppError.unauthorized('No active session. Please sign in again.', 'REFRESH_TOKEN_MISSING');
  }
  const claims = verifyRefreshToken(rawRefreshToken);
  if (await isTokenRevoked(claims.jti)) {
    throw AppError.unauthorized('Your session has ended. Please sign in again.', 'REFRESH_TOKEN_REVOKED');
  }

  // Rotate atomically and verify state/assurance inside the same transaction so
  // concurrent security changes cannot produce a session from stale state.
  return withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(Number(claims.sub), conn);
    if (!user) throw AppError.unauthorized('This account no longer exists.', 'ACCOUNT_NOT_FOUND');
    assertActiveAccount(user);
    if (user.tokenVersion !== claims.tv) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    if (Boolean(user.mustChangePassword)) {
      throw AppError.forbidden('You must change your temporary password before continuing.', 'PASSWORD_CHANGE_REQUIRED');
    }
    const mfaAssurance = hasMfaAssurance(claims.amr);
    if (Boolean(user.mfaEnabled) && !mfaAssurance) {
      throw AppError.forbidden('Multi-factor authentication verification is required for this session.', 'MFA_REQUIRED');
    }
    if (isMfaRequiredForRole(user.role)) {
      if (!Boolean(user.mfaEnabled)) {
        throw AppError.forbidden('Multi-factor authentication enrollment is required for your account.', 'MFA_ENROLLMENT_REQUIRED');
      }
      if (!mfaAssurance) {
        throw AppError.forbidden('Multi-factor authentication verification is required for this session.', 'MFA_REQUIRED');
      }
    }
    const claimed = await claimTokenRevocation(
      { jti: claims.jti, userId: user.id, tokenType: 'refresh', expiresAt: claimsToExpiryDate(claims) },
      conn,
    );
    if (!claimed) {
      throw AppError.unauthorized('Your session has ended. Please sign in again.', 'REFRESH_TOKEN_REVOKED');
    }
    // Preserve real authentication/MFA times; refresh is never fresh authentication.
    const session = buildSession(user, {
      authTime: claims.authTime,
      amr: claims.amr as AuthMethod[],
      mfaAt: claims.mfaAt ?? null,
    });
    await removeExpiredTokens(conn);
    return session;
  });
}

/**
 * Logout is idempotent. It revokes the presented access token and refresh
 * cookie (when valid) and writes an audit entry for the account.
 */
export async function logout(accessToken: string | undefined, refreshToken: string | undefined, meta: RequestMeta = {}): Promise<void> {
  let accessClaims: TokenClaims | null = null;
  let refreshClaims: TokenClaims | null = null;
  try {
    if (accessToken) accessClaims = verifyAccessToken(accessToken);
  } catch {
    accessClaims = null;
  }
  try {
    if (refreshToken) refreshClaims = verifyRefreshToken(refreshToken);
  } catch {
    refreshClaims = null;
  }

  const tokens: { jti: string; userId: number; tokenType: 'access' | 'refresh'; expiresAt: Date }[] = [];
  if (accessClaims?.jti) {
    tokens.push({ jti: accessClaims.jti, userId: Number(accessClaims.sub), tokenType: 'access', expiresAt: claimsToExpiryDate(accessClaims) });
  }
  if (refreshClaims?.jti) {
    tokens.push({ jti: refreshClaims.jti, userId: Number(refreshClaims.sub), tokenType: 'refresh', expiresAt: claimsToExpiryDate(refreshClaims) });
  }
  if (tokens.length === 0) return;

  const userId = Number((accessClaims ?? refreshClaims)!.sub);
  const user = await findUserById(userId);
  if (!user) return;

  await withTransaction(async (conn) => {
    for (const token of tokens) await revokeToken(token, conn);
    await audit(
      {
        userId: user.id,
        action: 'auth.logout',
        resourceType: 'auth',
        resourceId: user.id,
        description: `${accountDisplayName(user)} signed out`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
}

export async function getCurrentUser(userId: number): Promise<ReturnType<typeof toPublicUser>> {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user);
}

/**
 * Update ordinary non-security profile fields only. Email changes are a
 * separate step-up/verification workflow (requestOwnEmailChange / admin path).
 */
export async function updateOwnProfile(userId: number, input: UpdateProfileInput, meta: RequestMeta = {}): Promise<ReturnType<typeof toPublicUser>> {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  if (input.email !== user.email) {
    throw AppError.conflict(
      'Email address changes require password and MFA verification through the dedicated email-change workflow.',
      'EMAIL_CHANGE_REQUIRES_SEPARATE_FLOW',
    );
  }
  await withTransaction(async (conn) => {
    await updateUserProfileRow(userId, { fullName: input.fullName, email: user.email }, conn);
    if (user.doctorId) {
      await updateLinkedDoctorIdentity(user.doctorId, { fullName: input.fullName, email: user.email }, conn);
    }
    await audit(
      {
        userId,
        action: 'profile.updated',
        resourceType: 'user',
        resourceId: userId,
        description: `${accountDisplayName(user)} updated their profile details`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
  return getCurrentUser(userId);
}

export async function changeOwnPassword(
  userId: number,
  input: ChangePasswordInput,
  meta: RequestMeta = {},
  expectedTokenVersion?: number,
): Promise<void> {
  await withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    if (expectedTokenVersion !== undefined && user.tokenVersion !== expectedTokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
    }
    const matches = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
    }
    if (Boolean(user.mfaEnabled)) {
      await verifyMfaStepUpCode(user, input.mfaCode, conn);
    } else if (input.mfaCode) {
      throw AppError.badRequest('MFA is not enabled for this account.', 'MFA_NOT_ENABLED');
    }
    const newHash = await hashPassword(input.newPassword);
    await updateUserPasswordState(userId, newHash, false, conn);
    await incrementTokenVersion(userId, conn);
    await invalidatePasswordResetTokensForUser(userId, conn);
    await invalidateEmailChangeTokensForUser(userId, conn);
    await invalidateUserChallenges(userId, conn);
    await audit(
      {
        userId,
        action: 'profile.password_changed',
        resourceType: 'user',
        resourceId: userId,
        description: `${accountDisplayName(user)} changed their password; all sessions were invalidated`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
}

/** Complete the mandatory first-login password change using a scoped access token. */
export async function changeRequiredPassword(
  userId: number,
  input: ChangeRequiredPasswordInput,
  meta: RequestMeta = {},
): Promise<void> {
  await withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    if (!Boolean(user.mustChangePassword)) {
      throw AppError.unauthorized('This password-change session is no longer valid. Please sign in again.', 'AUTH_CHALLENGE_INVALID');
    }
    const matches = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!matches) {
      throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your temporary password is incorrect.');
    }
    if (input.currentPassword === input.newPassword) {
      throw AppError.unprocessable('Please correct the highlighted fields.', [
        { field: 'newPassword', message: 'New password must differ from the temporary password.' },
      ]);
    }
    const newHash = await hashPassword(input.newPassword);
    await updateUserPasswordState(user.id, newHash, false, conn);
    await incrementTokenVersion(user.id, conn);
    await invalidatePasswordResetTokensForUser(user.id, conn);
    await invalidateEmailChangeTokensForUser(user.id, conn);
    await invalidateUserChallenges(user.id, conn);
    await audit(
      {
        userId: user.id,
        action: 'auth.temporary_password_changed',
        resourceType: 'user',
        resourceId: user.id,
        description: `${accountDisplayName(user)} changed their temporary password; all earlier sessions were invalidated`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
}

/** Revoke every active session for the signed-in user (increments token_version). */
export async function revokeAllOwnSessions(userId: number, meta: RequestMeta = {}): Promise<void> {
  await withTransaction(async (conn) => {
    const user = await findUserByIdForUpdate(userId, conn);
    if (!user) throw AppError.notFound('User');
    await incrementTokenVersion(userId, conn);
    await invalidateUserChallenges(userId, conn);
    await audit(
      {
        userId,
        action: 'auth.sessions_revoked',
        resourceType: 'auth',
        resourceId: userId,
        description: `${accountDisplayName(user)} revoked all active sessions`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
}

/** Notify a single user (used by admin approval flows). */
export async function notifyAccountDecision(userId: number, title: string, message: string): Promise<void> {
  await notifyUser({ userId, type: 'account', title, message, link: '/login' });
}
