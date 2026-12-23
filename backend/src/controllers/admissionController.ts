import { Request, Response } from 'express';
import * as admissionService from '../services/admissionService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendSuccess } from '../utils/http';
import { CreateAdmissionInput, DischargeInput, ListAdmissionsQuery } from '../validators/admissionValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListAdmissionsQuery;
  const result = await admissionService.listAdmissions(query, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await admissionService.getAdmission(parseIdParam(req), undefined, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const admission = await admissionService.admitPatient(req.body as CreateAdmissionInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    ipAddress: clientIp(req),
  });
  sendCreated(res, admission);
}

export async function discharge(req: Request, res: Response): Promise<void> {
  const admission = await admissionService.dischargePatient(parseIdParam(req), req.body as DischargeInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, admission);
}
