import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate } from '../middleware/auth';
import { requireTrustedClient } from '../middleware/csrf';
import { loginLimiter, registerLimiter } from '../middleware/rateLimiters';
import { validateBody } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/authValidators';

const router = Router();

router.post('/register', registerLimiter, validateBody(registerSchema), asyncHandler(authController.register));
router.post('/login', loginLimiter, validateBody(loginSchema), asyncHandler(authController.login));
router.post('/refresh', requireTrustedClient, asyncHandler(authController.refresh));
router.post('/logout', requireTrustedClient, asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));

export { changePasswordSchema, updateProfileSchema };
export default router;
