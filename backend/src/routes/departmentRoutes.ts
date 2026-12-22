import { Router } from 'express';
import * as controller from '../controllers/departmentController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { departmentBodySchema, listDepartmentsQuerySchema } from '../validators/departmentValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listDepartmentsQuerySchema), asyncHandler(controller.list));
router.get('/:id', asyncHandler(controller.get));
router.post('/', requireRole('admin', 'staff'), validateBody(departmentBodySchema), asyncHandler(controller.create));
router.put('/:id', requireRole('admin', 'staff'), validateBody(departmentBodySchema), asyncHandler(controller.update));
router.delete('/:id', requireRole('admin', 'staff'), asyncHandler(controller.remove));

export default router;
