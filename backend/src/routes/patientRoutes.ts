import { Router } from 'express';
import * as controller from '../controllers/patientController';
import { authenticate } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import { createPatientSchema, listPatientsQuerySchema, updatePatientSchema } from '../validators/patientValidators';

const router = Router();
router.use(authenticate);

router.get('/', validateQuery(listPatientsQuerySchema), asyncHandler(controller.list));
router.post('/', validateBody(createPatientSchema), asyncHandler(controller.create));
router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updatePatientSchema), asyncHandler(controller.update));
router.delete('/:id', asyncHandler(controller.archive));
router.patch('/:id/restore', asyncHandler(controller.restore));

export default router;
