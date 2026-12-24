import { withTransaction } from '../config/db';
import * as repo from '../repositories/userRepository';
import {
  countActiveAdmins,
  findUserByDoctorId,
  findUserByEmail,
  findUserById,
  findUserByIdForUpdate,
  incrementTokenVersion,
  lockActiveAdminsForUpdate,
  toPublicUser,
  updateLinkedDoctorIdentity,
  updateUserAdminFields,
  updateUserPhoto,
  updateUserPasswordState,
  clearUserMfa,
  UserRow,
} from '../repositories/userRepository';
import { deleteRecoveryCodes } from '../repositories/mfaRecoveryRepository';
import { invalidateUserChallenges } from '../repositories/authChallengeRepository';
import { invalidatePasswordResetTokensForUser } from '../repositories/passwordResetRepository';
import { invalidateEmailChangeTokensForUser } from '../repositories/emailChangeRepository';
import * as doctorRepo from '../repositories/doctorRepository';
import { AppError } from '../utils/AppError';
import { generateTemporaryPassword } from '../utils/codes';
import { hashPassword } from '../utils/password';
import { audit } from './auditService';
import { verifySensitiveStepUp } from './stepUpService';
import { notifyUser } from './notificationService';
import { CreateUserInput, ListUsersQuery, UpdateUserInput } from '../validators/userValidators';
import { saveProfilePhoto, type ProfilePhotoKind, type UploadedPhotoFile } from '../utils/profilePhoto';
import {
  cleanupObsoleteProfilePhoto,
  discardUncommittedProfilePhoto,
} from '../utils/profilePhotoCleanup';

interface Context {
  userId: number | null;
  ipAddress?: string | null;
  tokenVersion?: number;
}

function isDuplicateEntry(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ER_DUP_ENTRY';
}

function displayName(row: UserRow): string {
  return row.doctorId && row.doctorName ? row.doctorName : row.fullName;
}

