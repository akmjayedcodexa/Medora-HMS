import { DbConnection, pool, withTransaction } from '../config/db';
import * as repo from '../repositories/cabinRepository';
import { AppError } from '../utils/AppError';
import { normalizeMoney } from '../utils/money';
import { audit } from './auditService';
import { stripCabinFinancials } from '../utils/clinicalPrivacy';
import { CabinStatusInput, CreateCabinInput, ListCabinsQuery, UpdateCabinInput } from '../validators/cabinValidators';

interface Context {
  userId: number | null;
  ipAddress?: string | null;
}

export async function listCabins(query: ListCabinsQuery, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  let assignedDoctorId: number | undefined;
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    if (query.sortBy === 'dailyRate') {
      throw AppError.forbidden('Sorting by financial fields is not available to Doctor accounts.', 'FINANCIAL_ACCESS_DENIED');
    }
    assignedDoctorId = actor.doctorId;
  }
  const result = await repo.listCabins({
    search: query.search,
    status: query.status,
    cabinType: query.cabinType,
    floor: query.floor,
    assignedDoctorId,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  const items = actor?.role === 'doctor' ? result.rows.map((row) => stripCabinFinancials(row)) : result.rows;
  return { items, total: result.total, summary: result.summary };
}

export async function getCabin(id: number, db: DbConnection = pool, actor?: { role?: 'admin' | 'staff' | 'doctor'; doctorId?: number | null }) {
  const cabin = await repo.findCabinById(id, db);
  if (!cabin) throw AppError.notFound('Cabin');
  if (actor?.role === 'doctor') {
    if (!actor.doctorId) throw AppError.forbidden('Your doctor account is not linked to a clinical profile.', 'DOCTOR_LINK_INVALID');
    const allowed = await repo.doctorHasCabinAccess(actor.doctorId, id, db);
    if (!allowed) throw AppError.forbidden('You can only view cabin information for your assigned inpatients.', 'CABIN_ACCESS_DENIED');
    return stripCabinFinancials(cabin);
  }
  return cabin;
}

export async function createCabin(input: CreateCabinInput, ctx: Context) {
  return withTransaction(async (conn) => {
    const existing = await repo.findCabinByNumber(input.cabinNumber, undefined, conn);
    if (existing) {
      throw AppError.conflict(`Cabin ${input.cabinNumber} already exists.`, 'CABIN_NUMBER_IN_USE', [
        { field: 'cabinNumber', message: 'This cabin number is already in use.' },
      ]);
    }
    const id = await repo.insertCabin(
      {
        cabinNumber: input.cabinNumber,
        floor: input.floor,
        cabinType: input.cabinType,
        dailyRate: input.dailyRate,
        status: input.status,
        notes: input.notes ?? null,
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'cabin.created',
        resourceType: 'cabin',
        resourceId: id,
        description: `Cabin ${input.cabinNumber} (${input.cabinType}, floor ${input.floor}) created at ${input.dailyRate}/day`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getCabin(id, conn);
  });
}

export async function updateCabin(id: number, input: UpdateCabinInput, ctx: Context) {
  return withTransaction(async (conn) => {
    const existing = await repo.findCabinForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Cabin');
    if (existing.status === 'occupied') {
      throw AppError.conflict(
        `Cabin ${existing.cabinNumber} is currently occupied. Discharge the patient before changing its details.`,
        'CABIN_OCCUPIED',
      );
    }
    const duplicate = await repo.findCabinByNumber(input.cabinNumber, id, conn);
    if (duplicate) {
      throw AppError.conflict(`Cabin ${input.cabinNumber} already exists.`, 'CABIN_NUMBER_IN_USE', [
        { field: 'cabinNumber', message: 'This cabin number is already in use.' },
      ]);
    }
    const billingChanged =
      input.cabinNumber !== existing.cabinNumber ||
      input.cabinType !== existing.cabinType ||
      normalizeMoney(input.dailyRate) !== normalizeMoney(existing.dailyRate);
    if (billingChanged) {
      const uninvoiced = await repo.countUninvoicedDischargedAdmissions(id, conn);
      if (uninvoiced > 0) {
        throw AppError.conflict(
          `Cabin ${existing.cabinNumber} has ${uninvoiced} discharged stay${uninvoiced === 1 ? '' : 's'} that ${uninvoiced === 1 ? 'has' : 'have'} not been invoiced yet. Issue the invoice before changing the cabin number, type or daily rate.`,
          'CABIN_HAS_UNBILLED_STAY',
        );
      }
    }
    await repo.updateCabinRow(
      id,
      {
        cabinNumber: input.cabinNumber,
        floor: input.floor,
        cabinType: input.cabinType,
        dailyRate: input.dailyRate,
        notes: input.notes ?? null,
        ...(input.status ? { status: input.status } : {}),
      },
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'cabin.updated',
        resourceType: 'cabin',
        resourceId: id,
        description: `Cabin ${input.cabinNumber} details updated`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getCabin(id, conn);
  });
}

export async function changeCabinStatus(id: number, input: CabinStatusInput, ctx: Context) {
  return withTransaction(async (conn) => {
    const existing = await repo.findCabinForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Cabin');
    if (existing.status === 'occupied') {
      throw AppError.conflict(
        `Cabin ${existing.cabinNumber} is occupied by an admitted patient. Discharge the patient to change its status.`,
        'CABIN_OCCUPIED',
      );
    }
    if (existing.status === input.status) return getCabin(id, conn);
    await repo.updateCabinStatus(id, input.status, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'cabin.status_changed',
        resourceType: 'cabin',
        resourceId: id,
        description: `Cabin ${existing.cabinNumber} marked as ${input.status}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getCabin(id, conn);
  });
}

export async function deleteCabin(id: number, ctx: Context): Promise<void> {
  await withTransaction(async (conn) => {
    const existing = await repo.findCabinForUpdate(id, conn);
    if (!existing) throw AppError.notFound('Cabin');
    if (existing.status === 'occupied') {
      throw AppError.conflict(`Cabin ${existing.cabinNumber} is occupied and cannot be deleted.`, 'CABIN_OCCUPIED');
    }
    const admissions = await repo.countCabinAdmissions(id, conn);
    if (admissions > 0) {
      throw AppError.conflict(
        `Cabin ${existing.cabinNumber} has ${admissions} admission record${admissions === 1 ? '' : 's'}. To preserve billing and clinical history it cannot be deleted; mark it as maintenance instead.`,
        'CABIN_HAS_HISTORY',
      );
    }
    await repo.deleteCabinRow(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'cabin.deleted',
        resourceType: 'cabin',
        resourceId: id,
        description: `Cabin ${existing.cabinNumber} deleted`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
  });
}
