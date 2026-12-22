import { Request, Response } from 'express';
import * as dashboardService from '../services/dashboardService';
import { sendSuccess } from '../utils/http';
import { AppError } from '../utils/AppError';
import { DashboardQuery } from '../validators/dashboardValidators';

export async function getDashboard(req: Request, res: Response): Promise<void> {
  const data = await dashboardService.getDashboard(req.query as unknown as DashboardQuery);
  sendSuccess(res, data);
}

export async function getDoctorDashboard(req: Request, res: Response): Promise<void> {
  if (req.auth?.role !== 'doctor' || !req.auth.doctorId) {
    throw AppError.forbidden('Only linked Doctor accounts can access the doctor workspace.', 'DOCTOR_REQUIRED');
  }
  sendSuccess(res, await dashboardService.getDoctorDashboard(req.auth.doctorId));
}