async function auditProfilePhoto(
  conn: Parameters<typeof audit>[1],
  data: {
    actorUserId: number | null;
    kind: ProfilePhotoKind;
    resourceId: number;
    displayName: string;
    removed: boolean;
    ipAddress?: string | null;
  },
): Promise<void> {
  await audit(
    {
      userId: data.actorUserId,
      action: data.removed ? `${data.kind}.photo_removed` : `${data.kind}.photo_updated`,
      resourceType: data.kind,
      resourceId: data.resourceId,
      description: `Profile photo ${data.removed ? 'removed' : 'updated'} for ${data.displayName}`,
      ipAddress: data.ipAddress ?? null,
    },
    conn,
  );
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

export async function createUser(
  input: CreateUserInput,
  ctx: Context,
  photoFile?: UploadedPhotoFile,
  options: { mustChangePassword?: boolean } = {},
) {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
      { field: 'email', message: 'This email is already registered.' },
    ]);
  }
  const temporaryPassword = input.password ? null : generateTemporaryPassword(14);
  const plainPassword = input.password || (temporaryPassword as string);
  const passwordHash = await hashPassword(plainPassword);

  let savedPhotoPath: string | null = null;
  let savedPhotoKind: ProfilePhotoKind | null = null;
  try {
    const result = await withTransaction(async (conn) => {
      let fullName = input.fullName;
      let doctorId: number | null = null;
      let doctorCode: string | null = null;
      if (input.role === 'doctor') {
        doctorId = input.doctorId as number;
        const doctor = await doctorRepo.findDoctorByIdForUpdate(doctorId, conn);
        if (!doctor) {
          throw AppError.unprocessable('The selected doctor record does not exist.', [
            { field: 'doctorId', message: 'Select an existing doctor record.' },
          ]);
        }
        if (doctor.isArchived) {
          throw AppError.conflict(`Dr. ${doctor.fullName} is archived and cannot be linked to a user account.`, 'DOCTOR_ARCHIVED', [
            { field: 'doctorId', message: 'Archived doctors cannot be linked to an account.' },
          ]);
        }
        const linked = await findUserByDoctorId(doctorId, undefined, conn);
        if (linked) {
          throw AppError.conflict(`Dr. ${doctor.fullName} (${doctor.doctorCode}) already has a linked user account.`, 'DOCTOR_ALREADY_LINKED', [
            { field: 'doctorId', message: 'This doctor already has a user account.' },
          ]);
        }
        fullName = doctor.fullName;
        doctorCode = doctor.doctorCode;
        if (photoFile) {
          savedPhotoKind = 'doctor';
          savedPhotoPath = await saveProfilePhoto('doctor', photoFile);
        }
      } else if (photoFile) {
        savedPhotoKind = 'user';
        savedPhotoPath = await saveProfilePhoto('user', photoFile);
      }

      let id: number;
      try {
        id = await repo.insertUser(
          {
            fullName,
            email: input.email,
            passwordHash,
            role: input.role,
            status: 'active',
            approvedBy: ctx.userId,
            doctorId,
            photoPath: savedPhotoKind === 'user' ? savedPhotoPath : null,
            mustChangePassword: options.mustChangePassword ?? Boolean(temporaryPassword),
          },
          conn,
        );
      } catch (error) {
        if (isDuplicateEntry(error)) {
          throw AppError.conflict('This email address or linked doctor record is already in use.', 'USER_CONFLICT');
        }
        throw error;
      }

      if (savedPhotoKind === 'doctor' && savedPhotoPath && doctorId) {
        await doctorRepo.updateDoctorPhotoPath(doctorId, savedPhotoPath, conn);
      }

      await audit(
        {
          userId: ctx.userId,
          action: 'user.created',
          resourceType: 'user',
          resourceId: id,
          description: doctorId
            ? `Doctor account ${fullName} (${input.email}) created and linked to ${doctorCode}`
            : `Administrator created ${input.role} account for ${fullName} (${input.email})`,
          ipAddress: ctx.ipAddress ?? null,
        },
        conn,
      );
      if (savedPhotoPath && savedPhotoKind && savedPhotoKind === 'doctor' && doctorId) {
        await auditProfilePhoto(conn, {
          actorUserId: ctx.userId,
          kind: 'doctor',
          resourceId: doctorId,
          displayName: `Dr. ${fullName}`,
          removed: false,
          ipAddress: ctx.ipAddress,
        });
      } else if (savedPhotoPath && savedPhotoKind === 'user') {
        await auditProfilePhoto(conn, {
          actorUserId: ctx.userId,
          kind: 'user',
          resourceId: id,
          displayName: fullName,
          removed: false,
          ipAddress: ctx.ipAddress,
        });
      }

      const created = await findUserById(id, conn);
      if (!created) throw AppError.notFound('User');
      return { user: toPublicUser(created), ...(temporaryPassword ? { temporaryPassword } : {}) };
    });
    return result;
  } catch (error) {
    if (savedPhotoPath && savedPhotoKind) await discardUncommittedProfilePhoto(savedPhotoKind, savedPhotoPath, 'user create rollback');
    throw error;
  }
}

