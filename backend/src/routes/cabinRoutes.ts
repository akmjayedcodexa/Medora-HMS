import { Router } from 'express';
import * as controller from '../controllers/cabinController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  cabinStatusSchema,
  createCabinSchema,
  listCabinsQuerySchema,
  updateCabinSchema,
} from '../validators/cabinValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listCabinsQuerySchema), asyncHandler(controller.list));
router.post('/', requireRole('admin', 'staff'), validateBody(createCabinSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', requireRole('admin', 'staff'), validateBody(updateCabinSchema), asyncHandler(controller.update));
router.patch('/:id/status', requireRole('admin', 'staff'), validateBody(cabinStatusSchema), asyncHandler(controller.changeStatus));
router.delete('/:id', requireRole('admin', 'staff'), asyncHandler(controller.remove));

export default router;
