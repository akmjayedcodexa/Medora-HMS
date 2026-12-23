import { withTransaction } from '../config/db';
import {
  findUserByEmail,
  findUserById,
  incrementTokenVersion,
  insertUser,
  toPublicUser,
  touchLastLogin,
  updateLinkedDoctorIdentity,
  updateUserPassword,
  updateUserProfileRow,
  UserRow,
} from '../repositories/userRepository';
import { claimTokenRevocation, isTokenRevoked, removeExpiredTokens, revokeToken } from '../repositories/tokenRepository';
import { AppError } from '../utils/AppError';
import { generateTokenId } from '../utils/codes';
import { hashPassword, verifyPassword } from '../utils/password';
import {
  claimsToExpiryDate,
  signAccessToken,
  signRefreshToken,
  TokenClaims,
  verifyAccessToken,
  verifyRefreshToken,
} from '../utils/jwt';
import { audit } from './auditService';
import { notifyOthers, notifyUser } from './notificationService';
import { ChangePasswordInput, LoginInput, RegisterInput, UpdateProfileInput } from '../validators/authValidators';

interface RequestMeta {
  ipAddress?: string | null;
}

export interface AuthSession {
  user: ReturnType<typeof toPublicUser>;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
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

async function buildSession(user: UserRow): Promise<AuthSession> {
  const subject = { id: user.id, role: user.role, tokenVersion: user.tokenVersion };
  const access = signAccessToken(subject, generateTokenId());
  const refresh = signRefreshToken(subject, generateTokenId());
  return {
    user: toPublicUser(user),
    accessToken: access.token,
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export async function register(input: RegisterInput, meta: RequestMeta = {}): Promise<{ id: number; fullName: string; email: string; status: string }> {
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

export async function login(input: LoginInput, meta: RequestMeta = {}): Promise<AuthSession> {
  const user = await findUserByEmail(input.email);
  // Perform a bcrypt comparison even for unknown emails to keep timing uniform.
  const passwordOk = user
    ? await verifyPassword(input.password, user.passwordHash)
    : await verifyPassword(input.password, '$2a$12$C6UzMDM.H6dfI/f/IKcEe.9xC5FqX1fJ5a5q5xh5r5r5r5r5r5r5r');
  if (!user || !passwordOk) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email address or password.');
  }
  assertActiveAccount(user);

  const session = await buildSession(user);
  await withTransaction(async (conn) => {
    await touchLastLogin(user.id, conn);
    await removeExpiredTokens(conn);
    await audit(
      {
        userId: user.id,
        action: 'auth.login',
        resourceType: 'auth',
        resourceId: user.id,
        description: `${accountDisplayName(user)} signed in successfully`,
        ipAddress: meta.ipAddress ?? null,
      },
      conn,
    );
  });
  return session;
}

export async function refreshSession(rawRefreshToken: string | undefined): Promise<AuthSession> {
  if (!rawRefreshToken) {
    throw AppError.unauthorized('No active session. Please sign in again.', 'REFRESH_TOKEN_MISSING');
  }
  const claims = verifyRefreshToken(rawRefreshToken);
  if (await isTokenRevoked(claims.jti)) {
    throw AppError.unauthorized('Your session has ended. Please sign in again.', 'REFRESH_TOKEN_REVOKED');
  }
  const user = await findUserById(Number(claims.sub));
  if (!user) throw AppError.unauthorized('This account no longer exists.', 'ACCOUNT_NOT_FOUND');
  assertActiveAccount(user);
  if (user.tokenVersion !== claims.tv) {
    throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
  }

  // Rotate the refresh token. The previous jti is claimed atomically inside
  // the transaction: if a concurrent request already used this token, the
  // INSERT IGNORE affects zero rows and this replay is rejected.
  return withTransaction(async (conn) => {
    const claimed = await claimTokenRevocation(
      { jti: claims.jti, userId: user.id, tokenType: 'refresh', expiresAt: claimsToExpiryDate(claims) },
      conn,
    );
    if (!claimed) {
      throw AppError.unauthorized('Your session has ended. Please sign in again.', 'REFRESH_TOKEN_REVOKED');
    }
    const session = await buildSession(user);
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

export async function updateOwnProfile(userId: number, input: UpdateProfileInput, meta: RequestMeta = {}): Promise<ReturnType<typeof toPublicUser>> {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  const existing = await findUserByEmail(input.email);
  if (existing && existing.id !== userId) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE');
  }
  await withTransaction(async (conn) => {
    await updateUserProfileRow(userId, { fullName: input.fullName, email: input.email }, conn);
    if (user.doctorId) {
      await updateLinkedDoctorIdentity(user.doctorId, { fullName: input.fullName, email: input.email }, conn);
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

export async function changeOwnPassword(userId: number, input: ChangePasswordInput, meta: RequestMeta = {}): Promise<void> {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  const matches = await verifyPassword(input.currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(400, 'INVALID_CURRENT_PASSWORD', 'Your current password is incorrect.');
  }
  const newHash = await hashPassword(input.newPassword);
  await withTransaction(async (conn) => {
    await updateUserPassword(userId, newHash, conn);
    await incrementTokenVersion(userId, conn);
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

/** Notify a single user (used by admin approval flows). */
export async function notifyAccountDecision(userId: number, title: string, message: string): Promise<void> {
  await notifyUser({ userId, type: 'account', title, message, link: '/login' });
}