export async function updateUser(id: number, input: UpdateUserInput, ctx: Context, photoOptions: { file?: UploadedPhotoFile } = {}) {
  const { removePhoto, currentPassword, mfaCode, ...fields } = input;
  let savedNewPath: string | null = null;
  let savedKind: ProfilePhotoKind | null = null;
  const cleanup: { old?: { kind: ProfilePhotoKind; path: string } } = {};

  try {
    const updatedUser = await withTransaction(async (conn) => {
      // Serialise admin role changes so the last active administrator cannot be
      // demoted by two concurrent requests.
      await lockActiveAdminsForUpdate(conn);
      const target = await findUserByIdForUpdate(id, conn);
      if (!target) throw AppError.notFound('User');
      if (fields.email !== target.email) {
        throw AppError.conflict(
          'Email address changes require the dedicated verified email-change workflow.',
          'EMAIL_CHANGE_REQUIRES_DEDICATED_FLOW',
        );
      }

      let role = fields.role;
      let fullName = fields.fullName;
      let email = fields.email;
      const linkedDoctor = Boolean(target.doctorId);
      let doctorRow: Awaited<ReturnType<typeof doctorRepo.findDoctorByIdForUpdate>> = null;

      if (linkedDoctor) {
        if (fields.role !== 'doctor') {
          throw AppError.conflict('This account is linked to a clinical doctor record and must keep the Doctor role.', 'DOCTOR_ROLE_LOCKED');
        }
        doctorRow = await doctorRepo.findDoctorByIdForUpdate(target.doctorId as number, conn);
        if (!doctorRow) {
          throw AppError.conflict('The linked doctor record no longer exists. Contact a system administrator.', 'DOCTOR_LINK_INVALID');
        }
        if (doctorRow.isArchived && target.status === 'active') {
          throw AppError.conflict('The linked doctor record is archived. Restore the doctor before editing this account.', 'DOCTOR_ARCHIVED');
        }
        // The linked clinical doctor record remains the source of truth for identity.
        await doctorRepo.updateDoctorIdentity(target.doctorId as number, { fullName, email }, conn);
        email = fields.email;
        role = 'doctor';
      } else {
        if (fields.role === 'doctor') {
          throw AppError.unprocessable('Doctor accounts must be created by linking an existing clinical doctor record.', [
            { field: 'role', message: 'Use Add staff and select a doctor record to create a Doctor account.' },
          ]);
        }
        if (target.id === ctx.userId && fields.role !== target.role) {
          throw AppError.conflict('You cannot change your own administrator role. Ask another administrator to do this.', 'CANNOT_CHANGE_OWN_ROLE');
        }
        if (target.role === 'admin' && target.status === 'active' && fields.role !== 'admin') {
          const otherAdmins = await countActiveAdmins(target.id, conn);
          if (otherAdmins === 0) {
            throw AppError.conflict('The final active administrator cannot be demoted.', 'LAST_ADMIN_PROTECTION');
          }
        }
      }

      if (target.role !== role) {
        // Sensitive role/permission changes require fresh password (and MFA when
        // enabled) step-up by the acting administrator.
        if (!ctx.userId) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
        const actor = await findUserByIdForUpdate(ctx.userId, conn);
        if (!actor || actor.status !== 'active' || actor.role !== 'admin') {
          throw AppError.forbidden('Administrator authorization is required.', 'INSUFFICIENT_ROLE');
        }
        if (ctx.tokenVersion !== undefined && actor.tokenVersion !== ctx.tokenVersion) {
          throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
        }
        await verifySensitiveStepUp(actor, currentPassword, mfaCode, conn, 'INVALID_ADMIN_PASSWORD');
      }

      // Email conflict re-check inside the transaction for concurrent edits.
      const emailOwner = await findUserByEmail(email, conn);
      if (emailOwner && emailOwner.id !== id) {
        throw AppError.conflict('An account with this email address already exists.', 'EMAIL_IN_USE', [
          { field: 'email', message: 'This email is already registered.' },
        ]);
      }

      const currentPhotoPath = linkedDoctor ? target.doctorPhotoPath : target.photoPath;
      let nextPhotoPath = currentPhotoPath ?? null;
      let photoChanged = false;
      if (photoOptions.file) {
        savedKind = linkedDoctor ? 'doctor' : 'user';
        savedNewPath = await saveProfilePhoto(savedKind, photoOptions.file);
        nextPhotoPath = savedNewPath;
        photoChanged = true;
      } else if (removePhoto && currentPhotoPath) {
        nextPhotoPath = null;
        photoChanged = true;
      }

      if (photoChanged) {
        if (linkedDoctor) {
          await doctorRepo.updateDoctorPhotoPath(target.doctorId as number, nextPhotoPath, conn);
        } else {
          await updateUserPhoto(id, nextPhotoPath, conn);
        }
        if (currentPhotoPath && currentPhotoPath !== nextPhotoPath) {
          cleanup.old = { kind: linkedDoctor ? 'doctor' : 'user', path: currentPhotoPath };
        }
      }

      await updateUserAdminFields(id, { fullName, email, role }, conn);
      if (target.role !== role) {
        // A role change must not leave previously issued sessions or challenges
        // with the old privileges/assurance level.
        await incrementTokenVersion(id, conn);
        await invalidateUserChallenges(id, conn);
        await invalidateEmailChangeTokensForUser(id, conn);
      }

      await audit(
        {
          userId: ctx.userId,
          action: 'user.updated',
          resourceType: 'user',
          resourceId: id,
          description: linkedDoctor
            ? `Doctor account ${email} updated (name: ${fullName}, linked to ${doctorRow?.doctorCode ?? target.doctorCode})`
            : `Account ${target.email} updated (name: ${fullName}, role: ${role})`,
          ipAddress: ctx.ipAddress ?? null,
        },
        conn,
      );
      if (target.role !== role) {
        await audit(
          {
            userId: ctx.userId,
            action: 'user.role_changed',
            resourceType: 'user',
            resourceId: id,
            description: `Account role for ${fullName} (${email}) changed from ${target.role} to ${role}`,
            ipAddress: ctx.ipAddress ?? null,
          },
          conn,
        );
      }
      if (photoChanged) {
        await auditProfilePhoto(conn, {
          actorUserId: ctx.userId,
          kind: linkedDoctor ? 'doctor' : 'user',
          resourceId: linkedDoctor ? (target.doctorId as number) : id,
          displayName: linkedDoctor ? `Dr. ${fullName}` : fullName,
          removed: nextPhotoPath === null,
          ipAddress: ctx.ipAddress,
        });
      }

      const updated = await findUserById(id, conn);
      if (!updated) throw AppError.notFound('User');
      return toPublicUser(updated);
    });
    if (cleanup.old) await cleanupObsoleteProfilePhoto(cleanup.old.kind, cleanup.old.path, 'user update');
    return updatedUser;
  } catch (error) {
    if (savedNewPath && savedKind) await discardUncommittedProfilePhoto(savedKind, savedNewPath, 'user update rollback');
    throw error;
  }
}

