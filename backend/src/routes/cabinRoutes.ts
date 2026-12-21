import { Router } from 'express';
import * as controller from '../controllers/cabinController';
import { authenticate } from '../middleware/auth';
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
router.post('/', validateBody(createCabinSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updateCabinSchema), asyncHandler(controller.update));
router.patch('/:id/status', validateBody(cabinStatusSchema), asyncHandler(controller.changeStatus));
router.delete('/:id', asyncHandler(controller.remove));

export default router;
