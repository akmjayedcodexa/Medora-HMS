import { Request, Response } from 'express';
import * as departmentService from '../services/departmentService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { DepartmentBodyInput } from '../validators/departmentValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const { search } = req.query as unknown as { search?: string };
  sendSuccess(res, await departmentService.listDepartments(search));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await departmentService.getDepartment(parseIdParam(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const department = await departmentService.createDepartment(req.body as DepartmentBodyInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, department);
}

export async function update(req: Request, res: Response): Promise<void> {
  const department = await departmentService.updateDepartment(parseIdParam(req), req.body as DepartmentBodyInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, department);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await departmentService.deleteDepartment(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendNoContent(res);
}
