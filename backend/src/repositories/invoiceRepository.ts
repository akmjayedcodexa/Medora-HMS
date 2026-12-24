import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, executeStatement, pool, queryRows } from '../config/db';
import { escapeLike } from '../utils/http';

export type InvoiceStatus = 'unpaid' | 'paid';
export type InvoiceCategory = 'cabin' | 'operation' | 'additional_service';
export type SourceType = 'manual' | 'admission' | 'operation';
export type PaymentMethod = 'cash' | 'card' | 'bank_transfer' | 'insurance';

export interface InvoiceListRow extends RowDataPacket {
  id: number;
  invoiceNumber: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientPhotoPath: string | null;
  admissionId: number | null;
  admissionCode: string | null;
  status: InvoiceStatus;
  issuedDate: string;
  dueDate: string;
  paidAt: string | null;
  totalAmount: string;
  amountPaid: string;
  balanceDue: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetailRow extends InvoiceListRow {
  patientPhone: string;
  patientEmail: string | null;
  patientAddress: string;
  admittedAt: string | null;
  dischargedAt: string | null;
  cabinNumber: string | null;
  notes: string | null;
  createdBy: number | null;
  createdByName: string | null;
}

export interface InvoiceBaseRow extends RowDataPacket {
  id: number;
  invoiceNumber: string;
  patientId: number;
  admissionId: number | null;
  status: InvoiceStatus;
  issuedDate: string;
  dueDate: string;
  paidAt: string | null;
  notes: string | null;
  createdBy: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItemRow extends RowDataPacket {
  id: number;
  invoiceId: number;
  category: InvoiceCategory;
  description: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  sourceType: SourceType;
  sourceId: number | null;
}

export interface InvoicePaymentRow extends RowDataPacket {
  id: number;
  invoiceId: number;
  amount: string;
  paymentMethod: PaymentMethod;
  reference: string | null;
  receivedBy: number | null;
  receivedByName: string | null;
  paidAt: string;
}

export interface PaymentHistoryRow extends RowDataPacket {
  id: number;
  invoiceId: number;
  invoiceNumber: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  amount: string;
  paymentMethod: PaymentMethod;
  reference: string | null;
  receivedByName: string | null;
  paidAt: string;
}

export interface InvoiceSummary {
  totalInvoices: number;
  totalBilled: string;
  totalCollected: string;
  totalOutstanding: string;
  unpaidCount: number;
  overdueCount: number;
}

const TOTAL_JOIN = `
  LEFT JOIN (SELECT invoice_id, SUM(quantity * unit_price) AS total FROM invoice_items GROUP BY invoice_id) t ON t.invoice_id = inv.id
  LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid FROM invoice_payments GROUP BY invoice_id) pay ON pay.invoice_id = inv.id
`;

const INVOICE_LIST_SELECT = `
  SELECT inv.id, inv.invoice_number AS invoiceNumber,
         inv.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName, p.photo_path AS patientPhotoPath,
         inv.admission_id AS admissionId, a.admission_code AS admissionCode,
         inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt,
         CAST(COALESCE(t.total, 0) AS DECIMAL(12,2)) AS totalAmount,
         CAST(COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS amountPaid,
         CAST(COALESCE(t.total, 0) - COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS balanceDue,
         inv.created_at AS createdAt, inv.updated_at AS updatedAt
  FROM invoices inv
  INNER JOIN patients p ON p.id = inv.patient_id
  LEFT JOIN admissions a ON a.id = inv.admission_id
  ${TOTAL_JOIN}
`;

export async function getInvoiceSummary(db: DbConnection = pool): Promise<InvoiceSummary> {
  const rows = await queryRows<
    RowDataPacket & {
      totalInvoices: number;
      totalBilled: string;
      totalCollected: string;
      totalOutstanding: string;
      unpaidCount: number;
      overdueCount: number;
    }
  >(
    db,
    `SELECT
       COUNT(*) AS totalInvoices,
       CAST(COALESCE(SUM(COALESCE(t.total, 0)), 0) AS DECIMAL(12,2)) AS totalBilled,
       CAST(COALESCE(SUM(COALESCE(pay.paid, 0)), 0) AS DECIMAL(12,2)) AS totalCollected,
       CAST(COALESCE(SUM(CASE WHEN inv.status = 'unpaid' THEN COALESCE(t.total, 0) - COALESCE(pay.paid, 0) ELSE 0 END), 0) AS DECIMAL(12,2)) AS totalOutstanding,
       COALESCE(SUM(inv.status = 'unpaid'), 0) AS unpaidCount,
       COALESCE(SUM(inv.status = 'unpaid' AND inv.due_date < CURDATE()), 0) AS overdueCount
     FROM invoices inv ${TOTAL_JOIN}`,
  );
  const row = rows[0];
  return {
    totalInvoices: Number(row?.totalInvoices ?? 0),
    totalBilled: String(row?.totalBilled ?? '0.00'),
    totalCollected: String(row?.totalCollected ?? '0.00'),
    totalOutstanding: String(row?.totalOutstanding ?? '0.00'),
    unpaidCount: Number(row?.unpaidCount ?? 0),
    overdueCount: Number(row?.overdueCount ?? 0),
  };
}

export interface ListInvoicesFilters {
  search?: string;
  status?: 'unpaid' | 'paid' | 'overdue';
  patientId?: number;
  paymentMethod?: PaymentMethod;
  from?: string;
  to?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

const SORT_COLUMNS: Record<string, string> = {
  invoiceNumber: 'inv.invoice_number',
  issuedDate: 'inv.issued_date',
  dueDate: 'inv.due_date',
  totalAmount: 'totalAmount',
  status: 'inv.status',
  patientName: 'p.full_name',
  createdAt: 'inv.created_at',
};

export async function listInvoices(
  filters: ListInvoicesFilters,
  db: DbConnection = pool,
): Promise<{ rows: InvoiceListRow[]; total: number; summary: InvoiceSummary }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.status === 'overdue') {
    where.push("inv.status = 'unpaid' AND inv.due_date < CURDATE()");
  } else if (filters.status) {
    where.push('inv.status = ?');
    params.push(filters.status);
  }
  if (filters.patientId) {
    where.push('inv.patient_id = ?');
    params.push(filters.patientId);
  }
  if (filters.paymentMethod) {
    where.push('EXISTS (SELECT 1 FROM invoice_payments ip WHERE ip.invoice_id = inv.id AND ip.payment_method = ?)');
    params.push(filters.paymentMethod);
  }
  if (filters.from) {
    where.push('inv.issued_date >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    where.push('inv.issued_date <= ?');
    params.push(filters.to);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(inv.invoice_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR a.admission_code LIKE ?)');
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortColumn = SORT_COLUMNS[filters.sortBy ?? 'issuedDate'] ?? 'inv.issued_date';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<InvoiceListRow>(
    db,
    `${INVOICE_LIST_SELECT} ${whereSql} ORDER BY ${sortColumn} ${direction}, inv.id DESC LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number }>(
    db,
    `SELECT COUNT(*) AS total FROM invoices inv INNER JOIN patients p ON p.id = inv.patient_id LEFT JOIN admissions a ON a.id = inv.admission_id ${whereSql}`,
    params,
  );
  const summary = await getInvoiceSummary(db);
  return { rows, total: Number(countRows[0]?.total ?? 0), summary };
}

export async function findInvoiceDetailById(id: number, db: DbConnection = pool): Promise<InvoiceDetailRow | null> {
  const rows = await queryRows<InvoiceDetailRow>(
    db,
    `SELECT inv.id, inv.invoice_number AS invoiceNumber,
            inv.patient_id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName, p.photo_path AS patientPhotoPath,
            p.phone AS patientPhone, p.email AS patientEmail, p.address AS patientAddress,
            inv.admission_id AS admissionId, a.admission_code AS admissionCode,
            a.admitted_at AS admittedAt, a.discharged_at AS dischargedAt, c.cabin_number AS cabinNumber,
            inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt,
            CAST(COALESCE(t.total, 0) AS DECIMAL(12,2)) AS totalAmount,
            CAST(COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS amountPaid,
            CAST(COALESCE(t.total, 0) - COALESCE(pay.paid, 0) AS DECIMAL(12,2)) AS balanceDue,
            inv.notes, inv.created_by AS createdBy, u.full_name AS createdByName,
            inv.created_at AS createdAt, inv.updated_at AS updatedAt
     FROM invoices inv
     INNER JOIN patients p ON p.id = inv.patient_id
     LEFT JOIN admissions a ON a.id = inv.admission_id
     LEFT JOIN cabins c ON c.id = a.cabin_id
     LEFT JOIN users u ON u.id = inv.created_by
     ${TOTAL_JOIN}
     WHERE inv.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findInvoiceItems(invoiceId: number, db: DbConnection = pool): Promise<InvoiceItemRow[]> {
  return queryRows<InvoiceItemRow>(
    db,
    `SELECT id, invoice_id AS invoiceId, category, description, quantity, unit_price AS unitPrice,
            CAST(quantity * unit_price AS DECIMAL(12,2)) AS lineTotal, source_type AS sourceType, source_id AS sourceId
     FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC`,
    [invoiceId],
  );
}

export async function findInvoicePayments(invoiceId: number, db: DbConnection = pool): Promise<InvoicePaymentRow[]> {
  return queryRows<InvoicePaymentRow>(
    db,
    `SELECT pay.id, pay.invoice_id AS invoiceId, pay.amount, pay.payment_method AS paymentMethod,
            pay.reference, pay.received_by AS receivedBy, u.full_name AS receivedByName, pay.paid_at AS paidAt
     FROM invoice_payments pay LEFT JOIN users u ON u.id = pay.received_by
     WHERE pay.invoice_id = ? ORDER BY pay.paid_at DESC`,
    [invoiceId],
  );
}

export async function findInvoiceBaseById(id: number, db: DbConnection = pool): Promise<InvoiceBaseRow | null> {
  const rows = await queryRows<InvoiceBaseRow>(
    db,
    `SELECT inv.id, inv.invoice_number AS invoiceNumber, inv.patient_id AS patientId, inv.admission_id AS admissionId,
            inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt, inv.notes,
            inv.created_by AS createdBy, inv.created_at AS createdAt, inv.updated_at AS updatedAt
     FROM invoices inv WHERE inv.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findInvoiceBaseForUpdate(id: number, db: DbConnection): Promise<InvoiceBaseRow | null> {
  const rows = await queryRows<InvoiceBaseRow>(
    db,
    `SELECT inv.id, inv.invoice_number AS invoiceNumber, inv.patient_id AS patientId, inv.admission_id AS admissionId,
            inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt, inv.notes,
            inv.created_by AS createdBy, inv.created_at AS createdAt, inv.updated_at AS updatedAt
     FROM invoices inv WHERE inv.id = ? LIMIT 1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findInvoiceByAdmissionId(admissionId: number, db: DbConnection = pool): Promise<InvoiceBaseRow | null> {
  const rows = await queryRows<InvoiceBaseRow>(
    db,
    `SELECT inv.id, inv.invoice_number AS invoiceNumber, inv.patient_id AS patientId, inv.admission_id AS admissionId,
            inv.status, inv.issued_date AS issuedDate, inv.due_date AS dueDate, inv.paid_at AS paidAt, inv.notes,
            inv.created_by AS createdBy, inv.created_at AS createdAt, inv.updated_at AS updatedAt
     FROM invoices inv WHERE inv.admission_id = ? LIMIT 1`,
    [admissionId],
  );
  return rows[0] ?? null;
}

export interface NewInvoiceItem {
  category: InvoiceCategory;
  description: string;
  quantity: number;
  unitPrice: string;
  sourceType: SourceType;
  sourceId?: number | null;
}

export async function insertInvoice(
  data: {
    invoiceNumber: string;
    patientId: number;
    admissionId: number | null;
    issuedDate: string;
    dueDate: string;
    notes: string | null;
    createdBy: number | null;
  },
  db: DbConnection,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO invoices (invoice_number, patient_id, admission_id, status, issued_date, due_date, notes, created_by)
     VALUES (?, ?, ?, 'unpaid', ?, ?, ?, ?)`,
    [data.invoiceNumber, data.patientId, data.admissionId, data.issuedDate, data.dueDate, data.notes, data.createdBy],
  );
  return result.insertId;
}

export async function insertInvoiceItems(invoiceId: number, items: NewInvoiceItem[], db: DbConnection): Promise<void> {
  for (const item of items) {
    await executeStatement(
      db,
      `INSERT INTO invoice_items (invoice_id, category, description, quantity, unit_price, source_type, source_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [invoiceId, item.category, item.description, item.quantity, item.unitPrice, item.sourceType, item.sourceId ?? null],
    );
  }
}

export async function deleteInvoiceItems(invoiceId: number, db: DbConnection): Promise<void> {
  await executeStatement(db, 'DELETE FROM invoice_items WHERE invoice_id = ?', [invoiceId]);
}

export async function updateInvoiceHeaderRow(
  id: number,
  data: { dueDate: string; notes: string | null },
  db: DbConnection,
): Promise<void> {
  await executeStatement(db, 'UPDATE invoices SET due_date = ?, notes = ? WHERE id = ?', [data.dueDate, data.notes, id]);
}

export async function getInvoiceTotalAmount(invoiceId: number, db: DbConnection): Promise<string> {
  const rows = await queryRows<RowDataPacket & { total: string }>(
    db,
    'SELECT CAST(COALESCE(SUM(quantity * unit_price), 0) AS DECIMAL(12,2)) AS total FROM invoice_items WHERE invoice_id = ?',
    [invoiceId],
  );
  return String(rows[0]?.total ?? '0.00');
}

export async function insertPayment(
  data: { invoiceId: number; amount: string; paymentMethod: PaymentMethod; reference: string | null; receivedBy: number | null },
  db: DbConnection,
): Promise<number> {
  const result = await executeStatement(
    db,
    `INSERT INTO invoice_payments (invoice_id, amount, payment_method, reference, received_by, paid_at)
     VALUES (?, ?, ?, ?, ?, NOW())`,
    [data.invoiceId, data.amount, data.paymentMethod, data.reference, data.receivedBy],
  );
  return result.insertId;
}

export async function markInvoicePaid(id: number, db: DbConnection): Promise<void> {
  await executeStatement(db, "UPDATE invoices SET status = 'paid', paid_at = NOW() WHERE id = ?", [id]);
}

export async function deleteInvoiceRow(id: number, db: DbConnection): Promise<void> {
  await executeStatement(db, 'DELETE FROM invoices WHERE id = ?', [id]);
}

export interface ListPaymentsFilters {
  search?: string;
  method?: PaymentMethod;
  sortOrder?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export async function listPayments(
  filters: ListPaymentsFilters,
  db: DbConnection = pool,
): Promise<{ rows: PaymentHistoryRow[]; total: number; totalCollected: string }> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filters.method) {
    where.push('pay.payment_method = ?');
    params.push(filters.method);
  }
  if (filters.search) {
    const like = `%${escapeLike(filters.search)}%`;
    where.push('(inv.invoice_number LIKE ? OR p.full_name LIKE ? OR p.patient_code LIKE ? OR pay.reference LIKE ?)');
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const rows = await queryRows<PaymentHistoryRow>(
    db,
    `SELECT pay.id, pay.invoice_id AS invoiceId, inv.invoice_number AS invoiceNumber,
            p.id AS patientId, p.patient_code AS patientCode, p.full_name AS patientName,
            pay.amount, pay.payment_method AS paymentMethod, pay.reference, u.full_name AS receivedByName, pay.paid_at AS paidAt
     FROM invoice_payments pay
     INNER JOIN invoices inv ON inv.id = pay.invoice_id
     INNER JOIN patients p ON p.id = inv.patient_id
     LEFT JOIN users u ON u.id = pay.received_by
     ${whereSql}
     ORDER BY pay.paid_at ${direction}, pay.id DESC
     LIMIT ? OFFSET ?`,
    [...params, filters.limit, filters.offset],
  );
  const countRows = await queryRows<RowDataPacket & { total: number; totalCollected: string }>(
    db,
    `SELECT COUNT(*) AS total, CAST(COALESCE(SUM(pay.amount), 0) AS DECIMAL(12,2)) AS totalCollected
     FROM invoice_payments pay
     INNER JOIN invoices inv ON inv.id = pay.invoice_id
     INNER JOIN patients p ON p.id = inv.patient_id
     ${whereSql}`,
    params,
  );
  return {
    rows,
    total: Number(countRows[0]?.total ?? 0),
    totalCollected: String(countRows[0]?.totalCollected ?? '0.00'),
  };
}
