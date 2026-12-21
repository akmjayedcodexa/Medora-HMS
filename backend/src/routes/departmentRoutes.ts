import { Router } from 'express';
import * as controller from '../controllers/departmentController';
import { authenticate } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { departmentBodySchema, listDepartmentsQuerySchema } from '../validators/departmentValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listDepartmentsQuerySchema), asyncHandler(controller.list));
router.get('/:id', asyncHandler(controller.get));
router.post('/', validateBody(departmentBodySchema), asyncHandler(controller.create));
router.put('/:id', validateBody(departmentBodySchema), asyncHandler(controller.update));
router.delete('/:id', asyncHandler(controller.remove));

export default router;
