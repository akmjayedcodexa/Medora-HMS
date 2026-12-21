import { Router } from 'express';
import * as controller from '../controllers/operationController';
import { authenticate } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  createOperationSchema,
  listOperationsQuerySchema,
  operationStatusSchema,
  updateOperationSchema,
} from '../validators/operationValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listOperationsQuerySchema), asyncHandler(controller.list));
router.post('/', validateBody(createOperationSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updateOperationSchema), asyncHandler(controller.update));
router.patch('/:id/status', validateBody(operationStatusSchema), asyncHandler(controller.changeStatus));

export default router;
