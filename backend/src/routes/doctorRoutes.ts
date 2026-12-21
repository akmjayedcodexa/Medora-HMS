import { Router } from 'express';
import * as controller from '../controllers/doctorController';
import { authenticate } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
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
router.post('/', validateBody(createDoctorSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updateDoctorSchema), asyncHandler(controller.update));
router.patch('/:id/availability', validateBody(doctorAvailabilitySchema), asyncHandler(controller.changeAvailability));
router.delete('/:id', asyncHandler(controller.archive));
router.patch('/:id/restore', asyncHandler(controller.restore));

export default router;
