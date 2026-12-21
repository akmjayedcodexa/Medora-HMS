import { Request, Response } from 'express';
import * as dashboardService from '../services/dashboardService';
import { sendSuccess } from '../utils/http';
import { DashboardQuery } from '../validators/dashboardValidators';

export async function getDashboard(req: Request, res: Response): Promise<void> {
  const data = await dashboardService.getDashboard(req.query as unknown as DashboardQuery);
  sendSuccess(res, data);
}
