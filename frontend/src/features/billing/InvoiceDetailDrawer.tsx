import { Box, Button, Divider, Skeleton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { CreditCard, Pencil, Printer, Trash2 } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { StatusChip } from '../../components/common/StatusChip';
import { DetailItem } from '../../components/common/DetailItem';
import { ErrorState } from '../../components/common/States';
import { invoicesApi } from '../../services/billing';
import type { InvoiceDetail } from '../../types';
import { billableStayDays, categoryLabel, formatDate, formatDateTime, isOverdue, paymentMethodLabel } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

interface Props {
  invoiceId: number | null;
  open: boolean;
  onClose: () => void;
  onEdit: (invoice: InvoiceDetail) => void;
  onPay: (invoice: InvoiceDetail) => void;
  onDelete: (invoice: InvoiceDetail) => void;
}

export function InvoiceDetailDrawer({ invoiceId, open, onClose, onEdit, onPay, onDelete }: Props) {
  const query = useQuery({
    queryKey: ['invoice', invoiceId],
    queryFn: () => invoicesApi.get(invoiceId as number),
    enabled: open && Boolean(invoiceId),
  });
  const invoice = query.data;

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      title={invoice?.invoiceNumber ?? 'Invoice details'}
      subtitle={invoice ? `${invoice.patientName} · ${invoice.patientCode}` : 'Loading invoice…'}
      width={700}
      footer={
        invoice ? (
          <>
            <Button color="inherit" onClick={onClose}>
              Close
            </Button>
            {invoice.status === 'unpaid' ? (
              <>
                <Button variant="outlined" color="error" startIcon={<Trash2 size={14} />} onClick={() => onDelete(invoice)}>
                  Delete
                </Button>
                <Button variant="outlined" startIcon={<Pencil size={14} />} onClick={() => onEdit(invoice)}>
                  Edit invoice
                </Button>
                <Button component={RouterLink} to={`/billing/${invoice.id}/print`} variant="outlined" startIcon={<Printer size={15} />}>
                  Print invoice
                </Button>
                <Button variant="contained" startIcon={<CreditCard size={15} />} onClick={() => onPay(invoice)}>
                  Mark as paid
                </Button>
              </>
            ) : (
              <Button component={RouterLink} to={`/billing/${invoice.id}/print`} variant="contained" startIcon={<Printer size={15} />}>
                Print receipt
              </Button>
            )}
          </>
        ) : (
          <Button color="inherit" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {query.isError ? (
        <ErrorState title="Invoice could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} compact />
      ) : query.isLoading || !invoice ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Skeleton variant="rounded" height={64} />
          <Skeleton variant="rounded" height={96} />
          <Skeleton variant="rounded" height={180} />
        </Box>
      ) : (
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 2.5 }}>
            {isOverdue(invoice.dueDate, invoice.status) ? <StatusChip status="overdue" /> : <StatusChip status={invoice.status} />}
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Issued {formatDate(invoice.issuedDate, 'd MMM yyyy')} · Due {formatDate(invoice.dueDate, 'd MMM yyyy')}
              {invoice.paidAt ? ` · Paid ${formatDateTime(invoice.paidAt)}` : ''}
            </Typography>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.5, mb: 2.75 }}>
            <Box sx={{ p: 2, borderRadius: '11px', border: '1px solid', borderColor: 'divider', backgroundColor: '#FBFCFE' }}>
              <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.62rem', display: 'block', mb: 1 }}>
                Billed to
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{invoice.patientName}</Typography>
              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'block', mt: 0.2 }}>{invoice.patientCode}</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.9, lineHeight: 1.55 }}>
                {invoice.patientAddress}
                <br />
                {invoice.patientPhone}
                {invoice.patientEmail ? ` · ${invoice.patientEmail}` : ''}
              </Typography>
            </Box>
            <Box sx={{ p: 2, borderRadius: '11px', border: '1px solid', borderColor: 'divider', backgroundColor: '#FBFCFE' }}>
              <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.62rem', display: 'block', mb: 1 }}>
                Invoice & stay
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.4 }}>
                <DetailItem label="Invoice no." span={2}><span className="mono">{invoice.invoiceNumber}</span></DetailItem>
                <DetailItem label="Issued by">{invoice.createdByName || 'System'}</DetailItem>
                {invoice.admissionId ? (
                  <>
                    <DetailItem label="Admission"><span className="mono">{invoice.admissionCode}</span></DetailItem>
                    <DetailItem label="Cabin">{invoice.cabinNumber || '—'}</DetailItem>
                    <DetailItem label="Stay">
                      {formatDate(invoice.admittedAt, 'd MMM')} → {formatDate(invoice.dischargedAt, 'd MMM yyyy')}
                      {invoice.admittedAt && invoice.dischargedAt ? ` · ${billableStayDays(invoice.admittedAt, invoice.dischargedAt)} days` : ''}
                    </DetailItem>
                  </>
                ) : (
                  <DetailItem label="Type">Outpatient / manual invoice</DetailItem>
                )}
              </Box>
            </Box>
          </Box>

          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.1 }}>
            Itemised charges
          </Typography>
          <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '11px', mb: 2.5 }}>
            <Table size="small" aria-label="Invoice line items">
              <TableHead>
                <TableRow>
                  <TableCell sx={{ width: 132 }}>Category</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell align="right" sx={{ width: 60 }}>Qty</TableCell>
                  <TableCell align="right" sx={{ width: 108 }}>Unit price</TableCell>
                  <TableCell align="right" sx={{ width: 112 }}>Amount</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {invoice.items.map((item) => (
                  <TableRow key={item.id} hover={false}>
                    <TableCell>
                      <Box component="span" sx={{ display: 'inline-flex', px: 0.85, py: 0.45, borderRadius: '6px', backgroundColor: item.category === 'cabin' ? '#EEF3F8' : item.category === 'operation' ? '#EFF6FF' : '#F1F5F9', color: item.category === 'operation' ? '#1D4ED8' : item.category === 'cabin' ? '#16324F' : '#475569', fontSize: 11, fontWeight: 700, lineHeight: 1.3 }}>
                        {categoryLabel(item.category)}
                      </Box>
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8125rem' }}>{item.description}</TableCell>
                    <TableCell align="right" className="mono">{item.quantity}</TableCell>
                    <TableCell align="right" className="mono">{formatMoney(item.unitPrice)}</TableCell>
                    <TableCell align="right" className="mono" sx={{ fontWeight: 600 }}>{formatMoney(item.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2.5 }}>
            <Box sx={{ width: { xs: '100%', sm: 310 }, border: '1px solid', borderColor: 'divider', borderRadius: '11px', p: 2, backgroundColor: '#FBFCFE' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.55 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>Subtotal</Typography>
                <Typography variant="body2" className="mono">{formatMoney(invoice.totalAmount)}</Typography>
              </Box>
              <Divider sx={{ my: 1 }} />
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', py: 0.35 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>Total</Typography>
                <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.1rem' }}>{formatMoney(invoice.totalAmount)}</Typography>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.55 }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>Amount paid</Typography>
                <Typography variant="body2" className="mono" sx={{ color: 'success.dark', fontWeight: 600 }}>{formatMoney(invoice.amountPaid)}</Typography>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', pt: 1, mt: 0.5, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>Balance due</Typography>
                <Typography className="mono" sx={{ fontWeight: 800, fontSize: '1rem', color: Number(invoice.balanceDue) > 0 ? 'warning.dark' : 'success.dark' }}>{formatMoney(invoice.balanceDue)}</Typography>
              </Box>
            </Box>
          </Box>

          {invoice.notes && (
            <Box sx={{ p: 1.85, borderRadius: '10px', backgroundColor: '#F8FAFC', border: '1px solid', borderColor: 'divider', mb: 2.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.07em', fontSize: '0.63rem', display: 'block', mb: 0.45 }}>
                Notes
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6 }}>{invoice.notes}</Typography>
            </Box>
          )}

          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.1 }}>
            Payment history
          </Typography>
          {invoice.payments.length === 0 ? (
            <Box sx={{ p: 2, borderRadius: '10px', border: '1px dashed', borderColor: 'borderStrong', textAlign: 'center' }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>No payments recorded yet. This invoice is unpaid.</Typography>
            </Box>
          ) : (
            <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '11px', overflow: 'hidden' }}>
              {invoice.payments.map((payment, index) => (
                <Box key={payment.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.35, borderBottom: index === invoice.payments.length - 1 ? 'none' : '1px solid', borderColor: 'divider' }}>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{paymentMethodLabel(payment.paymentMethod)}{payment.reference ? ` · ${payment.reference}` : ''}</Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {formatDateTime(payment.paidAt)} · Received by {payment.receivedByName || 'System'}
                    </Typography>
                  </Box>
                  <Typography variant="body2" className="mono" sx={{ fontWeight: 700, color: 'success.dark' }}>+{formatMoney(payment.amount)}</Typography>
                </Box>
              ))}
            </Box>
          )}
        </Box>
      )}
    </SideDrawer>
  );
}
