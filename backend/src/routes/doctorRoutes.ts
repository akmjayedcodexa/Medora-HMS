import { Router } from 'express';
import * as controller from '../controllers/doctorController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { doctorPhotoUpload } from '../middleware/upload';
import { asyncHandler } from '../utils/http';
import {
  createDoctorSchema,
  doctorAvailabilitySchema,
  listDoctorsQuerySchema,
  updateDoctorSchema,
} from '../validators/doctorValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listDoctorsQuerySchema), asyncHandler(controller.list));
router.post('/', requireRole('admin', 'staff'), doctorPhotoUpload, validateBody(createDoctorSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', requireRole('admin', 'staff'), doctorPhotoUpload, validateBody(updateDoctorSchema), asyncHandler(controller.update));
router.patch('/:id/availability', validateBody(doctorAvailabilitySchema), asyncHandler(controller.changeAvailability));
router.delete('/:id', requireRole('admin', 'staff'), asyncHandler(controller.archive));
router.patch('/:id/restore', requireRole('admin', 'staff'), asyncHandler(controller.restore));

export default router;
