import { Request, Response } from 'express';
import * as invoiceService from '../services/invoiceService';
import { clientIp } from '../services/auditService';
import { parseIdParam } from '../middleware/validate';
import { buildPageMeta, sendCreated, sendNoContent, sendSuccess } from '../utils/http';
import {
  CreateInvoiceInput,
  ListInvoicesQuery,
  ListPaymentsQuery,
  PayInvoiceInput,
  UpdateInvoiceInput,
} from '../validators/invoiceValidators';

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListInvoicesQuery;
  const result = await invoiceService.listInvoices(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { summary: result.summary }));
}

export async function listPayments(req: Request, res: Response): Promise<void> {
  const query = req.query as unknown as ListPaymentsQuery;
  const result = await invoiceService.listPayments(query);
  sendSuccess(res, result.items, buildPageMeta(result.total, query.page, query.limit, { totalCollected: result.totalCollected }));
}

export async function get(req: Request, res: Response): Promise<void> {
  sendSuccess(res, await invoiceService.getInvoiceDetail(parseIdParam(req)));
}

export async function create(req: Request, res: Response): Promise<void> {
  const invoice = await invoiceService.createInvoice(req.body as CreateInvoiceInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendCreated(res, invoice);
}

export async function update(req: Request, res: Response): Promise<void> {
  const invoice = await invoiceService.updateInvoice(parseIdParam(req), req.body as UpdateInvoiceInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, invoice);
}

export async function pay(req: Request, res: Response): Promise<void> {
  const invoice = await invoiceService.payInvoice(parseIdParam(req), req.body as PayInvoiceInput, {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendSuccess(res, invoice);
}

export async function remove(req: Request, res: Response): Promise<void> {
  await invoiceService.deleteInvoice(parseIdParam(req), {
    userId: req.auth?.id ?? null,
    ipAddress: clientIp(req),
  });
  sendNoContent(res);
}
