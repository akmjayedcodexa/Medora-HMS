import { DbConnection, pool, withTransaction } from '../config/db';
import * as invoiceRepo from '../repositories/invoiceRepository';
import { InvoiceCategory, NewInvoiceItem, PaymentMethod, SourceType } from '../repositories/invoiceRepository';
import { findAdmissionBaseForUpdate, findAdmissionById } from '../repositories/admissionRepository';
import { findBillableOperationsForPatient } from '../repositories/operationRepository';
import { findPatientForUpdate } from '../repositories/patientRepository';
import { AppError } from '../utils/AppError';
import { generateBusinessCode } from '../utils/codes';
import { centsToMoney, moneyToCents, normalizeMoney, MAX_MONEY_CENTS } from '../utils/money';
import { calculateCabinChargeDays, stayDateRange, todayISO } from '../utils/schedule';
import { audit } from './auditService';
import { notifyOthers } from './notificationService';
import {
  CreateInvoiceInput,
  InvoiceItemInput,
  ListInvoicesQuery,
  ListPaymentsQuery,
  PayInvoiceInput,
  UpdateInvoiceInput,
} from '../validators/invoiceValidators';

interface Context {
  userId: number | null;
  ipAddress?: string | null;
}

interface PreparedCharge extends NewInvoiceItem {
  lineTotalCents: bigint;
}

const CABIN_TYPE_LABEL: Record<string, string> = { general: 'General', vip: 'VIP', icu: 'ICU' };
const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'cash',
  card: 'card',
  bank_transfer: 'bank transfer',
  insurance: 'insurance',
};

/** Convert validated manual lines into exact-cent charges and enforce DECIMAL(12,2) bounds. */
function prepareManualCharges(items: InvoiceItemInput[]): PreparedCharge[] {
  return items.map((item) => {
    const unitPrice = normalizeMoney(item.unitPrice);
    const lineTotalCents = moneyToCents(unitPrice) * BigInt(item.quantity);
    if (lineTotalCents > MAX_MONEY_CENTS) {
      throw AppError.unprocessable(`Charge "${item.description}" exceeds the maximum supported amount.`, [
        { field: 'items', message: 'Reduce the quantity or unit price.' },
      ]);
    }
    return {
      category: item.category as InvoiceCategory,
      description: item.description,
      quantity: item.quantity,
      unitPrice,
      sourceType: 'manual' as SourceType,
      sourceId: null,
      lineTotalCents,
    };
  });
}

function assertPositiveTotal(charges: PreparedCharge[]): { totalCents: bigint; total: string } {
  if (charges.length === 0) {
    throw AppError.unprocessable('Add at least one charge line to issue an invoice.', [
      { field: 'items', message: 'At least one charge line is required.' },
    ]);
  }
  const totalCents = charges.reduce((sum, charge) => sum + charge.lineTotalCents, 0n);
  if (totalCents > MAX_MONEY_CENTS) {
    throw AppError.unprocessable('The invoice total exceeds the maximum supported amount.', [
      { field: 'items', message: 'Reduce the invoice total.' },
    ]);
  }
  if (totalCents <= 0n) {
    throw AppError.unprocessable('The invoice total must be greater than zero.', [
      { field: 'items', message: 'At least one charge line must have a positive value.' },
    ]);
  }
  return { totalCents, total: centsToMoney(totalCents) };
}

function toNewInvoiceItems(charges: PreparedCharge[]): NewInvoiceItem[] {
  return charges.map(({ lineTotalCents: _lineTotalCents, ...item }) => item);
}

