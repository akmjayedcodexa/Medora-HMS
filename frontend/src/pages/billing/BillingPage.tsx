import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Skeleton,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  AlertTriangle,
  CreditCard,
  Eye,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { DetailItem } from '../../components/common/DetailItem';
import { InvoiceFormDrawer } from '../../features/billing/InvoiceFormDrawer';
import { InvoiceDetailDrawer } from '../../features/billing/InvoiceDetailDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { invoicesApi } from '../../services/billing';
import type { Invoice, InvoiceDetail, PaymentMethod } from '../../types';
import { formatDate, formatDateTime, isOverdue, paymentMethodLabel } from '../../utils/format';
import { centsToMoney, formatMoney, moneyToCents } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

type BillingTab = 'invoices' | 'payments';
type InvoiceSortField = 'invoiceNumber' | 'patientName' | 'issuedDate' | 'dueDate' | 'totalAmount' | 'status';

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'insurance', label: 'Insurance' },
];

function PayInvoiceDialog({
  invoice,
  loading,
  onConfirm,
  onClose,
}: {
  invoice: Invoice | InvoiceDetail | null;
  loading: boolean;
  onConfirm: (method: PaymentMethod, reference: string | null) => void;
  onClose: () => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>('card');
  const [reference, setReference] = useState('');

  useEffect(() => {
    if (invoice) {
      setMethod('card');
      setReference('');
    }
  }, [invoice]);

  if (!invoice) return null;

  return (
    <Dialog open={Boolean(invoice)} onClose={loading ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="pay-dialog-title">
      <DialogTitle id="pay-dialog-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.15 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: '6px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F6F4', color: '#0B7C72', flexShrink: 0 }}>
          <CreditCard size={17} />
        </Box>
        Record payment
      </DialogTitle>
      <DialogContent>
        <Box sx={{ p: 2, borderRadius: '6px', backgroundColor: '#16324F', color: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 2.25 }}>
          <Box>
            <Typography variant="caption" sx={{ color: 'rgba(226,232,240,0.68)', display: 'block' }}>
              {invoice.invoiceNumber} · {invoice.patientName}
            </Typography>
            <Typography variant="caption" sx={{ color: '#5EEAD4', display: 'block', mt: 0.2 }}>
              Full balance due
            </Typography>
          </Box>
          <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.35rem', whiteSpace: 'nowrap' }}>
            {formatMoney(invoice.balanceDue)}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <TextField select label="Payment method" value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
            {paymentMethods.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Reference"
            placeholder="e.g. card slip, transfer or claim number"
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            inputProps={{ maxLength: 80 }}
            helperText="Optional — stored in the append-only payment history."
          />
        </Box>
        <Alert severity="info" sx={{ mt: 2 }}>
          This records a full payment of the outstanding balance, marks the invoice paid and makes it read-only.
        </Alert>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => onConfirm(method, reference.trim() || null)} disabled={loading} startIcon={loading ? <CircularProgress size={14} color="inherit" /> : <CreditCard size={15} />}>
          {loading ? 'Recording…' : `Record ${formatMoney(invoice.balanceDue)}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function BillingPage() {
  useDocumentTitle('Billing & invoices');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<BillingTab>('invoices');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<InvoiceSortField>('issuedDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [paymentsPage, setPaymentsPage] = useState(0);
  const [paymentsLimit, setPaymentsLimit] = useState(10);
  const [paymentSearchInput, setPaymentSearchInput] = useState('');
  const paymentSearch = useDebouncedValue(paymentSearchInput, 300);
  const [methodFilter, setMethodFilter] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | InvoiceDetail | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceDetail | null>(null);

  const invoiceParams = {
    search: search || undefined,
    status: statusFilter || undefined,
    from: from || undefined,
    to: to || undefined,
    page: page + 1,
    limit,
    sortBy,
    sortOrder,
  };

  const invoicesQuery = useQuery({
    queryKey: ['invoices', invoiceParams],
    queryFn: () => invoicesApi.list(invoiceParams),
    placeholderData: keepPreviousData,
  });

  const summaryQuery = useQuery({
    queryKey: ['invoices', 'summary'],
    queryFn: () => invoicesApi.list({ page: 1, limit: 1 }),
    staleTime: 15_000,
  });
  const summary = summaryQuery.data?.meta.summary ?? invoicesQuery.data?.meta.summary;

  const paymentParams = {
    search: paymentSearch || undefined,
    method: methodFilter || undefined,
    page: paymentsPage + 1,
    limit: paymentsLimit,
    sortOrder: 'desc',
  };
  const paymentsQuery = useQuery({
    queryKey: ['invoices', 'payments', paymentParams],
    queryFn: () => invoicesApi.payments(paymentParams),
    enabled: tab === 'payments',
    placeholderData: keepPreviousData,
  });

  // Handle deep links: ?invoice=ID opens details, ?new=1&patientId=ID opens the create form.
  useEffect(() => {
    const invoiceParam = Number(searchParams.get('invoice'));
    // Keep the drawer in both directions: closing via browser history or removing
    // ?invoice= also closes the currently open detail drawer.
    setDetailId(Number.isInteger(invoiceParam) && invoiceParam > 0 ? invoiceParam : null);
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      setEditingId(null);
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setFormOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const setInvoiceParam = (id: number | null) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set('invoice', String(id));
    else next.delete('invoice');
    setSearchParams(next, { replace: true });
  };

  const openInvoice = (id: number) => {
    setDetailId(id);
    setInvoiceParam(id);
  };

  const closeDetail = () => {
    setDetailId(null);
    setInvoiceParam(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setPresetPatientId(null);
  };

  const payMutation = useMutation({
    mutationFn: ({ id, method, reference }: { id: number; method: PaymentMethod; reference: string | null }) => invoicesApi.pay(id, { paymentMethod: method, reference }),
    onSuccess: async (paid) => {
      await queryClient.invalidateQueries();
      toast.success(`Payment of ${formatMoney(paid.totalAmount)} recorded for ${paid.invoiceNumber}.`);
      setPayTarget(null);
      if (detailId !== paid.id) openInvoice(paid.id);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setPayTarget(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => invoicesApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(`Unpaid invoice ${deleteTarget?.invoiceNumber ?? ''} was deleted.`);
      if (detailId === deleteTarget?.id) closeDetail();
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  const invoices = invoicesQuery.data?.data ?? [];
  const invoiceMeta = invoicesQuery.data?.meta;
  const hasInvoiceFilters = Boolean(searchInput || statusFilter || from || to);
  const resetInvoiceFilters = () => {
    setSearchInput('');
    setStatusFilter('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const handleInvoiceSort = (field: InvoiceSortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'patientName' || field === 'invoiceNumber' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const billedCents = moneyToCents(summary?.totalBilled ?? '0.00');
  const collectedCents = moneyToCents(summary?.totalCollected ?? '0.00');
  const collectedPercent = billedCents > 0n ? Number((collectedCents * 100n) / billedCents) : 0;

  const payments = paymentsQuery.data?.data ?? [];
  const paymentsMeta = paymentsQuery.data?.meta;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Revenue cycle"
        title="Billing & invoices"
        subtitle="Itemised invoices, automatic stay charges, payment history and outstanding balances."
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Create invoice
          </Button>
        }
      />

      {/* Financial ledger */}
      <Card sx={{ mb: 1.75, overflow: 'hidden' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
          {[
            { label: 'Total billed', value: formatMoney(summary?.totalBilled ?? '0.00'), caption: `${summary?.totalInvoices ?? 0} invoice${(summary?.totalInvoices ?? 0) === 1 ? '' : 's'} issued`, icon: ReceiptText, color: '#64748B', valueColor: '#162337' },
            { label: 'Collected', value: formatMoney(summary?.totalCollected ?? '0.00'), caption: 'Payments received, all time', icon: TrendingUp, color: '#0D9488', valueColor: '#0B6E64' },
            { label: 'Outstanding balance', value: formatMoney(summary?.totalOutstanding ?? '0.00'), caption: `${summary?.unpaidCount ?? 0} unpaid invoice${(summary?.unpaidCount ?? 0) === 1 ? '' : 's'}`, icon: Wallet, color: '#B45309', valueColor: '#9A4A06' },
            { label: 'Overdue invoices', value: String(summary?.overdueCount ?? 0), caption: 'Unpaid and past due date', icon: AlertTriangle, color: '#C81E1E', valueColor: '#A81919' },
          ].map(({ label, value, caption, icon: Icon, color, valueColor }) => (
            <Box key={label} sx={{ px: { xs: 1.65, md: 1.95 }, py: 1.5, minWidth: 0, boxShadow: '1px 0 0 0 #DEE6EF, 0 1px 0 0 #DEE6EF' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, mb: 0.55, color: '#5E6E82' }}>
                <Icon size={13} style={{ color }} />
                <Typography component="span" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.6094rem', fontWeight: 700, letterSpacing: '0.095em', textTransform: 'uppercase', lineHeight: 1.4 }}>
                  {label}
                </Typography>
              </Box>
              <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: { xs: '1.05rem', md: '1.3rem' }, lineHeight: 1.15, letterSpacing: '-0.025em', color: valueColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {value}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.3, fontSize: '0.69rem' }}>
                {caption}
              </Typography>
            </Box>
          ))}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, md: 1.75 }, flexWrap: 'wrap', px: 1.95, py: 1.2, borderTop: '1px solid', borderColor: 'divider', backgroundColor: '#FCFDFE' }}>
          <Typography className="medora-label" component="div" sx={{ fontSize: '0.59rem' }}>
            Collection progress
          </Typography>
          <LinearProgress variant="determinate" value={Math.min(100, collectedPercent)} sx={{ flex: '1 1 160px', '& .MuiLinearProgress-bar': { backgroundColor: '#0D9488' } }} />
          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.7rem', whiteSpace: 'nowrap' }}>
            {collectedPercent}% · {formatMoney(summary?.totalCollected ?? '0.00')} of {formatMoney(summary?.totalBilled ?? '0.00')}
          </Typography>
        </Box>
      </Card>

      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', px: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap', backgroundColor: '#FCFDFE' }}>
          <Tabs value={tab} onChange={(_event, next: BillingTab) => setTab(next)} aria-label="Billing sections" sx={{ minHeight: 46 }}>
            <Tab value="invoices" label="Invoices" sx={{ minHeight: 46 }} />
            <Tab value="payments" label="Payment history" sx={{ minHeight: 46 }} />
          </Tabs>
        </Box>

        {tab === 'invoices' ? (
          <>
            <Box sx={{ px: 1.75, py: 1.3, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.15, flexWrap: 'wrap', backgroundColor: '#FCFDFE' }}>
              <TextField
                placeholder="Search invoice or patient"
                value={searchInput}
                onChange={(event) => {
                  setSearchInput(event.target.value);
                  setPage(0);
                }}
                sx={{ width: { xs: '100%', sm: 270 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={15} style={{ color: '#64748B' }} />
                    </InputAdornment>
                  ),
                  endAdornment: searchInput ? (
                    <InputAdornment position="end">
                      <IconButton size="small" aria-label="Clear search" onClick={() => { setSearchInput(''); setPage(0); }}>
                        <X size={14} />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                }}
              />
              <TextField
                select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setPage(0);
                }}
                sx={{ width: { xs: 'calc(50% - 8px)', sm: 155 } }}
                SelectProps={{ displayEmpty: true }}
                inputProps={{ 'aria-label': 'Filter by invoice status' }}
              >
                <MenuItem value="">All statuses</MenuItem>
                <MenuItem value="unpaid">Unpaid</MenuItem>
                <MenuItem value="paid">Paid</MenuItem>
                <MenuItem value="overdue">Overdue</MenuItem>
              </TextField>
              <TextField
                label="Issued from"
                type="date"
                value={from}
                onChange={(event) => {
                  const next = event.target.value;
                  setFrom(next);
                  if (next && to && next > to) setTo('');
                  setPage(0);
                }}
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: to || undefined }}
                sx={{ width: { xs: 'calc(50% - 8px)', sm: 148 } }}
              />
              <TextField
                label="Issued to"
                type="date"
                value={to}
                onChange={(event) => {
                  const next = event.target.value;
                  setTo(next);
                  if (next && from && next < from) setFrom('');
                  setPage(0);
                }}
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: from || undefined }}
                sx={{ width: { xs: 'calc(50% - 8px)', sm: 148 } }}
              />
              {hasInvoiceFilters && (
                <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetInvoiceFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
                  Reset filters
                </Button>
              )}
            </Box>

            {invoicesQuery.isError ? (
              <ErrorState title="Invoices could not be loaded" message={getErrorMessage(invoicesQuery.error)} onRetry={() => invoicesQuery.refetch()} />
            ) : (
              <>
                <TableContainer>
                  <Table sx={{ minWidth: 950, '& .MuiTableCell-root': { px: '13px' } }} aria-label="Invoices">
                    <TableHead>
                      <TableRow>
                        <TableCell sortDirection={sortBy === 'issuedDate' ? sortOrder : false}>
                          <TableSortLabel active={sortBy === 'issuedDate'} direction={sortBy === 'issuedDate' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('issuedDate')}>
                            Invoice · issued
                          </TableSortLabel>
                        </TableCell>
                        <TableCell sortDirection={sortBy === 'patientName' ? sortOrder : false}>
                          <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('patientName')}>
                            Patient
                          </TableSortLabel>
                        </TableCell>
                        <TableCell>Stay / admission</TableCell>
                        <TableCell sortDirection={sortBy === 'dueDate' ? sortOrder : false}>
                          <TableSortLabel active={sortBy === 'dueDate'} direction={sortBy === 'dueDate' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('dueDate')}>
                            Due
                          </TableSortLabel>
                        </TableCell>
                        <TableCell align="right" sortDirection={sortBy === 'totalAmount' ? sortOrder : false}>
                          <TableSortLabel active={sortBy === 'totalAmount'} direction={sortBy === 'totalAmount' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('totalAmount')}>
                            Total
                          </TableSortLabel>
                        </TableCell>
                        <TableCell align="right">Balance</TableCell>
                        <TableCell sortDirection={sortBy === 'status' ? sortOrder : false}>
                          <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('status')}>
                            Status
                          </TableSortLabel>
                        </TableCell>
                        <TableCell align="right">Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {invoicesQuery.isLoading ? (
                        <TableSkeletonRows rows={7} columns={8} />
                      ) : invoices.length === 0 ? (
                        <TableRow hover={false}>
                          <TableCell colSpan={8} sx={{ p: 0, border: 0 }}>
                            <EmptyState
                              icon={ReceiptText}
                              title={hasInvoiceFilters ? 'No invoices match these filters' : 'No invoices yet'}
                              description={hasInvoiceFilters ? 'Try a different status, date range or search term.' : 'Create an invoice for a patient or generate cabin charges from a discharged admission.'}
                              action={
                                hasInvoiceFilters ? (
                                  <Button variant="outlined" onClick={resetInvoiceFilters}>Clear filters</Button>
                                ) : (
                                  <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate}>Create invoice</Button>
                                )
                              }
                            />
                          </TableCell>
                        </TableRow>
                      ) : (
                        invoices.map((invoice) => {
                          const overdue = isOverdue(invoice.dueDate, invoice.status);
                          return (
                            <TableRow key={invoice.id} hover>
                              <TableCell>
                                <Typography component="button" type="button" onClick={() => openInvoice(invoice.id)} className="mono" sx={{ border: 0, p: 0, background: 'transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.78125rem', color: 'primary.main', whiteSpace: 'nowrap', '&:hover': { textDecoration: 'underline' } }}>
                                  {invoice.invoiceNumber}
                                </Typography>
                                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15 }}>
                                  {formatDate(invoice.issuedDate, 'd MMM yyyy')}
                                </Typography>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>{invoice.patientName}</Typography>
                                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{invoice.patientCode}</Typography>
                              </TableCell>
                              <TableCell>
                                {invoice.admissionCode ? (
                                  <>
                                    <Typography variant="body2" className="mono" sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{invoice.admissionCode}</Typography>
                                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>Inpatient stay</Typography>
                                  </>
                                ) : (
                                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>Outpatient / manual</Typography>
                                )}
                              </TableCell>
                              <TableCell><Typography variant="body2" sx={{ whiteSpace: 'nowrap', color: overdue ? 'error.main' : 'inherit', fontWeight: overdue ? 600 : 400 }}>{formatDate(invoice.dueDate, 'd MMM yyyy')}</Typography></TableCell>
                              <TableCell align="right"><Typography variant="body2" className="mono" sx={{ whiteSpace: 'nowrap', fontWeight: 500 }}>{formatMoney(invoice.totalAmount)}</Typography></TableCell>
                              <TableCell align="right"><Typography variant="body2" className="mono" sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: Number(invoice.balanceDue) > 0 ? 'text.primary' : 'success.dark' }}>{formatMoney(invoice.balanceDue)}</Typography></TableCell>
                              <TableCell>{overdue ? <StatusChip status="overdue" /> : <StatusChip status={invoice.status} />}</TableCell>
                              <TableCell align="right">
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.1 }}>
                                  <Tooltip title="View invoice" arrow>
                                    <IconButton size="small" aria-label={`View ${invoice.invoiceNumber}`} onClick={() => openInvoice(invoice.id)}>
                                      <Eye size={16} />
                                    </IconButton>
                                  </Tooltip>
                                  {invoice.status === 'unpaid' && (
                                    <>
                                      <Tooltip title="Record payment" arrow>
                                        <IconButton size="small" aria-label={`Record payment for ${invoice.invoiceNumber}`} onClick={() => setPayTarget(invoice)} sx={{ color: 'success.dark' }}>
                                          <CreditCard size={16} />
                                        </IconButton>
                                      </Tooltip>
                                      <Tooltip title="Edit invoice" arrow>
                                        <IconButton size="small" aria-label={`Edit ${invoice.invoiceNumber}`} onClick={() => { setEditingId(invoice.id); setPresetPatientId(null); setFormOpen(true); }}>
                                          <Pencil size={15} />
                                        </IconButton>
                                      </Tooltip>
                                    </>
                                  )}
                                </Box>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
                {invoiceMeta && invoiceMeta.total > 0 && (
                  <TablePagination
                    component="div"
                    count={invoiceMeta.total}
                    page={page}
                    rowsPerPage={limit}
                    onPageChange={(_event, nextPage) => setPage(nextPage)}
                    onRowsPerPageChange={(event) => {
                      setLimit(Number(event.target.value));
                      setPage(0);
                    }}
                    rowsPerPageOptions={[10, 20, 50]}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <>
            <Box sx={{ px: 1.75, py: 1.3, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.15, flexWrap: 'wrap', backgroundColor: '#FCFDFE' }}>
              <TextField
                placeholder="Search invoice, patient or ref"
                value={paymentSearchInput}
                onChange={(event) => {
                  setPaymentSearchInput(event.target.value);
                  setPaymentsPage(0);
                }}
                sx={{ width: { xs: '100%', sm: 285 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={15} style={{ color: '#64748B' }} />
                    </InputAdornment>
                  ),
                  endAdornment: paymentSearchInput ? (
                    <InputAdornment position="end">
                      <IconButton size="small" aria-label="Clear payment search" onClick={() => { setPaymentSearchInput(''); setPaymentsPage(0); }}>
                        <X size={14} />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                }}
              />
              <TextField
                select
                value={methodFilter}
                onChange={(event) => {
                  setMethodFilter(event.target.value);
                  setPaymentsPage(0);
                }}
                sx={{ width: { xs: 'calc(50% - 8px)', sm: 170 } }}
                SelectProps={{ displayEmpty: true }}
                inputProps={{ 'aria-label': 'Filter payments by method' }}
              >
                <MenuItem value="">All methods</MenuItem>
                {paymentMethods.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
              {(paymentSearchInput || methodFilter) && (
                <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={() => { setPaymentSearchInput(''); setMethodFilter(''); setPaymentsPage(0); }} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
                  Reset filters
                </Button>
              )}
              {paymentsMeta && (
                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', ml: { sm: 'auto' }, fontWeight: 600 }}>
                  Filtered total collected: {formatMoney(paymentsMeta.totalCollected)}
                </Typography>
              )}
            </Box>

            {paymentsQuery.isError ? (
              <ErrorState title="Payment history could not be loaded" message={getErrorMessage(paymentsQuery.error)} onRetry={() => paymentsQuery.refetch()} />
            ) : (
              <>
                <TableContainer>
                  <Table sx={{ minWidth: 860 }} aria-label="Payment history">
                    <TableHead>
                      <TableRow>
                        <TableCell>Paid at</TableCell>
                        <TableCell>Invoice</TableCell>
                        <TableCell>Patient</TableCell>
                        <TableCell>Method</TableCell>
                        <TableCell>Reference</TableCell>
                        <TableCell>Received by</TableCell>
                        <TableCell align="right">Amount</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {paymentsQuery.isLoading ? (
                        <TableSkeletonRows rows={6} columns={7} />
                      ) : payments.length === 0 ? (
                        <TableRow hover={false}>
                          <TableCell colSpan={7} sx={{ p: 0, border: 0 }}>
                            <EmptyState icon={CreditCard} title={paymentSearch || methodFilter ? 'No payments match these filters' : 'No payments recorded yet'} description="Record a full payment against an unpaid invoice and it will appear in this payment history." compact />
                          </TableCell>
                        </TableRow>
                      ) : (
                        payments.map((payment) => (
                          <TableRow key={payment.id} hover>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatDate(payment.paidAt, 'd MMM yyyy')}</Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{formatDateTime(payment.paidAt, 'HH:mm')}</Typography>
                            </TableCell>
                            <TableCell>
                              <Typography component="button" type="button" onClick={() => openInvoice(payment.invoiceId)} className="mono" sx={{ border: 0, p: 0, background: 'transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.8125rem', color: 'primary.main', '&:hover': { textDecoration: 'underline' } }}>
                                {payment.invoiceNumber}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{payment.patientName}</Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{payment.patientCode}</Typography>
                            </TableCell>
                            <TableCell>{paymentMethodLabel(payment.paymentMethod)}</TableCell>
                            <TableCell><Typography variant="body2" className="mono" sx={{ color: 'text.secondary' }}>{payment.reference || '—'}</Typography></TableCell>
                            <TableCell>{payment.receivedByName || 'System'}</TableCell>
                            <TableCell align="right"><Typography variant="body2" className="mono" sx={{ fontWeight: 700, color: 'success.dark', whiteSpace: 'nowrap' }}>+{formatMoney(payment.amount)}</Typography></TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
                {paymentsMeta && paymentsMeta.total > 0 && (
                  <TablePagination
                    component="div"
                    count={paymentsMeta.total}
                    page={paymentsPage}
                    rowsPerPage={paymentsLimit}
                    onPageChange={(_event, nextPage) => setPaymentsPage(nextPage)}
                    onRowsPerPageChange={(event) => {
                      setPaymentsLimit(Number(event.target.value));
                      setPaymentsPage(0);
                    }}
                    rowsPerPageOptions={[10, 20, 50]}
                  />
                )}
              </>
            )}
          </>
        )}
      </Card>

      <InvoiceFormDrawer
        open={formOpen}
        invoiceId={editingId}
        presetPatientId={presetPatientId}
        onClose={closeForm}
        onSaved={(saved) => {
          setTab('invoices');
          openInvoice(saved.id);
        }}
      />

      <InvoiceDetailDrawer
        invoiceId={detailId}
        open={Boolean(detailId)}
        onClose={closeDetail}
        onEdit={(invoice) => {
          closeDetail();
          setEditingId(invoice.id);
          setPresetPatientId(null);
          setFormOpen(true);
        }}
        onPay={(invoice) => setPayTarget(invoice)}
        onDelete={(invoice) => setDeleteTarget(invoice)}
      />

      <PayInvoiceDialog
        invoice={payTarget}
        loading={payMutation.isPending}
        onClose={() => setPayTarget(null)}
        onConfirm={(method, reference) => {
          if (!payTarget) return;
          payMutation.mutate({ id: payTarget.id, method, reference });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete unpaid invoice ${deleteTarget?.invoiceNumber ?? ''}?`}
        description={
          <>
            This permanently removes the invoice and its {deleteTarget?.items.length ?? 0} charge line{(deleteTarget?.items.length ?? 0) === 1 ? '' : 's'}. Only unpaid invoices can be deleted; paid invoices are permanent financial records.
          </>
        }
        confirmLabel="Delete invoice"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
