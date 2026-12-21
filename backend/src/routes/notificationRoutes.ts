import { Router } from 'express';
import * as controller from '../controllers/notificationController';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(controller.list));
router.post('/read-all', asyncHandler(controller.markAllRead));
router.patch('/:id/read', asyncHandler(controller.markRead));

export default router;