export async function listInvoices(query: ListInvoicesQuery) {
  const result = await invoiceRepo.listInvoices({
    search: query.search,
    status: query.status,
    patientId: query.patientId,
    paymentMethod: query.paymentMethod,
    from: query.from,
    to: query.to,
    sortBy: query.sortBy,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows, total: result.total, summary: result.summary };
}

export async function listPayments(query: ListPaymentsQuery) {
  const result = await invoiceRepo.listPayments({
    search: query.search,
    method: query.method,
    sortOrder: query.sortOrder,
    limit: query.limit,
    offset: (query.page - 1) * query.limit,
  });
  return { items: result.rows, total: result.total, totalCollected: result.totalCollected };
}

export async function getInvoiceDetail(id: number, db: DbConnection = pool) {
  const header = await invoiceRepo.findInvoiceDetailById(id, db);
  if (!header) throw AppError.notFound('Invoice');
  const [items, payments] = await Promise.all([
    invoiceRepo.findInvoiceItems(id, db),
    invoiceRepo.findInvoicePayments(id, db),
  ]);
  return { ...header, items, payments };
}

/**
 * Create an invoice. Optional automatic charges are derived from the linked
 * discharged admission: cabin charges use the inclusive calendar-day rule
 * (at least one day), and operation charges include completed operations
 * performed during the stay. One invoice per admission is enforced by both a
 * row lock and a UNIQUE constraint.
 */
export async function createInvoice(input: CreateInvoiceInput, ctx: Context) {
  const today = todayISO();
  if (input.dueDate < today) {
    throw AppError.unprocessable('Due date cannot be earlier than today.', [
      { field: 'dueDate', message: 'Choose today or a later due date.' },
    ]);
  }

  return withTransaction(async (conn) => {
    // Lock the patient row so invoicing serialises with archive/restore.
    const patient = await findPatientForUpdate(input.patientId, conn);
    if (!patient) {
      throw AppError.unprocessable('The selected patient does not exist.', [{ field: 'patientId', message: 'Select an existing patient.' }]);
    }
    if (patient.status === 'archived') {
      throw AppError.conflict(`${patient.fullName} is archived. Restore the patient before issuing a new invoice.`, 'PATIENT_ARCHIVED');
    }

    const charges: PreparedCharge[] = [];

    if (input.admissionId) {
      // Serialise invoice generation for this admission.
      const admissionBase = await findAdmissionBaseForUpdate(input.admissionId, conn);
      if (!admissionBase) {
        throw AppError.unprocessable('The selected admission does not exist.', [
          { field: 'admissionId', message: 'Select an existing admission.' },
        ]);
      }
      if (admissionBase.patientId !== patient.id) {
        throw AppError.unprocessable('The selected admission does not belong to this patient.', [
          { field: 'admissionId', message: 'Choose an admission belonging to the selected patient.' },
        ]);
      }
      if (admissionBase.status !== 'discharged') {
        throw AppError.conflict(
          'Cabin and stay charges can only be invoiced after the patient has been discharged.',
          'ADMISSION_NOT_DISCHARGED',
        );
      }
      const existing = await invoiceRepo.findInvoiceByAdmissionId(admissionBase.id, conn);
      if (existing) {
        throw AppError.conflict(
          `Admission ${admissionBase.admissionCode} has already been invoiced (${existing.invoiceNumber}).`,
          'ADMISSION_ALREADY_INVOICED',
        );
      }
      const admission = await findAdmissionById(admissionBase.id, conn);
      if (!admission) throw AppError.notFound('Admission');

      if (input.includeCabinCharge) {
        const days = calculateCabinChargeDays(admission.admittedAt, admission.dischargedAt);
        const unitPrice = normalizeMoney(admission.dailyRate);
        const lineTotalCents = moneyToCents(unitPrice) * BigInt(days);
        if (lineTotalCents > MAX_MONEY_CENTS) {
          throw AppError.unprocessable('The calculated cabin charge exceeds the maximum supported amount.', [
            { field: 'admissionId', message: 'Review the cabin daily rate.' },
          ]);
        }
        charges.push({
          category: 'cabin',
          description: `Cabin ${admission.cabinNumber} (${CABIN_TYPE_LABEL[admission.cabinType] ?? admission.cabinType}) — ${days} day${days === 1 ? '' : 's'} × ${unitPrice}/day`,
          quantity: days,
          unitPrice,
          sourceType: 'admission',
          sourceId: admission.id,
          lineTotalCents,
        });
      }

      if (input.includeOperationCharges) {
        const { startDate, endDate } = stayDateRange(admission.admittedAt, admission.dischargedAt);
        const operations = await findBillableOperationsForPatient(patient.id, startDate, endDate, conn);
        for (const operation of operations) {
          const unitPrice = normalizeMoney(operation.cost);
          charges.push({
            category: 'operation',
            description: `Operation — ${operation.operationName} (${operation.operationCode})`,
            quantity: 1,
            unitPrice,
            sourceType: 'operation',
            sourceId: operation.id,
            lineTotalCents: moneyToCents(unitPrice),
          });
        }
      }
    }

    charges.push(...prepareManualCharges(input.items));
    const { total } = assertPositiveTotal(charges);
    const invoiceNumber = generateBusinessCode('INV', 3);
    const invoiceId = await invoiceRepo.insertInvoice(
      {
        invoiceNumber,
        patientId: patient.id,
        admissionId: input.admissionId ?? null,
        issuedDate: today,
        dueDate: input.dueDate,
        notes: input.notes ?? null,
        createdBy: ctx.userId,
      },
      conn,
    );
    await invoiceRepo.insertInvoiceItems(invoiceId, toNewInvoiceItems(charges), conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'invoice.created',
        resourceType: 'invoice',
        resourceId: invoiceId,
        description: `Invoice ${invoiceNumber} issued to ${patient.fullName} for ${total} (${charges.length} charge line${charges.length === 1 ? '' : 's'})`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'invoice_created',
        title: 'Invoice issued',
        message: `Invoice ${invoiceNumber} for ${total} was issued to ${patient.fullName}.`,
        link: `/billing?invoice=${invoiceId}`,
        excludeUserId: ctx.userId,
        resourceType: 'invoice',
        resourceId: invoiceId,
        patientId: patient.id,
      },
      conn,
    );
    return getInvoiceDetail(invoiceId, conn);
  });
}

