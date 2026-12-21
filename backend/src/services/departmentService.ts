import { pool, withTransaction } from '../config/db';
import * as repo from '../repositories/departmentRepository';
import { AppError } from '../utils/AppError';
import { audit } from './auditService';
import { DepartmentBodyInput } from '../validators/departmentValidators';

interface Context {
  userId: number | null;
  ipAddress?: string | null;
}

export async function listDepartments(search?: string) {
  return repo.listDepartments(search);
}

export async function getDepartment(id: number) {
  const department = await repo.findDepartmentById(id);
  if (!department) throw AppError.notFound('Department');
  return department;
}

export async function createDepartment(input: DepartmentBodyInput, ctx: Context) {
  const data = {
    name: input.name,
    code: input.code,
    description: input.description ?? null,
    location: input.location ?? null,
    phone: input.phone ?? null,
  };
  return withTransaction(async (conn) => {
    const conflict = await repo.findDepartmentConflict(data.name, data.code, undefined, conn);
    if (conflict) {
      if (conflict.name === data.name) {
        throw AppError.conflict('A department with this name already exists.', 'DEPARTMENT_NAME_IN_USE');
      }
      throw AppError.conflict('A department with this code already exists.', 'DEPARTMENT_CODE_IN_USE');
    }
    const id = await repo.insertDepartment(data, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'department.created',
        resourceType: 'department',
        resourceId: id,
        description: `Department ${data.name} (${data.code}) created`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const created = await repo.findDepartmentById(id, conn);
    if (!created) throw AppError.notFound('Department');
    return created;
  });
}

export async function updateDepartment(id: number, input: DepartmentBodyInput, ctx: Context) {
  const data = {
    name: input.name,
    code: input.code,
    description: input.description ?? null,
    location: input.location ?? null,
    phone: input.phone ?? null,
  };
  return withTransaction(async (conn) => {
    const existing = await repo.findDepartmentById(id, conn);
    if (!existing) throw AppError.notFound('Department');
    const conflict = await repo.findDepartmentConflict(data.name, data.code, id, conn);
    if (conflict) {
      if (conflict.name === data.name) {
        throw AppError.conflict('A department with this name already exists.', 'DEPARTMENT_NAME_IN_USE');
      }
      throw AppError.conflict('A department with this code already exists.', 'DEPARTMENT_CODE_IN_USE');
    }
    await repo.updateDepartmentRow(id, data, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'department.updated',
        resourceType: 'department',
        resourceId: id,
        description: `Department ${data.name} (${data.code}) updated`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    const updated = await repo.findDepartmentById(id, conn);
    if (!updated) throw AppError.notFound('Department');
    return updated;
  });
}

export async function deleteDepartment(id: number, ctx: Context): Promise<void> {
  await withTransaction(async (conn) => {
    const existing = await repo.findDepartmentById(id, conn);
    if (!existing) throw AppError.notFound('Department');
    const refs = await repo.countDepartmentReferences(id, conn);
    if (refs.doctors > 0 || refs.appointments > 0) {
      const parts: string[] = [];
      if (refs.doctors > 0) parts.push(`${refs.doctors} doctor record${refs.doctors === 1 ? '' : 's'}`);
      if (refs.appointments > 0) parts.push(`${refs.appointments} appointment record${refs.appointments === 1 ? '' : 's'}`);
      throw AppError.conflict(
        `This department cannot be deleted because it is referenced by ${parts.join(' and ')}. Reassign those records first.`,
        'DEPARTMENT_IN_USE',
      );
    }
    await repo.deleteDepartmentRow(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'department.deleted',
        resourceType: 'department',
        resourceId: id,
        description: `Department ${existing.name} (${existing.code}) deleted`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
  });
}

export async function departmentExists(id: number, db = pool): Promise<boolean> {
  const rows = await repo.findDepartmentById(id, db);
  return Boolean(rows);
}
