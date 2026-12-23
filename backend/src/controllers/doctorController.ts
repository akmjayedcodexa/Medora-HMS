import { Request, Response } from 'express';
import * as doctorService from '../services/doctorService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { saveDoctorPhoto } from '../utils/doctorPhoto';
import { discardUncommittedProfilePhoto } from '../utils/profilePhotoCleanup';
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
  let doctor;
  try {
    doctor = await doctorService.createDoctor(req.body as CreateDoctorInput, ctx, photoPath);
  } catch (error) {
    if (photoPath) await discardUncommittedProfilePhoto('doctor', photoPath, 'doctor create failure');
    throw error;
  }
  sendCreated(res, doctor);
}

export async function update(req: Request, res: Response): Promise<void> {
  const id = parseIdParam(req);
  const ctx = { userId: req.auth?.id ?? null, ipAddress: clientIp(req) };
  const newPhotoPath = req.file ? await saveDoctorPhoto(req.file) : null;
  let doctor;
  try {
    doctor = await doctorService.updateDoctor(id, req.body as UpdateDoctorInput, ctx, newPhotoPath);
  } catch (error) {
    if (newPhotoPath) await discardUncommittedProfilePhoto('doctor', newPhotoPath, 'doctor update failure');
    throw error;
  }
  sendSuccess(res, doctor);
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
