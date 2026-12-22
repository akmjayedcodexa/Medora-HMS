import { pool, withTransaction } from '../config/db';
import * as repo from '../repositories/userRepository';
import {
  countActiveAdmins,
  findUserByEmail,
  findUserById,
  findUserByIdForUpdate,
  incrementTokenVersion,
  lockActiveAdminsForUpdate,
  toPublicUser,
  updateUserAdminFields,
  updateUserStatus,
  UserRow,
} from '../repositories/userRepository';
import { AppError } from '../utils/AppError';
import { generateTemporaryPassword } from '../utils/codes';
import { hashPassword } from '../utils/password';
import { audit } from './auditService';
import { notifyUser } from './notificationService';
import { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/userValidators';

interface Context {
  userId: number;
  ipAddress?: string | null;
}

export async function listUsers(query: ListUsersQuery) {
  const result = await repo.listUsers({
    search: query.search,
    status: query.status,
    role: query.role,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows.map(toPublicUser), total: result.total, counts: result.counts };
}

export async function getUser(id: number) {
  const user = await findUserById(id);
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user);
}

export async function createUser(input: CreateUserInput, ctx: Context) {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }
  const temporaryPassword = input.password ? null : generateTemporaryPassword(14);
  const plainPassword = input.password || (temporaryPassword as string);
  const passwordHash = await hashPassword(plainPassword);

  const user = await withTransaction(async (conn) => {
    const id = await repo.insertUser(
      { fullName: input.fullName, email: input.email, passwordHash, role: input.role, status: 'active', approvedBy: ctx.userId },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'user.created',
        resourceType: 'user',
        resourceId: id,
        description: `Administrator created ${input.role} account for ${input.fullName} (${input.email})`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const created = await findUserById(id, conn);
    if (!created) throw AppError.notFound('User');
    return toPublicUser(created);
  });

  return { user, ...(temporaryPassword ? { temporaryPassword } : {}) };
}

export async function updateUser(id: number, input: UpdateUserInput, ctx: Context) {
  return withTransaction(async (conn) => {
    // Serialise admin role changes so the last active administrator cannot be
    // demoted by two concurrent requests.
    await lockActiveAdminsForUpdate(conn);
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');

    if (target.id === ctx.userId && input.role !== target.role) {
      throw AppError.conflict('You cannot change your own administrator role. Ask another administrator to do this.', 'CANNOT_CHANGE_OWN_ROLE');
    }
    if (target.role === 'admin' && target.status === 'active' && input.role !== 'admin') {
      const otherAdmins = await countActiveAdmins(target.id, conn);
      if (otherAdmins === 0) {
        throw AppError.conflict('The final active administrator cannot be demoted.', 'LAST_ADMIN_PROTECTION');
      }
    }
    const emailOwner = await findUserByEmail(input.email, conn);
    if (emailOwner && emailOwner.id !== id) {
      throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
        { field: 'email', message: 'This email is already registered.' },
      ]);
    }
    await updateUserAdminFields(id, { fullName: input.fullName, email: input.email, role: input.role }, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.updated',
        resourceType: 'user',
        resourceId: id,
        description: `Account ${target.email} updated (name: ${input.fullName}, role: ${input.role})`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const updated = await findUserById(id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}

async function transitionPending(id: number, ctx: Context, decision: 'active' | 'rejected', action: string, description: string) {
  return withTransaction(async (conn) => {
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (target.status !== 'pending') {
      throw AppError.conflict(`This account is ${target.status}; only pending registrations can be reviewed.`, 'USER_NOT_PENDING');
    }
    await updateUserStatus(id, decision, decision === 'active' ? ctx.userId : null, conn);
    await audit(
      {
        userId: ctx.userId,
        action,
        resourceType: 'user',
        resourceId: id,
        description: description.replace('{name}', target.fullName).replace('{email}', target.email),
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyUser(
      {
        userId: target.id,
        type: 'account_review',
        title: decision === 'active' ? 'Account approved' : 'Registration not approved',
        message:
          decision === 'active'
            ? 'Your Medora HMS staff account has been approved. You can now sign in.'
            : 'Your Medora HMS registration was reviewed and was not approved. Contact a system administrator for details.',
        link: '/login',
      },
      conn,
    );
    const updated = await findUserById(id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}

export function approveUser(id: number, ctx: Context) {
  return transitionPending(id, ctx, 'active', 'user.approved', 'Registration for {name} ({email}) approved');
}

export function rejectUser(id: number, ctx: Context) {
  return transitionPending(id, ctx, 'rejected', 'user.rejected', 'Registration for {name} ({email}) rejected');
}

export async function blockUser(id: number, ctx: Context) {
  return withTransaction(async (conn) => {
    await lockActiveAdminsForUpdate(conn);
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (target.id === ctx.userId) {
      throw AppError.conflict('You cannot block your own account.', 'CANNOT_BLOCK_SELF');
    }
    if (target.status === 'blocked') {
      throw AppError.conflict('This account is already blocked.', 'USER_ALREADY_BLOCKED');
    }
    if (target.status !== 'active') {
      throw AppError.conflict(`Only active accounts can be blocked (this account is ${target.status}).`, 'USER_NOT_ACTIVE');
    }
    if (target.role === 'admin') {
      const otherAdmins = await countActiveAdmins(target.id, conn);
      if (otherAdmins === 0) {
        throw AppError.conflict('The final active administrator cannot be blocked.', 'LAST_ADMIN_PROTECTION');
      }
    }
    await updateUserStatus(id, 'blocked', null, conn);
    // Invalidate every previously issued access and refresh token.
    await incrementTokenVersion(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.blocked',
        resourceType: 'user',
        resourceId: id,
        description: `Account ${target.fullName} (${target.email}) blocked and all sessions revoked`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const updated = await findUserById(id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}

export async function unblockUser(id: number, ctx: Context) {
  return withTransaction(async (conn) => {
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (target.status !== 'blocked') {
      throw AppError.conflict('This account is not blocked.', 'USER_NOT_BLOCKED');
    }
    await updateUserStatus(id, 'active', null, conn);
    await notifyUser(
      {
        userId: target.id,
        type: 'account_review',
        title: 'Account restored',
        message: 'Your Medora HMS account has been unblocked. You can sign in again.',
        link: '/login',
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'user.unblocked',
        resourceType: 'user',
        resourceId: id,
        description: `Account ${target.fullName} (${target.email}) unblocked`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const updated = await findUserById(id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}

/** Used by authService to satisfy the shared return type. */
export type { UserRow };
export const userPool = pool;
