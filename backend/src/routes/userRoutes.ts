import { Router } from 'express';
import * as controller from '../controllers/userController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { createUserSchema, listUsersQuerySchema, updateUserSchema } from '../validators/userValidators';

const router = Router();

// All user administration endpoints are restricted to system administrators.
router.use(authenticate, requireRole('admin'));

router.get('/', validateQuery(listUsersQuerySchema), asyncHandler(controller.list));
router.post('/', validateBody(createUserSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updateUserSchema), asyncHandler(controller.update));
router.post('/:id/approve', asyncHandler(controller.approve));
router.post('/:id/reject', asyncHandler(controller.reject));
router.post('/:id/block', asyncHandler(controller.block));
router.post('/:id/unblock', asyncHandler(controller.unblock));

export default router;
