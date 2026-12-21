import { Request, Response } from 'express';
import * as doctorService from '../services/doctorService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import {
  CreateDoctorInput,
  DoctorAvailabilityInput,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from '../validators/doctorValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListDoctorsQuery;
  const result = await doctorService.listDoctors(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await doctorService.getDoctor(parseIdParam(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const doctor = await doctorService.createDoctor(req.body as CreateDoctorInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, doctor);
}

export async function update(req: Request, res: Response): Promise<void> {
  const doctor = await doctorService.updateDoctor(parseIdParam(req), req.body as UpdateDoctorInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, doctor);
}

export async function changeAvailability(req: Request, res: Response): Promise<void> {
  const doctor = await doctorService.changeDoctorAvailability(parseIdParam(req), req.body as DoctorAvailabilityInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, doctor);
}

export async function archive(req: Request, res: Response): Promise<void> {
  await doctorService.archiveDoctor(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendNoContent(res);
}

export async function restore(req: Request, res: Response): Promise<void> {
  const doctor = await doctorService.restoreDoctor(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, doctor);
}
