import { Request, Response } from 'express';
import * as cabinService from '../services/cabinService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { CabinStatusInput, CreateCabinInput, ListCabinsQuery, UpdateCabinInput } from '../validators/cabinValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListCabinsQuery;
  const result = await cabinService.listCabins(query, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await cabinService.getCabin(parseIdParam(req), undefined, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const cabin = await cabinService.createCabin(req.body as CreateCabinInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, cabin);
}

export async function update(req: Request, res: Response): Promise<void> {
  const cabin = await cabinService.updateCabin(parseIdParam(req), req.body as UpdateCabinInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, cabin);
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const cabin = await cabinService.changeCabinStatus(parseIdParam(req), req.body as CabinStatusInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, cabin);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await cabinService.deleteCabin(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendNoContent(res);
}
