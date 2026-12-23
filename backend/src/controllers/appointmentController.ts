import { Request, Response } from 'express';
import * as appointmentService from '../services/appointmentService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendSuccess } from '../utils/http';
import {
  AppointmentBodyInput,
  AppointmentStatusInput,
  ListAppointmentsQuery,
} from '../validators/appointmentValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListAppointmentsQuery;
  const result = await appointmentService.listAppointments(query, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null });
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await appointmentService.getAppointment(parseIdParam(req), undefined, { role: req.auth?.role, doctorId: req.auth?.doctorId ?? null }));
}

export async function create(req: Request, res: Response): Promise<void> {
  const appointment = await appointmentService.createAppointment(req.body as AppointmentBodyInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, appointment);
}

export async function update(req: Request, res: Response): Promise<void> {
  const appointment = await appointmentService.updateAppointment(parseIdParam(req), req.body as AppointmentBodyInput, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, appointment);
}

export async function changeStatus(req: Request, res: Response): Promise<void> {
  const { status } = req.body as AppointmentStatusInput;
  const appointment = await appointmentService.changeAppointmentStatus(parseIdParam(req), status, {
    userId: req.auth?.id ?? null,
    role: req.auth?.role,
    doctorId: req.auth?.doctorId ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, appointment);
}
