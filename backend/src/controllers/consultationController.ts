import { Request, Response } from 'express';
import * as consultationService from '../services/consultationService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendSuccess } from '../utils/http';
import {
  AmendConsultationInput,
  CreateConsultationInput,
  ListConsultationsQuery,
  UpdateConsultationInput,
} from '../validators/consultationValidators';

function actor(req: Request): consultationService.ConsultationActor {
  return {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  };
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListConsultationsQuery;
  const result = await consultationService.listConsultations(query, actor(req));
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await consultationService.getConsultation(parseIdParam(req), actor(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  sendCreated(res, await consultationService.createConsultation(req.body as CreateConsultationInput, actor(req)));
}

export async function update(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await consultationService.updateDraftConsultation(parseIdParam(req), req.body as UpdateConsultationInput, actor(req)));
}

export async function finalize(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await consultationService.finalizeConsultation(parseIdParam(req), actor(req)));
}

export async function amend(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await consultationService.amendConsultation(parseIdParam(req), req.body as AmendConsultationInput, actor(req)));
}
