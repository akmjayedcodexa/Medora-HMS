import { Router } from 'express';
import * as authController from '../controllers/authController';
import { authenticate } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { userPhotoUpload } from '../middleware/upload';
import { asyncHandler } from '../utils/http';
import { changePasswordSchema, updateProfileSchema } from '../validators/authValidators';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(authController.getProfile));
router.put('/', validateBody(updateProfileSchema), asyncHandler(authController.updateProfile));
router.patch('/password', validateBody(changePasswordSchema), asyncHandler(authController.changePassword));
router.put('/photo', userPhotoUpload, asyncHandler(authController.uploadOwnPhoto));
router.delete('/photo', asyncHandler(authController.removeOwnPhoto));

export default router;
