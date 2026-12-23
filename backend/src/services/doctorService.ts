import { DbConnection, pool, withTransaction } from '../config/db';
import * as doctorRepo from '../repositories/doctorRepository';
import { DoctorRow, DoctorAvailability } from '../repositories/doctorRepository';
import { findDepartmentById } from '../repositories/departmentRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { todayISO } from '../utils/schedule';
import { audit } from './auditService';
import { syncLinkedAccountName } from '../repositories/userRepository';
import type { UserRole } from '../types/auth';
import { deleteManagedProfilePhotoIfUnreferenced } from '../utils/profilePhotoCleanup';
import { notifyOthers } from './notificationService';
import {
  CreateDoctorInput,
  DoctorAvailabilityInput,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from '../validators/doctorValidators';

interface Context {
  userId: number | null;
  role?: UserRole;
  doctorId?: number | null;
  ipAddress?: string | null;
}

export type DoctorDto = Omit<DoctorRow, 'isArchived'> & { isArchived: boolean };

export function mapDoctor(row: DoctorRow): DoctorDto {
  const { isArchived, ...rest } = row;
  return { ...rest, isArchived: Boolean(isArchived) };
}

export async function listDoctors(query: ListDoctorsQuery, actor?: { role?: UserRole; doctorId?: number | null }) {
  let onlyDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    onlyDoctorId = actor.doctorId;
  }
  const result = await doctorRepo.listDoctors({
    search: query.search,
    departmentId: query.departmentId,
    availability: query.availability,
    includeArchived: actor?.role === 'doctor' ? false : query.includeArchived,
    onlyDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows.map(mapDoctor), total: result.total, summary: result.summary };
}

export async function getDoctor(id: number, db: DbConnection = pool, actor?: { role?: UserRole; doctorId?: number | null }) {
  if (actor?.role === 'doctor' && actor.doctorId !== id) {
    throw AppError.forbidden('You can only view your own professional profile.', 'DOCTOR_ACCESS_DENIED');
  }
  const row = await doctorRepo.findDoctorById(id, db);
  if (!row) throw AppError.notFound('Doctor');
  const [stats, schedule] = await Promise.all([doctorRepo.getDoctorStats(id, db), doctorRepo.getDoctorSchedule(id, db)]);
  return { ...mapDoctor(row), stats, upcomingAppointments: schedule.appointments, upcomingOperations: schedule.operations };
}

async function assertDepartmentExists(departmentId: number, db: DbConnection = pool): Promise<void> {
  const department = await findDepartmentById(departmentId, db);
  if (!department) {
    throw AppError.unprocessable('The selected department does not exist.', [{ field: 'departmentId', message: 'Select an existing department.' }]);
  }
}

function assertJoinedDateNotFuture(joinedDate: string): void {
  if (joinedDate > todayISO()) {
    throw AppError.unprocessable('Joining date cannot be in the future.', [
      { field: 'joinedDate', message: 'Joining date cannot be in the future.' },
    ]);
  }
}

export async function createDoctor(input: CreateDoctorInput, ctx: Context, photoPath: string | null = null) {
  assertJoinedDateNotFuture(input.joinedDate);
  return withTransaction(async (conn) => {
    await assertDepartmentExists(input.departmentId, conn);
    const duplicate = await doctorRepo.findDoctorByLicense(input.licenseNumber, undefined, conn);
    if (duplicate) {
      throw AppError.conflict(`License number ${input.licenseNumber} is already registered to another doctor.`, 'LICENSE_IN_USE', [
        { field: 'licenseNumber', message: 'This license number is already in use.' },
      ]);
    }
    const doctorCode = generateBusinessCode('DOC');
    const id = await doctorRepo.insertDoctor(
      {
        doctorCode,
        fullName: input.fullName,
        licenseNumber: input.licenseNumber,
        departmentId: input.departmentId,
        specialization: input.specialization,
        qualifications: input.qualifications,
        photoPath,
        email: input.email ?? null,
        phone: input.phone,
        availabilityStatus: input.availabilityStatus,
        joinedDate: input.joinedDate,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'doctor.created',
        resourceType: 'doctor',
        resourceId: id,
        description: `Doctor ${input.fullName} (${doctorCode}) added to the medical staff`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'doctor_added',
        title: 'New doctor added',
        message: `${input.fullName} joined the medical staff (${input.specialization}).`,
        link: `/doctors/${id}`,
        excludeUserId: ctx.userId,
        resourceType: 'doctor',
        resourceId: id,
      },
      conn,
    );
    return getDoctor(id, conn);
  });
}

export async function updateDoctor(id: number, input: UpdateDoctorInput, ctx: Context, newPhotoPath: string | null = null) {
  assertJoinedDateNotFuture(input.joinedDate);
  const result = await withTransaction(async (conn) => {
    const existing = await doctorRepo.findDoctorByIdForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Doctor');
    if (existing.isArchived) {
      throw AppError.conflict('Archived doctors cannot be edited. Restore the doctor first.', 'DOCTOR_ARCHIVED');
    }
    await assertDepartmentExists(input.departmentId, conn);
    const duplicate = await doctorRepo.findDoctorByLicense(input.licenseNumber, id, conn);
    if (duplicate) {
      throw AppError.conflict(`License number ${input.licenseNumber} is already registered to another doctor.`, 'LICENSE_IN_USE', [
        { field: 'licenseNumber', message: 'This license number is already in use.' },
      ]);
    }
    // A newly uploaded file replaces any existing photo; otherwise an explicit
    // removePhoto flag clears it, and omitting both preserves the current photo.
    const nextPhotoPath = newPhotoPath ?? (input.removePhoto ? null : existing.photoPath);
    await doctorRepo.updateDoctorRow(
      id,
      {
        fullName: input.fullName,
        licenseNumber: input.licenseNumber,
        departmentId: input.departmentId,
        specialization: input.specialization,
        qualifications: input.qualifications,
        photoPath: nextPhotoPath,
        email: input.email ?? null,
        phone: input.phone,
        joinedDate: input.joinedDate,
      },
      conn,
    );
    // Keep a linked Doctor user account's stored identity aligned with its clinical record.
    await syncLinkedAccountName(id, input.fullName, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'doctor.updated',
        resourceType: 'doctor',
        resourceId: id,
        description: `Doctor record for ${input.fullName} (${existing.doctorCode}) updated`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    if (nextPhotoPath !== existing.photoPath) {
      await audit(
        {
          userId: ctx.userId,
          action: nextPhotoPath ? 'doctor.photo_updated' : 'doctor.photo_removed',
          resourceType: 'doctor',
          resourceId: id,
          description: `Profile photo ${nextPhotoPath ? 'updated' : 'removed'} for Dr. ${input.fullName} (${existing.doctorCode})`,
          ipAddress: ctx.ipAddress ?? null,
        },
        conn,
      );
    }
    const doctor = await getDoctor(id, conn);
    return { doctor, previousPhotoPath: existing.photoPath, nextPhotoPath };
  });
  // Clean up a replaced/removed upload after the database transaction commits.
  // Seeded demo portraits (demo-*.png) are intentionally preserved on disk.
  if (result.previousPhotoPath && result.previousPhotoPath !== result.nextPhotoPath) {
    await deleteManagedProfilePhotoIfUnreferenced('doctor', result.previousPhotoPath);
  }
  return result.doctor;
}

export async function changeDoctorAvailability(id: number, input: DoctorAvailabilityInput, ctx: Context) {
  if (ctx.role === 'doctor' && ctx.doctorId !== id) {
    throw AppError.forbidden('You can only change your own availability.', 'DOCTOR_ACCESS_DENIED');
  }
  return withTransaction(async (conn) => {
    const existing = await doctorRepo.findDoctorById(id, conn);
    if (!existing) throw AppError.notFound('Doctor');
    if (existing.isArchived) {
      throw AppError.conflict('Archived doctors cannot change availability. Restore the doctor first.', 'DOCTOR_ARCHIVED');
    }
    if (existing.availabilityStatus === input.availabilityStatus) return mapDoctor(existing);
    await doctorRepo.updateDoctorAvailability(id, input.availabilityStatus, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'doctor.availability_changed',
        resourceType: 'doctor',
        resourceId: id,
        description: `Dr. ${existing.fullName} availability changed from ${existing.availabilityStatus} to ${input.availabilityStatus}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getDoctor(id, conn);
  });
}

export async function archiveDoctor(id: number, ctx: Context): Promise<void> {
  await withTransaction(async (conn) => {
    // Lock the doctor row so archive cannot race with new scheduling activity.
    const existing = await doctorRepo.findDoctorByIdForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Doctor');
    if (existing.isArchived) {
      throw AppError.conflict('This doctor is already archived.', 'DOCTOR_ALREADY_ARCHIVED');
    }
    const blockers = await doctorRepo.countDoctorArchiveBlockers(id, conn);
    const issues: string[] = [];
    if (blockers.upcomingAppointments > 0) issues.push(`${blockers.upcomingAppointments} upcoming appointment(s)`);
    if (blockers.scheduledOperations > 0) issues.push(`${blockers.scheduledOperations} scheduled operation(s)`);
    if (blockers.activeAdmissions > 0) issues.push(`${blockers.activeAdmissions} active inpatient admission(s)`);
    if (issues.length > 0) {
      throw AppError.conflict(
        `Dr. ${existing.fullName} cannot be archived while assigned to ${issues.join(', ')}. Reassign or cancel these items first.`,
        'DOCTOR_HAS_ACTIVE_ASSIGNMENTS',
      );
    }
    await doctorRepo.setDoctorArchived(id, true, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'doctor.archived',
        resourceType: 'doctor',
        resourceId: id,
        description: `Doctor ${existing.fullName} (${existing.doctorCode}) archived; historical records preserved`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
  });
}

export async function restoreDoctor(id: number, ctx: Context) {
  return withTransaction(async (conn) => {
    const existing = await doctorRepo.findDoctorByIdForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Doctor');
    if (!existing.isArchived) {
      throw AppError.conflict('This doctor is not archived.', 'DOCTOR_NOT_ARCHIVED');
    }
    await doctorRepo.setDoctorArchived(id, false, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'doctor.restored',
        resourceType: 'doctor',
        resourceId: id,
        description: `Doctor ${existing.fullName} (${existing.doctorCode}) restored to active staff`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getDoctor(id, conn);
  });
}

/** Used by appointment/operation/admission services. */
export async function requireSchedulableDoctor(
  id: number,
  db: DbConnection,
  options: { requireAvailable?: boolean } = {},
): Promise<DoctorRow> {
  // Locking read: serialises new scheduling activity with archive/availability updates.
  const doctor = await doctorRepo.findDoctorByIdForUpdate(id, db);
  if (!doctor) {
    throw AppError.unprocessable('The selected doctor does not exist.', [{ field: 'doctorId', message: 'Select an existing doctor.' }]);
  }
  if (doctor.isArchived) {
    throw AppError.conflict(`Dr. ${doctor.fullName} has been archived and cannot be scheduled.`, 'DOCTOR_ARCHIVED');
  }
  if (options.requireAvailable !== false && doctor.availabilityStatus !== 'available') {
    throw AppError.conflict(
      `Dr. ${doctor.fullName} is currently marked as ${doctor.availabilityStatus === 'on_leave' ? 'on leave' : 'unavailable'} and cannot be scheduled.`,
      'DOCTOR_UNAVAILABLE',
    );
  }
  return doctor;
}

export type { DoctorAvailability };
