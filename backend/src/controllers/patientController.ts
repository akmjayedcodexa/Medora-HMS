import { Request, Response } from 'express';
import * as patientService from '../services/patientService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { ListPatientsQuery, PatientBodyInput } from '../validators/patientValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListPatientsQuery;
  const result = await patientService.listPatients(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await patientService.getPatientDetail(parseIdParam(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const patient = await patientService.createPatient(req.body as PatientBodyInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, patient);
}

export async function update(req: Request, res: Response): Promise<void> {
  const patient = await patientService.updatePatient(parseIdParam(req), req.body as PatientBodyInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, patient);
}

export async function archive(req: Request, res: Response): Promise<void> {
  await patientService.archivePatient(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendNoContent(res);
}

export async function restore(req: Request, res: Response): Promise<void> {
  const patient = await patientService.restorePatient(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, patient);
}
