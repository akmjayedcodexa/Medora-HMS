import { Request, Response } from 'express';
import * as operationService from '../services/operationService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendSuccess } from '../utils/http';
import { ListOperationsQuery, OperationBodyInput, OperationStatusInput } from '../validators/operationValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListOperationsQuery;
  const result = await operationService.listOperations(query, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await operationService.getOperation(parseIdParam(req), undefined, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const operation = await operationService.createOperation(req.body as OperationBodyInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, operation);
}

export async function update(req: Request, res: Response): Promise<void> {
  const operation = await operationService.updateOperation(parseIdParam(req), req.body as OperationBodyInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, operation);
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const { status } = req.body as OperationStatusInput;
  const operation = await operationService.changeOperationStatus(parseIdParam(req), status, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, operation);
}
