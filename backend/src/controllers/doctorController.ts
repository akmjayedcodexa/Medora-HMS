import { Request, Response } from 'express';
import * as doctorService from '../services/doctorService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { deleteManagedDoctorPhoto, saveDoctorPhoto } from '../utils/doctorPhoto';
import {
  CreateDoctorInput,
  DoctorAvailabilityInput,
  ListDoctorsQuery,
  UpdateDoctorInput,
} from '../validators/doctorValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListDoctorsQuery;
  const result = await doctorService.listDoctors(query, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await doctorService.getDoctor(parseIdParam(req), undefined, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const ctx = { userId: req.auth?.id ?? null, ipAddress: clientIp(req) };
  // The multipart parser leaves file bytes in memory until Zod validation has passed.
  const photoPath = req.file ? await saveDoctorPhoto(req.file) : null;
  try {
    const doctor = await doctorService.createDoctor(req.body as CreateDoctorInput, ctx, photoPath);
    sendCreated(res, doctor);
  } catch (error) {
    if (photoPath) await deleteManagedDoctorPhoto(photoPath).catch(() => undefined);
    throw error;
  }
}

export async function update(req: Request, res: Response): Promise<void> {
  const id = parseIdParam(req);
  const ctx = { userId: req.auth?.id ?? null, ipAddress: clientIp(req) };
  const newPhotoPath = req.file ? await saveDoctorPhoto(req.file) : null;
  try {
    const doctor = await doctorService.updateDoctor(id, req.body as UpdateDoctorInput, ctx, newPhotoPath);
    sendSuccess(res, doctor);
  } catch (error) {
    if (newPhotoPath) await deleteManagedDoctorPhoto(newPhotoPath).catch(() => undefined);
    throw error;
  }
}

export async function changeAvailability(req: Request, res: Response): Promise<void> {
  const doctor = await doctorService.changeDoctorAvailability(parseIdParam(req), req.body as DoctorAvailabilityInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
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
