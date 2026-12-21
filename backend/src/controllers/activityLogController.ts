import { Request, Response } from 'express';
import * as activityService from '../services/activityLogService';
import { buildPageMeta, sendSuccess } from '../utils/http';
import { ListActivityQuery } from '../validators/activityValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListActivityQuery;
  const result = await activityService.listActivityLogs(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { facets: result.facets }));
}
