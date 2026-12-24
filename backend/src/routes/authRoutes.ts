import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate, authenticatePasswordChange, authenticateRestricted } from '../middleware/auth';
import { requireTrustedClient } from '../middleware/csrf';
import {
  emailChangeLimiter,
  loginAccountLimiter,
  loginLimiter,
  mfaLimiter,
  passwordRecoveryLimiter,
  passwordResetLimiter,
  refreshLimiter,
  registerLimiter,
  sensitiveActionLimiter,
} from '../middleware/rateLimiters';
import { validateBody } from '../middleware/validate';
import { env } from '../config/env';
import { asyncHandler } from '../utils/http';
import {
  changePasswordSchema,
  changeRequiredPasswordSchema,
  confirmEmailChangeSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaEnableSchema,
  mfaVerifySchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from '../validators/authValidators';

const router = Router();

router.get('/config', asyncHandler(authController.getAuthConfig));
if (env.demoCredentialsEnabled) {
  router.get('/dev/demo-accounts', asyncHandler(authController.getDevDemoAccounts));
}
router.post('/register', registerLimiter, validateBody(registerSchema), asyncHandler(authController.register));
router.post('/login', loginLimiter, loginAccountLimiter, validateBody(loginSchema), asyncHandler(authController.login));
router.post('/mfa/verify', mfaLimiter, authenticateRestricted('mfa_login'), validateBody(mfaVerifySchema), asyncHandler(authController.verifyMfa));
router.post('/mfa/enrollment/start', mfaLimiter, authenticateRestricted('mfa_enrollment'), asyncHandler(authController.startMfaEnrollment));
router.post(
  '/mfa/enrollment/complete',
  mfaLimiter,
  authenticateRestricted('mfa_enrollment'),
  validateBody(mfaEnableSchema),
  asyncHandler(authController.completeMfaEnrollment),
);
router.post(
  '/change-required-password',
  sensitiveActionLimiter,
  authenticatePasswordChange,
  validateBody(changeRequiredPasswordSchema),
  asyncHandler(authController.changeRequiredPassword),
);
router.post('/confirm-email-change', emailChangeLimiter, validateBody(confirmEmailChangeSchema), asyncHandler(authController.confirmEmailChange));
router.post('/forgot-password', passwordRecoveryLimiter, validateBody(forgotPasswordSchema), asyncHandler(authController.forgotPassword));
router.post('/reset-password', passwordResetLimiter, validateBody(resetPasswordSchema), asyncHandler(authController.resetPassword));
router.post('/refresh', refreshLimiter, requireTrustedClient, asyncHandler(authController.refresh));
router.post('/logout', requireTrustedClient, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));

export { changePasswordSchema, updateProfileSchema };
export default router;
