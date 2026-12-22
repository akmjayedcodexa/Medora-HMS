import { Router } from 'express';
import * as controller from '../controllers/appointmentController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  appointmentStatusSchema,
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  updateAppointmentSchema,
} from '../validators/appointmentValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listAppointmentsQuerySchema), asyncHandler(controller.list));
router.post('/', requireRole('admin', 'staff'), validateBody(createAppointmentSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', requireRole('admin', 'staff'), validateBody(updateAppointmentSchema), asyncHandler(controller.update));
router.patch('/:id/status', validateBody(appointmentStatusSchema), asyncHandler(controller.changeStatus));

export default router;
