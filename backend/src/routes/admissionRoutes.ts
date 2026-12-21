import { Router } from 'express';
import * as controller from '../controllers/admissionController';
import { authenticate } from '../middleware/auth';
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
router.post('/', validateBody(createAdmissionSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.post('/:id/discharge', validateBody(dischargeSchema), asyncHandler(controller.discharge));

export default router;