/** Edit an unpaid invoice's due date, notes and charge lines (replaces items). */
export async function updateInvoice(id: number, input: UpdateInvoiceInput, ctx: Context) {
  const charges = prepareManualCharges(input.items);
  assertPositiveTotal(charges);

  return withTransaction(async (conn) => {
    const locked = await invoiceRepo.findInvoiceBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Invoice');
    if (locked.status === 'paid') {
      throw AppError.conflict('Paid invoices are final and cannot be edited.', 'INVOICE_PAID_NOT_EDITABLE');
    }
    if (input.dueDate < locked.issuedDate) {
      throw AppError.unprocessable(`Due date cannot be earlier than the issue date (${locked.issuedDate}).`, [
        { field: 'dueDate', message: `Choose ${locked.issuedDate} or later.` },
      ]);
    }
    await invoiceRepo.updateInvoiceHeaderRow(id, { dueDate: input.dueDate, notes: input.notes ?? null }, conn);
    await invoiceRepo.deleteInvoiceItems(id, conn);
    await invoiceRepo.insertInvoiceItems(
      id,
      charges.map(({ lineTotalCents: _lineTotalCents, ...item }) => item),
      conn,
    );
    await audit(
      {
        userId: ctx.userId,
        action: 'invoice.updated',
        resourceType: 'invoice',
        resourceId: id,
        description: `Unpaid invoice ${locked.invoiceNumber} updated (${charges.length} charge line${charges.length === 1 ? '' : 's'})`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    return getInvoiceDetail(id, conn);
  });
}

/** Mark an invoice paid in full and append a payment record (append-only history). */
export async function payInvoice(id: number, input: PayInvoiceInput, ctx: Context) {
  return withTransaction(async (conn) => {
    const locked = await invoiceRepo.findInvoiceBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Invoice');
    if (locked.status === 'paid') {
      throw AppError.conflict(`Invoice ${locked.invoiceNumber} has already been paid.`, 'INVOICE_ALREADY_PAID');
    }
    const total = await invoiceRepo.getInvoiceTotalAmount(id, conn);
    if (moneyToCents(normalizeMoney(total)) <= 0n) {
      throw AppError.unprocessable('An invoice with a zero total cannot be paid.', [
        { field: 'items', message: 'Edit the invoice charges before recording payment.' },
      ]);
    }
    await invoiceRepo.insertPayment(
      {
        invoiceId: id,
        amount: total,
        paymentMethod: input.paymentMethod,
        reference: input.reference ?? null,
        receivedBy: ctx.userId,
      },
      conn,
    );
    await invoiceRepo.markInvoicePaid(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'invoice.paid',
        resourceType: 'invoice',
        resourceId: id,
        description: `Invoice ${locked.invoiceNumber} paid in full (${total}) via ${PAYMENT_LABEL[input.paymentMethod]}`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
    await notifyOthers(
      {
        type: 'invoice_paid',
        title: 'Payment received',
        message: `Invoice ${locked.invoiceNumber} was paid in full (${total}, ${PAYMENT_LABEL[input.paymentMethod]}).`,
        link: `/billing?invoice=${id}`,
        excludeUserId: ctx.userId,
        resourceType: 'invoice',
        resourceId: id,
        patientId: locked.patientId,
      },
      conn,
    );
    return getInvoiceDetail(id, conn);
  });
}

/** Only unpaid invoices without payments can be deleted. Paid history is immutable. */
export async function deleteInvoice(id: number, ctx: Context): Promise<void> {
  await withTransaction(async (conn) => {
    const locked = await invoiceRepo.findInvoiceBaseForUpdate(id, conn);
    if (!locked) throw AppError.notFound('Invoice');
    if (locked.status === 'paid') {
      throw AppError.conflict('Paid invoices are financial records and cannot be deleted.', 'INVOICE_PAID_CANNOT_DELETE');
    }
    await invoiceRepo.deleteInvoiceRow(id, conn);
    await audit(
      {
        userId: ctx.userId,
        action: 'invoice.deleted',
        resourceType: 'invoice',
        resourceId: id,
        description: `Unpaid invoice ${locked.invoiceNumber} deleted`,
        ipAddress: ctx.ipAddress ?? null,
      },
      conn,
    );
  });
}
