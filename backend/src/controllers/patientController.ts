import { Request, Response } from 'express';
import { AppError } from '../utils/AppError';
import * as patientService from '../services/patientService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import { ListPatientsQuery, PatientBodyInput, PatientClinicalSummaryInput } from '../validators/patientValidators';
import { saveProfilePhoto, type UploadedPhotoFile } from '../utils/profilePhoto';
import { discardUncommittedProfilePhoto } from '../utils/profilePhotoCleanup';
import { sendStoredProfilePhoto } from '../utils/photoResponse';

function actor(req: Request): patientService.PatientContext {
  return {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  };
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListPatientsQuery;
  const result = await patientService.listPatients(query, actor(req));
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await patientService.getPatientDetail(parseIdParam(req), undefined, actor(req)));
}

export async function photo(req: Request, res: Response): Promise<void> {
  const photoPath = await patientService.getPatientPhotoReference(parseIdParam(req), actor(req));
  if (!photoPath) throw AppError.notFound('Profile photo');
  sendStoredProfilePhoto(res, 'patient', photoPath);
}

export async function create(req: Request, res: Response): Promise<void> {
  const photoPath = req.file ? await saveProfilePhoto('patient', req.file as UploadedPhotoFile) : null;
  let patient;
  try {
    patient = await patientService.createPatient(req.body as PatientBodyInput, actor(req), photoPath);
  } catch (error) {
    // The service transaction did not commit; safely discard the new orphan upload.
    if (photoPath) await discardUncommittedProfilePhoto('patient', photoPath, 'patient create failure');
    throw error;
  }
  sendCreated(res, patient);
}

export async function update(req: Request, res: Response): Promise<void> {
  const id = parseIdParam(req);
  const newPhotoPath = req.file ? await saveProfilePhoto('patient', req.file as UploadedPhotoFile) : null;
  let patient;
  try {
    patient = await patientService.updatePatient(
      id,
      req.body as PatientBodyInput & { removePhoto?: boolean; expectedClinicalVersion?: number },
      actor(req),
      newPhotoPath,
    );
  } catch (error) {
    // Only pre-commit failures reach here: discarded-time cleanup and response
    // handling inside the service are non-fatal, so the committed photo stays.
    if (newPhotoPath) await discardUncommittedProfilePhoto('patient', newPhotoPath, 'patient update failure');
    throw error;
  }
  sendSuccess(res, patient);
}

export async function updateClinicalSummary(req: Request, res: Response): Promise<void> {
  const patient = await patientService.updatePatientClinicalSummary(
    parseIdParam(req),
    req.body as PatientClinicalSummaryInput,
    actor(req),
  );
  sendSuccess(res, patient);
}

export async function archive(req: Request, res: Response): Promise<void> {
  await patientService.archivePatient(parseIdParam(req), actor(req));
  sendNoContent(res);
}

export async function restore(req: Request, res: Response): Promise<void> {
  const patient = await patientService.restorePatient(parseIdParam(req), actor(req));
  sendSuccess(res, patient);
}
