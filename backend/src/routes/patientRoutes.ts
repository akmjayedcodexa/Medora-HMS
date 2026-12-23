import { Router } from 'express';
import * as controller from '../controllers/patientController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { patientPhotoUpload } from '../middleware/upload';
import {
  createPatientSchema,
  listPatientsQuerySchema,
  updatePatientClinicalSummarySchema,
  updatePatientSchema,
} from '../validators/patientValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listPatientsQuerySchema), asyncHandler(controller.list));
router.get('/:id/photo', asyncHandler(controller.photo));
router.post('/', requireRole('admin', 'staff'), patientPhotoUpload, validateBody(createPatientSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', requireRole('admin', 'staff'), patientPhotoUpload, validateBody(updatePatientSchema), asyncHandler(controller.update));
router.patch(
  '/:id/clinical-summary',
  requireRole('admin', 'doctor'),
  validateBody(updatePatientClinicalSummarySchema),
  asyncHandler(controller.updateClinicalSummary),
);
router.delete('/:id', requireRole('admin', 'staff'), asyncHandler(controller.archive));
router.patch('/:id/restore', requireRole('admin', 'staff'), asyncHandler(controller.restore));

export default router;
