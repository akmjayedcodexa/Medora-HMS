import { Router } from 'express';
import * as controller from '../controllers/dashboardController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { dashboardQuerySchema } from '../validators/dashboardValidators';

const router = Router();
router.use(authenticate);

router.get('/', requireRole('admin', 'staff'), validateQuery(dashboardQuerySchema), asyncHandler(controller.getDashboard));
router.get('/doctor', requireRole('doctor'), asyncHandler(controller.getDoctorDashboard));

export default router;
