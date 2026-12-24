import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate, requireRecentAuth } from '../middleware/auth';
import { sensitiveActionLimiter } from '../middleware/rateLimiters';
import { validateBody } from '../middleware/validate';
import { userPhotoUpload } from '../middleware/upload';
import { asyncHandler } from '../utils/http';
import {
  changePasswordSchema,
  emailChangeRequestSchema,
  mfaDisableSchema,
  mfaRecoveryRegenerateSchema,
  profileMfaEnableSchema,
  profileMfaSetupSchema,
  updateProfileSchema,
} from '../validators/authValidators';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(authController.getProfile));
router.put('/', validateBody(updateProfileSchema), asyncHandler(authController.updateProfile));
router.patch('/password', validateBody(changePasswordSchema), asyncHandler(authController.changePassword));
router.post('/email-change', sensitiveActionLimiter, validateBody(emailChangeRequestSchema), asyncHandler(authController.requestOwnEmailChange));
router.post(
  '/mfa/setup',
  sensitiveActionLimiter,
  requireRecentAuth(),
  validateBody(profileMfaSetupSchema),
  asyncHandler(authController.startOwnMfaSetup),
);
router.post(
  '/mfa/enable',
  sensitiveActionLimiter,
  validateBody(profileMfaEnableSchema),
  asyncHandler(authController.enableOwnMfa),
);
router.post(
  '/mfa/disable',
  sensitiveActionLimiter,
  validateBody(mfaDisableSchema),
  asyncHandler(authController.disableOwnMfa),
);
router.post(
  '/mfa/recovery-codes',
  sensitiveActionLimiter,
  validateBody(mfaRecoveryRegenerateSchema),
  asyncHandler(authController.regenerateOwnRecoveryCodes),
);
router.post('/sessions/revoke-all', sensitiveActionLimiter, asyncHandler(authController.revokeOwnSessions));
router.put('/photo', userPhotoUpload, asyncHandler(authController.uploadOwnPhoto));
router.delete('/photo', asyncHandler(authController.removeOwnPhoto));

export default router;
