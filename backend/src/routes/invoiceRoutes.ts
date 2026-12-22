import { Router } from 'express';
import * as controller from '../controllers/invoiceController';
import { authenticate, requireRole } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { asyncHandler } from '../utils/http';
import {
  createInvoiceSchema,
  listInvoicesQuerySchema,
  listPaymentsQuerySchema,
  payInvoiceSchema,
  updateInvoiceSchema,
} from '../validators/invoiceValidators';

const router = Router();
router.use(authenticate, requireRole('admin', 'staff'));

router.get('/', validateQuery(listInvoicesQuerySchema), asyncHandler(controller.list));
router.post('/', validateBody(createInvoiceSchema), asyncHandler(controller.create));

// Static /payments path must be declared before /:id.
router.get('/payments', validateQuery(listPaymentsQuerySchema), asyncHandler(controller.listPayments));

router.get('/:id', asyncHandler(controller.get));
router.put('/:id', validateBody(updateInvoiceSchema), asyncHandler(controller.update));
router.post('/:id/pay', validateBody(payInvoiceSchema), asyncHandler(controller.pay));
router.delete('/:id', asyncHandler(controller.remove));

export default router;
