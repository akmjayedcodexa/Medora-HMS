import { Router } from 'express';
import * as controller from '../controllers/searchController';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../utils/http';

const router = Router();
router.use(authenticate);
router.get('/', asyncHandler(controller.search));

export default router;
