import { Router } from 'express';
import * as controller from '../controllers/consultationController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  amendConsultationSchema,
  createConsultationSchema,
  listConsultationsQuerySchema,
  updateConsultationSchema,
} from '../validators/consultationValidators';

const router = Router();
router.use(authenticate);

// Clinical notes are restricted to administrators (read-only) and doctors (scoped to authorized patients).
router.get('/', requireRole('admin', 'doctor'), validateQuery(listConsultationsQuerySchema), asyncHandler(controller.list));
router.get('/:id', requireRole('admin', 'doctor'), asyncHandler(controller.get));
router.post('/', requireRole('doctor'), validateBody(createConsultationSchema), asyncHandler(controller.create));
router.put('/:id', requireRole('doctor'), validateBody(updateConsultationSchema), asyncHandler(controller.update));
router.post('/:id/finalize', requireRole('doctor'), asyncHandler(controller.finalize));
router.post('/:id/amend', requireRole('doctor'), validateBody(amendConsultationSchema), asyncHandler(controller.amend));

export default router;
