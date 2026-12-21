import { Router } from 'express';
import * as controller from '../controllers/dashboardController';
import { authenticate } from '../middleware/auth';
import { validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { dashboardQuerySchema } from '../validators/dashboardValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(dashboardQuerySchema), asyncHandler(controller.getDashboard));

export default router;
