import { Router } from 'express';
import * as controller from '../controllers/admissionController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  createAdmissionSchema,
  dischargeSchema,
  listAdmissionsQuerySchema,
} from '../validators/admissionValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listAdmissionsQuerySchema), asyncHandler(controller.list));
router.post('/', requireRole('admin', 'staff'), validateBody(createAdmissionSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.post('/:id/discharge', requireRole('admin', 'staff'), validateBody(dischargeSchema), asyncHandler(controller.discharge));

export default router;
