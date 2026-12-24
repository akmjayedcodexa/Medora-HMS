import { Router } from 'express';
import * as controller from '../controllers/userController';
import { authenticate, requireRecentAuth, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { userPhotoUpload } from '../middleware/upload';
import { createUserSchema, listUsersQuerySchema, updateUserSchemaWithPhoto } from '../validators/userValidators';
import { currentPasswordConfirmationSchema, emailChangeRequestSchema } from '../validators/authValidators';
import { sensitiveActionLimiter } from '../middleware/rateLimiters';

const router = Router();

// Profile photos: administrators may view any staff photo; signed-in users may view their own.
router.get('/:id/photo', authenticate, asyncHandler(controller.photo));

// All other user administration endpoints are restricted to system administrators.
router.use(authenticate, requireRole('admin'));

router.get('/', validateQuery(listUsersQuerySchema), asyncHandler(controller.list));
router.post('/', userPhotoUpload, validateBody(createUserSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', userPhotoUpload, validateBody(updateUserSchemaWithPhoto), asyncHandler(controller.update));
router.post('/:id/approve', asyncHandler(controller.approve));
router.post('/:id/reject', asyncHandler(controller.reject));
router.post('/:id/block', asyncHandler(controller.block));
router.post('/:id/unblock', asyncHandler(controller.unblock));
router.post('/:id/email', sensitiveActionLimiter, validateBody(emailChangeRequestSchema), asyncHandler(controller.changeEmail));
router.post('/:id/revoke-sessions', sensitiveActionLimiter, asyncHandler(controller.revokeSessions));
router.post(
  '/:id/reset-password',
  sensitiveActionLimiter,
  requireRecentAuth(),
  validateBody(currentPasswordConfirmationSchema),
  asyncHandler(controller.resetPassword),
);
router.post(
  '/:id/mfa/reset',
  sensitiveActionLimiter,
  requireRecentAuth(),
  validateBody(currentPasswordConfirmationSchema),
  asyncHandler(controller.resetMfa),
);

export default router;
