import * as repo from '../repositories/activityLogRepository';
import { ListActivityQuery } from '../validators/activityValidators';

export async function listActivityLogs(query: ListActivityQuery) {
  const [result, facets] = await Promise.all([
    repo.listActivityLogs({
      search: query.search,
      action: query.action,
      resourceType: query.resourceType,
      userId: query.userId,
      from: query.from,
      to: query.to,
      limit: query.limit,
      offset: (query.page - 1) * query.limit,
    }),
    repo.findAuditFacets(),
  ]);
  return { items: result.rows, total: result.total, facets };
}
