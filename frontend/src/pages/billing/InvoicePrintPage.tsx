import { Box, Button, CircularProgress, Divider, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import { ArrowLeft, Printer } from 'lucide-react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MedoraMark } from '../../components/brand/MedoraBrand';
import { StatusChip } from '../../components/common/StatusChip';
import { useDocumentTitle } from '../../hooks';
import { invoicesApi } from '../../services/billing';
import { billableStayDays, categoryLabel, formatDate, formatDateTime, isOverdue, paymentMethodLabel } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

/** Clean, printable A4 invoice sheet. The toolbar is hidden by print styles. */
export default function InvoicePrintPage() {
  const { id } = useParams();
  const invoiceId = Number(id);
  const validId = Number.isInteger(invoiceId) && invoiceId > 0;
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['invoice', invoiceId], queryFn: () => invoicesApi.get(invoiceId), enabled: validId });
  useDocumentTitle(query.data ? `${query.data.invoiceNumber} · Print` : 'Print invoice');

  if (!validId || query.isError) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3, backgroundColor: '#EEF2F7' }}>
        <Box sx={{ textAlign: 'center', maxWidth: 420 }}>
          <Typography variant="h5" sx={{ mb: 1 }}>Invoice could not be printed</Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5 }}>
            {validId ? getErrorMessage(query.error) : 'The invoice reference is not valid.'}
          </Typography>
          <Button variant="contained" onClick={() => navigate('/billing')}>Back to billing</Button>
        </Box>
      </Box>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', backgroundColor: '#EEF2F7' }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  const invoice = query.data;
  const overdue = isOverdue(invoice.dueDate, invoice.status);

  return (
    <Box sx={{ minHeight: '100vh', backgroundColor: '#EEF2F7', pb: { xs: 3, print: 0 } }}>
      <Box
        className="no-print"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
          px: { xs: 2, sm: 4 },
          py: 1.5,
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Button component={RouterLink} to="/billing" color="inherit" startIcon={<ArrowLeft size={15} />} size="small">
          Back to billing
        </Button>
        <Typography variant="caption" sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'block' } }}>
          A4 print layout · use your browser’s print dialog or save as PDF
        </Typography>
        <Button variant="contained" startIcon={<Printer size={15} />} onClick={() => window.print()} size="small">
          Print invoice
        </Button>
      </Box>

      <Box
        className="print-sheet"
        sx={{
          position: 'relative',
          maxWidth: 860,
          mx: 'auto',
          mt: { xs: 2.5, sm: 4, print: 0 },
          backgroundColor: '#FFFFFF',
          borderRadius: { xs: '12px', print: 0 },
          border: '1px solid',
          borderColor: 'divider',
          boxShadow: '0 14px 40px rgba(16, 24, 40, 0.10)',
          px: { xs: 2.5, sm: 5.5 },
          py: { xs: 3, sm: 4.5 },
          color: '#162337',
          '@media print': { px: 0, py: 0 },
        }}
      >
        {/* Letterhead */}
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 3, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <MedoraMark size={46} />
            <Box>
              <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 19, letterSpacing: '-0.02em', lineHeight: 1.2 }}>
                Medora General Hospital
              </Typography>
              <Typography sx={{ fontSize: 11.5, color: '#64748B', lineHeight: 1.55, mt: 0.25 }}>
                128 Harbour Medical Park, Jianye District, Nanjing 210019, China
                <br />
                +86 25 5550 1000 · billing@medorageneral.example
              </Typography>
            </Box>
          </Box>
          <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
            <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 27, letterSpacing: '-0.03em', lineHeight: 1, color: '#16324F' }}>
              INVOICE
            </Typography>
            <Typography className="mono" sx={{ fontSize: 13, fontWeight: 700, mt: 0.85 }}>{invoice.invoiceNumber}</Typography>
            <Box sx={{ mt: 0.85, display: 'flex', justifyContent: { xs: 'flex-start', sm: 'flex-end' } }}>
              {overdue ? <StatusChip status="overdue" /> : <StatusChip status={invoice.status} />}
            </Box>
          </Box>
        </Box>

        <Divider sx={{ my: 3 }} />

        {/* Parties & meta */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.2fr 1fr' }, gap: 3 }}>
          <Box>
            <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748B', mb: 0.9 }}>
              Billed to
            </Typography>
            <Typography sx={{ fontSize: 14.5, fontWeight: 700 }}>{invoice.patientName}</Typography>
            <Typography className="mono" sx={{ fontSize: 11.5, color: '#64748B', mt: 0.2 }}>{invoice.patientCode}</Typography>
            <Typography sx={{ fontSize: 12, color: '#475569', lineHeight: 1.65, mt: 0.85 }}>
              {invoice.patientAddress}
              <br />
              {invoice.patientPhone}
              {invoice.patientEmail ? ` · ${invoice.patientEmail}` : ''}
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 20px', alignContent: 'start' }}>
            {[
              { label: 'Issue date', value: formatDate(invoice.issuedDate, 'd MMM yyyy') },
              { label: 'Due date', value: formatDate(invoice.dueDate, 'd MMM yyyy'), emphasize: overdue },
              { label: 'Paid on', value: invoice.paidAt ? formatDateTime(invoice.paidAt, 'd MMM yyyy, HH:mm') : '—' },
              { label: 'Issued by', value: invoice.createdByName || 'Medora HMS' },
              ...(invoice.admissionId
                ? [
                    { label: 'Admission', value: invoice.admissionCode || '—' },
                    {
                      label: 'Stay',
                      value: `${formatDate(invoice.admittedAt, 'd MMM')} – ${formatDate(invoice.dischargedAt, 'd MMM yyyy')}${invoice.admittedAt && invoice.dischargedAt ? ` (${billableStayDays(invoice.admittedAt, invoice.dischargedAt)} days)` : ''}`,
                    },
                    { label: 'Cabin', value: invoice.cabinNumber || '—' },
                  ]
                : [{ label: 'Invoice type', value: 'Outpatient / manual' }]),
            ].map((item) => (
              <Box key={item.label}>
                <Typography sx={{ fontSize: 9.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#64748B' }}>{item.label}</Typography>
                <Typography sx={{ fontSize: 12, fontWeight: 500, mt: 0.25, color: item.emphasize ? '#B91C1C' : '#162337' }}>{item.value}</Typography>
              </Box>
            ))}
          </Box>
        </Box>

        {/* Line items */}
        <TableContainer sx={{ mt: 3.25, border: '1px solid #E2E8F0', borderRadius: '8px', '@media print': { borderColor: '#CBD5E1' } }}>
          <Table size="small" sx={{ '& td, & th': { fontSize: 11.5, px: 1.5, py: 0.95, '@media print': { py: '6px' } } }}>
            <TableHead>
              <TableRow sx={{ '& th': { backgroundColor: '#F1F5F9 !important', color: '#475569', fontSize: 9.5, letterSpacing: '0.08em', py: 1.1 } }}>
                <TableCell>Category</TableCell>
                <TableCell>Description</TableCell>
                <TableCell align="right">Qty</TableCell>
                <TableCell align="right">Unit price</TableCell>
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {invoice.items.map((item) => (
                <TableRow key={item.id} sx={{ '&:hover': { backgroundColor: 'transparent' }, '& td': { borderColor: '#EDF1F6' } }}>
                  <TableCell sx={{ whiteSpace: 'nowrap', color: '#475569', fontWeight: 600 }}>{categoryLabel(item.category)}</TableCell>
                  <TableCell>{item.description}</TableCell>
                  <TableCell align="right" className="mono">{item.quantity}</TableCell>
                  <TableCell align="right" className="mono">{formatMoney(item.unitPrice)}</TableCell>
                  <TableCell align="right" className="mono" sx={{ fontWeight: 600 }}>{formatMoney(item.lineTotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Totals & payment history */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 300px' }, gap: 3, mt: 2.75, alignItems: 'start' }}>
          <Box>
            <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748B', mb: 0.9 }}>
              Payment history
            </Typography>
            {invoice.payments.length === 0 ? (
              <Typography sx={{ fontSize: 12, color: '#64748B', lineHeight: 1.6 }}>
                No payment has been recorded. Please settle {formatMoney(invoice.balanceDue)} by {formatDate(invoice.dueDate, 'd MMMM yyyy')}.
              </Typography>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.8 }}>
                {invoice.payments.map((payment) => (
                  <Box key={payment.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, fontSize: 11.5, borderBottom: '1px dashed #E2E8F0', pb: 0.65 }}>
                    <Box>
                      <strong>{paymentMethodLabel(payment.paymentMethod)}</strong>
                      {payment.reference ? ` · ${payment.reference}` : ''}
                      <Box component="span" sx={{ display: 'block', color: '#64748B', fontSize: 10.5 }}>
                        {formatDateTime(payment.paidAt, 'd MMM yyyy, HH:mm')} · received by {payment.receivedByName || 'System'}
                      </Box>
                    </Box>
                    <Box className="mono" sx={{ fontWeight: 700, whiteSpace: 'nowrap', color: '#15803D' }}>+{formatMoney(payment.amount)}</Box>
                  </Box>
                ))}
              </Box>
            )}
            {invoice.notes && (
              <Box sx={{ mt: 2 }}>
                <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: '#64748B', mb: 0.5 }}>
                  Notes
                </Typography>
                <Typography sx={{ fontSize: 11.5, color: '#475569', lineHeight: 1.6 }}>{invoice.notes}</Typography>
              </Box>
            )}
          </Box>

          <Box sx={{ p: 2, borderRadius: '9px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.8, fontSize: 12 }}>
              <span style={{ color: '#64748B' }}>Subtotal</span>
              <span className="mono">{formatMoney(invoice.totalAmount)}</span>
            </Box>
            <Divider sx={{ my: 1 }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 0.9 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Total</span>
              <span className="mono" style={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 18 }}>{formatMoney(invoice.totalAmount)}</span>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.65, fontSize: 12 }}>
              <span style={{ color: '#64748B' }}>Amount paid</span>
              <span className="mono" style={{ color: '#15803D', fontWeight: 600 }}>{formatMoney(invoice.amountPaid)}</span>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 1, borderTop: '1px solid #CBD5E1' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>Balance due</span>
              <span className="mono" style={{ fontWeight: 800, fontSize: 15, color: Number(invoice.balanceDue) > 0 ? '#B45309' : '#15803D' }}>{formatMoney(invoice.balanceDue)}</span>
            </Box>
          </Box>
        </Box>

        <Divider sx={{ my: 3 }} />
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 10.5, color: '#64748B', lineHeight: 1.6 }}>
            Thank you for choosing Medora General Hospital. Please quote invoice <strong>{invoice.invoiceNumber}</strong> with any payment.
          </Typography>
          <Typography sx={{ fontSize: 10, color: '#94A3B8', textAlign: { xs: 'left', sm: 'right' }, lineHeight: 1.6 }}>
            Computer-generated invoice · Medora HMS
            <br />
            No signature required
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