/** Photo reference for GET /api/users/:id/photo (self or administrator only). */
export async function getUserPhotoReference(id: number, actor: { id: number; role: string }) {
  const user = await findUserById(id);
  if (!user) throw AppError.notFound('User');
  if (actor.role !== 'admin' && actor.id !== id) {
    throw AppError.forbidden('You can only view your own profile photo.', 'PHOTO_ACCESS_DENIED');
  }
  if (user.doctorId) return { kind: 'doctor' as const, photoPath: user.doctorPhotoPath };
  return { kind: 'user' as const, photoPath: user.photoPath };
}

async function transitionPending(id: number, ctx: Context, decision: 'active' | 'rejected', action: string, description: string) {
  return withTransaction(async (conn) => {
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (target.status !== 'pending') {
      throw AppError.conflict(`This account is ${target.status}; only pending registrations can be reviewed.`, 'USER_NOT_PENDING');
    }
    await repo.updateUserStatus(id, decision, decision === 'active' ? ctx.userId : null, conn);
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
    await repo.updateUserStatus(id, 'blocked', null, conn);
    // Invalidate every previously issued access/refresh token and pending challenge.
    await incrementTokenVersion(id, conn);
    await invalidateUserChallenges(id, conn);
    await invalidateEmailChangeTokensForUser(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.blocked',
        resourceType: 'user',
        resourceId: id,
        description: `Account ${displayName(target)} (${target.email}) blocked and all sessions revoked`,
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
    await repo.updateUserStatus(id, 'active', null, conn);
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
        description: `Account ${displayName(target)} (${target.email}) unblocked`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const updated = await findUserById(id, conn);
    if (!updated) throw AppError.notFound('User');
    return toPublicUser(updated);
  });
}

export async function updateOwnPhoto(userId: number, file: UploadedPhotoFile, ctx: { ipAddress?: string | null }) {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  const kind: ProfilePhotoKind = user.doctorId ? 'doctor' : 'user';
  const savedPath = await saveProfilePhoto(kind, file);
  const cleanup: { old?: { kind: ProfilePhotoKind; path: string } } = {};
  try {
    await withTransaction(async (conn) => {
      const locked = await findUserByIdForUpdate(userId, conn);
      if (!locked) throw AppError.notFound('User');
      if (kind === 'doctor' && locked.doctorId) {
        const doctor = await doctorRepo.findDoctorByIdForUpdate(locked.doctorId, conn);
        if (!doctor) throw AppError.conflict('The linked doctor record no longer exists.', 'DOCTOR_LINK_INVALID');
        if (doctor.photoPath && doctor.photoPath !== savedPath) cleanup.old = { kind: 'doctor', path: doctor.photoPath };
        await doctorRepo.updateDoctorPhotoPath(locked.doctorId, savedPath, conn);
      } else {
        if (locked.photoPath && locked.photoPath !== savedPath) cleanup.old = { kind: 'user', path: locked.photoPath };
        await updateUserPhoto(userId, savedPath, conn);
      }
      await auditProfilePhoto(conn, {
        actorUserId: userId,
        kind,
        resourceId: kind === 'doctor' ? (locked.doctorId as number) : userId,
        displayName: kind === 'doctor' ? `Dr. ${displayName(locked)}` : locked.fullName,
        removed: false,
        ipAddress: ctx.ipAddress,
      });
    });
  } catch (error) {
    await discardUncommittedProfilePhoto(kind, savedPath, 'profile photo rollback');
    throw error;
  }
  if (cleanup.old) await cleanupObsoleteProfilePhoto(cleanup.old.kind, cleanup.old.path, 'self profile photo update');
  return getCurrentUser(userId);
}

export async function removeOwnPhoto(userId: number, ctx: { ipAddress?: string | null }) {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  const kind: ProfilePhotoKind = user.doctorId ? 'doctor' : 'user';
  const currentPath = user.doctorId ? user.doctorPhotoPath : user.photoPath;
  if (!currentPath) return getCurrentUser(userId);
  await withTransaction(async (conn) => {
    const locked = await findUserByIdForUpdate(userId, conn);
    if (!locked) throw AppError.notFound('User');
    if (kind === 'doctor' && locked.doctorId) {
      await doctorRepo.updateDoctorPhotoPath(locked.doctorId, null, conn);
    } else {
      await updateUserPhoto(userId, null, conn);
    }
    await auditProfilePhoto(conn, {
      actorUserId: userId,
      kind,
      resourceId: kind === 'doctor' ? (locked.doctorId as number) : userId,
      displayName: kind === 'doctor' ? `Dr. ${displayName(locked)}` : locked.fullName,
      removed: true,
      ipAddress: ctx.ipAddress,
    });
  });
  await cleanupObsoleteProfilePhoto(kind, currentPath, 'self profile photo removal');
  return getCurrentUser(userId);
}

async function verifyAdminActorInTransaction(conn: Parameters<typeof findUserByIdForUpdate>[1], ctx: Context): Promise<UserRow> {
  if (!ctx.userId) throw AppError.unauthorized('Authentication is required.', 'AUTH_REQUIRED');
  const actor = await findUserByIdForUpdate(ctx.userId, conn);
  if (!actor || actor.status !== 'active' || actor.role !== 'admin') {
    throw AppError.forbidden('Administrator authorization is required.', 'INSUFFICIENT_ROLE');
  }
  if (ctx.tokenVersion !== undefined && actor.tokenVersion !== ctx.tokenVersion) {
    throw AppError.unauthorized('Your session is no longer valid. Please sign in again.', 'SESSION_INVALIDATED');
  }
  return actor;
}

/** Administrator-assisted password recovery: issues a one-time temporary password that must be changed at first login. */
export async function resetUserPasswordByAdmin(id: number, currentPassword: string, ctx: Context, mfaCode?: string) {
  const temporaryPassword = generateTemporaryPassword(16);
  const passwordHash = await hashPassword(temporaryPassword);
  const updated = await withTransaction(async (conn) => {
    const actor = await verifyAdminActorInTransaction(conn, ctx);
    if (id === ctx.userId) {
      throw AppError.conflict('Use Profile settings to change your own password.', 'CANNOT_RESET_OWN_PASSWORD');
    }
    await verifySensitiveStepUp(actor, currentPassword, mfaCode, conn, 'INVALID_ADMIN_PASSWORD');
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (target.status === 'rejected') {
      throw AppError.conflict('Rejected registrations cannot receive an assisted password reset.', 'USER_NOT_ACTIVE');
    }
    await updateUserPasswordState(id, passwordHash, true, conn);
    await incrementTokenVersion(id, conn);
    await invalidatePasswordResetTokensForUser(id, conn);
    await invalidateEmailChangeTokensForUser(id, conn);
    await invalidateUserChallenges(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.password_reset_by_admin',
        resourceType: 'user',
        resourceId: id,
        description: `Administrator issued a temporary password for ${displayName(target)} (${target.email}); all sessions were revoked`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const refreshed = await findUserByIdForUpdate(id, conn);
    if (!refreshed) throw AppError.notFound('User');
    return toPublicUser(refreshed);
  });
  return { user: updated, temporaryPassword };
}

/** Administrator-assisted MFA reset after re-verifying the administrator's password/MFA. */
export async function resetUserMfaByAdmin(id: number, currentPassword: string, ctx: Context, mfaCode?: string) {
  return withTransaction(async (conn) => {
    const actor = await verifyAdminActorInTransaction(conn, ctx);
    if (id === ctx.userId) {
      throw AppError.conflict('Manage your own MFA from Profile settings. Ask another administrator for emergency reset.', 'CANNOT_RESET_OWN_MFA');
    }
    await verifySensitiveStepUp(actor, currentPassword, mfaCode, conn, 'INVALID_ADMIN_PASSWORD');
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    if (!Boolean(target.mfaEnabled)) {
      throw AppError.conflict('This account does not have MFA enabled.', 'MFA_NOT_ENABLED');
    }
    await clearUserMfa(id, conn);
    await deleteRecoveryCodes(id, conn);
    await invalidateUserChallenges(id, conn);
    await invalidateEmailChangeTokensForUser(id, conn);
    await incrementTokenVersion(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.mfa_reset',
        resourceType: 'user',
        resourceId: id,
        description: `Administrator reset MFA for ${displayName(target)} (${target.email}); all sessions were revoked`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const refreshed = await findUserByIdForUpdate(id, conn);
    if (!refreshed) throw AppError.notFound('User');
    return toPublicUser(refreshed);
  });
}

/** Revoke all active sessions for a managed account. */
export async function revokeUserSessions(id: number, ctx: Context) {
  return withTransaction(async (conn) => {
    const target = await findUserByIdForUpdate(id, conn);
    if (!target) throw AppError.notFound('User');
    await incrementTokenVersion(id, conn);
    await invalidateUserChallenges(id, conn);
    await invalidateEmailChangeTokensForUser(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'user.sessions_revoked',
        resourceType: 'user',
        resourceId: id,
        description: `Administrator revoked all active sessions for ${displayName(target)} (${target.email})`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const refreshed = await findUserById(id, conn);
    if (!refreshed) throw AppError.notFound('User');
    return toPublicUser(refreshed);
  });
}

/** Used by authService for login/session checks. */
export async function getCurrentUser(userId: number): Promise<ReturnType<typeof toPublicUser>> {
  const user = await findUserById(userId);
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user);
}

/** Notify a single user (used by admin approval flows). */
export async function notifyAccountDecision(userId: number, title: string, message: string): Promise<void> {
  await notifyUser({ userId, type: 'account', title, message, link: '/login' });
}

/** Used by authService to satisfy the shared return type. */
export type { UserRow };
