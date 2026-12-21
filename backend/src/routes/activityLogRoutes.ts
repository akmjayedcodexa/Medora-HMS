import { Router } from 'express';
import * as controller from '../controllers/activityLogController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { listActivityQuerySchema } from '../validators/activityValidators';

const router = Router();

// Audit logs are visible to system administrators only.
router.use(authenticate, requireRole('admin'));
router.get('/', validateQuery(listActivityQuerySchema), asyncHandler(controller.list));

export default router;
