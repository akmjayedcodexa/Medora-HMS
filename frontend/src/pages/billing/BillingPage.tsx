import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Alert,
  Avatar,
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
  ListSubheader,
  Menu,
  MenuItem,
  Skeleton,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  CreditCard,
  Eye,
  FileText,
  History,
  Hourglass,
  MoreVertical,
  Pencil,
  Plus,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { InvoiceFormDrawer } from '../../features/billing/InvoiceFormDrawer';
import { InvoiceDetailDrawer } from '../../features/billing/InvoiceDetailDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { invoicesApi } from '../../services/billing';
import type { Invoice, InvoiceDetail, PaymentMethod } from '../../types';
import { formatDate, formatDateTime, initials, isOverdue, paymentMethodLabel } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

type BillingTab = 'all' | 'unpaid' | 'paid';
type InvoiceSortField = 'issuedDate' | 'patientName' | 'totalAmount' | 'status';
type InvoiceFilterValue = '' | 'unpaid' | 'paid' | 'overdue' | `method:${PaymentMethod}`;

const PAGE_SIZE = 6;

const paymentMethods: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'insurance', label: 'Insurance' },
];

/* ------------------------------------------------------------------ */
/* Billing & invoices design tokens — shared with the redesigned       */
/* operational pages (navy + medical teal, soft 14px cards, Manrope).  */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

const solidButtonSx = {
  height: 44,
  px: '20px',
  borderRadius: '9px',
  backgroundColor: '#0E9187',
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  boxShadow: '0 6px 16px rgba(14, 145, 135, 0.24)',
  '& .MuiButton-startIcon': { mr: 0.9 },
  '&:hover': { backgroundColor: '#0B7A70', boxShadow: '0 8px 20px rgba(14, 145, 135, 0.3)' },
} as const;

const toolbarFieldSx = {
  '& .MuiOutlinedInput-root': {
    height: 40,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.82rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '11px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 38, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '12px !important', pr: '34px !important', display: 'flex', alignItems: 'center', height: 38 },
  '& .MuiSelect-icon': { right: 8, color: '#475569' },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '3px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const dateInputSx = {
  display: 'block',
  width: '100%',
  border: 0,
  outline: 'none',
  p: 0,
  m: 0,
  height: 18,
  backgroundColor: 'transparent',
  fontFamily: FONT,
  fontSize: '0.78rem',
  fontWeight: 500,
  color: NAVY,
  lineHeight: 1.3,
  '&::-webkit-calendar-picker-indicator': { display: 'none' },
  '&::-webkit-date-and-time-value': { textAlign: 'left' },
} as const;

const headerCellSx = {
  fontFamily: FONT,
  fontSize: '0.68rem',
  fontWeight: 700,
  letterSpacing: '0.085em',
  textTransform: 'uppercase',
  color: '#4E6379',
  lineHeight: 1.4,
  py: '10px',
  px: '10px',
  borderBottom: 'none',
  backgroundColor: '#F1F5F9',
  whiteSpace: 'nowrap',
  [compactDesktop]: { fontSize: '0.62rem', letterSpacing: '0.06em', px: '6px', py: '9px' },
} as const;

const bodyCellSx = {
  py: '8px',
  px: '10px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
  [compactDesktop]: { py: '7px', px: '6px' },
} as const;

const actionButtonBaseSx = {
  width: 140,
  minWidth: 140,
  maxWidth: 140,
  height: 34,
  minHeight: 34,
  px: '10px',
  py: 0,
  borderRadius: '8px',
  fontWeight: 700,
  fontSize: '0.78rem',
  lineHeight: 1,
  whiteSpace: 'nowrap',
  flexShrink: 0,
  boxShadow: 'none',
  '& .MuiButton-startIcon': { mr: '6px', ml: 0 },
  '& svg': { width: 15, height: 15 },
} as const;

const recordBtnSx = {
  ...actionButtonBaseSx,
  borderColor: '#0F9388',
  color: '#0B746C',
  backgroundColor: '#FFFFFF',
  '&:hover': { borderColor: '#0B7A70', backgroundColor: '#F1FAF8', color: '#0B746C' },
} as const;

const receiptBtnSx = {
  ...actionButtonBaseSx,
  borderColor: '#B9C7D6',
  color: NAVY,
  backgroundColor: '#FFFFFF',
  '&:hover': { borderColor: '#8FA3B8', backgroundColor: '#F4F7FA', color: NAVY },
} as const;

const menuTriggerSx = {
  width: 34,
  height: 34,
  minWidth: 34,
  p: 0,
  borderRadius: '8px',
  border: '1px solid #D6E1EA',
  backgroundColor: '#FFFFFF',
  color: '#51657B',
  flexShrink: 0,
  '&:hover': { borderColor: '#0F9388', backgroundColor: '#F4FBFA', color: TEAL_DARK },
  '&.Mui-focusVisible': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.18)' },
  '&[aria-expanded="true"]': { borderColor: '#0F9388', backgroundColor: '#F1FAF8', color: TEAL_DARK },
  '& svg': { width: 17, height: 17 },
} as const;

const actionMenuItemSx = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  minHeight: 36,
  px: '14px',
  py: '7px',
  fontSize: '0.805rem',
  fontWeight: 600,
  color: '#334155',
  '& svg': { flexShrink: 0, color: '#64748B' },
  '&:hover': { backgroundColor: '#F4FBFA', color: TEAL_DARK, '& svg': { color: TEAL_DARK } },
  '&.Mui-focusVisible': { backgroundColor: '#F4FBFA', color: TEAL_DARK, '& svg': { color: TEAL_DARK } },
  '&.Mui-selected': { backgroundColor: '#F4FBFA' },
} as const;

const pageButtonSx = {
  width: 32,
  height: 32,
  borderRadius: '8px',
  border: '1px solid #DCE5ED',
  backgroundColor: '#FFFFFF',
  color: NAVY,
  '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' },
  '&.Mui-disabled': { color: '#B6C2CF', borderColor: '#E8EEF4', backgroundColor: '#FAFCFD' },
} as const;

function getPageItems(current: number, total: number): (number | 'start-ellipsis' | 'end-ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index);
  const items: (number | 'start-ellipsis' | 'end-ellipsis')[] = [0];
  const windowStart = Math.max(1, current - 1);
  const windowEnd = Math.min(total - 2, current + 1);
  if (windowStart > 2) {
    items.push('start-ellipsis');
  } else {
    for (let page = 1; page < windowStart; page += 1) items.push(page);
  }
  for (let page = windowStart; page <= windowEnd; page += 1) items.push(page);
  if (windowEnd < total - 3) {
    items.push('end-ellipsis');
  } else {
    for (let page = windowEnd + 1; page < total - 1; page += 1) items.push(page);
  }
  items.push(total - 1);
  return items;
}

function PageNumbers({
  current,
  totalPages,
  onSelect,
  label,
}: {
  current: number;
  totalPages: number;
  onSelect: (page: number) => void;
  label: string;
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }} role="navigation" aria-label={label}>
      <IconButton size="small" aria-label="Previous page" disabled={current === 0} onClick={() => onSelect(Math.max(0, current - 1))} sx={pageButtonSx}>
        <ChevronLeft size={16} />
      </IconButton>
      {getPageItems(current, totalPages).map((item) =>
        typeof item === 'number' ? (
          <Button
            key={item}
            size="small"
            aria-label={`Page ${item + 1}`}
            aria-current={item === current ? 'page' : undefined}
            onClick={() => onSelect(item)}
            sx={{
              minWidth: 32,
              width: 32,
              height: 32,
              p: 0,
              borderRadius: '8px',
              border: '1px solid',
              borderColor: item === current ? TEAL : '#DCE5ED',
              backgroundColor: item === current ? '#0E9187' : '#FFFFFF',
              color: item === current ? '#FFFFFF' : '#334155',
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: '0.78rem',
              boxShadow: item === current ? '0 4px 10px rgba(14, 145, 135, 0.24)' : 'none',
              '&:hover': {
                backgroundColor: item === current ? TEAL_DARK : '#F4F8FB',
                borderColor: item === current ? TEAL_DARK : '#C4D3E0',
              },
            }}
          >
            {item + 1}
          </Button>
        ) : (
          <Typography key={item} component="span" sx={{ color: '#8A99AC', px: '2px', fontSize: '0.78rem', userSelect: 'none' }}>
            …
          </Typography>
        ),
      )}
      <IconButton
        size="small"
        aria-label="Next page"
        disabled={current >= totalPages - 1}
        onClick={() => onSelect(Math.min(totalPages - 1, current + 1))}
        sx={pageButtonSx}
      >
        <ChevronRight size={16} />
      </IconButton>
    </Box>
  );
}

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

interface BillingKpiProps {
  label: string;
  value: string;
  icon: ReactNode;
  amber?: boolean;
}

function BillingKpi({ label, value, icon, amber = false }: BillingKpiProps) {
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '10px', sm: '13px' },
        px: { xs: '12px', sm: '16px', lg: '20px' },
        py: { xs: '12px', sm: '14px', lg: '15px' },
        minWidth: 0,
        minHeight: { xs: 80, lg: 90 },
        [compactDesktop]: { gap: '10px', px: '13px', py: '13px', minHeight: 86 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: { xs: 36, sm: 42, lg: 46 },
          height: { xs: 36, sm: 42, lg: 46 },
          borderRadius: '11px',
          backgroundColor: amber ? '#FFF4E1' : '#E7F6F0',
          color: amber ? '#D97706' : '#0E9388',
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          '& svg': { width: { xs: 19, sm: 22, lg: 24 }, height: { xs: 19, sm: 22, lg: 24 } },
          [compactDesktop]: { width: 40, height: 40, borderRadius: '10px', '& svg': { width: 21, height: 21 } },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontSize: { xs: '0.555rem', sm: '0.625rem', lg: '0.66rem' },
            fontWeight: 700,
            letterSpacing: { xs: '0.05em', lg: '0.075em' },
            textTransform: 'uppercase',
            color: '#4E6379',
            lineHeight: 1.35,
            whiteSpace: 'normal',
            [compactDesktop]: { fontSize: '0.60rem', letterSpacing: '0.05em' },
          }}
        >
          {label}
        </Typography>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: { xs: '1.18rem', sm: '1.38rem', lg: '1.64rem' },
            lineHeight: 1.12,
            letterSpacing: '-0.03em',
            color: NAVY,
            mt: { xs: '4px', lg: '5px' },
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            [compactDesktop]: { fontSize: '1.42rem', mt: '3px' },
          }}
        >
          {value}
        </Typography>
      </Box>
    </Card>
  );
}

function InvoiceStatusPill({ status }: { status: string }) {
  const tone = TONE_COLORS[statusTone(status)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        height: 26,
        px: '9px',
        borderRadius: '6px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.75rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        [compactDesktop]: { height: 23, px: '7px', fontSize: '0.685rem' },
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 5.5, height: 5.5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

export default function BillingPage() {
  useDocumentTitle('Billing & invoices');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<BillingTab>('all');
  const [invoiceFilter, setInvoiceFilter] = useState<InvoiceFilterValue>('');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [sortBy, setSortBy] = useState<InvoiceSortField>('issuedDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const fromDateRef = useRef<HTMLInputElement>(null);
  const toDateRef = useRef<HTMLInputElement>(null);

  // Payment history drawer state
  const [historyOpen, setHistoryOpen] = useState(false);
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
  const [actionMenu, setActionMenu] = useState<{ anchorEl: HTMLElement; invoice: Invoice } | null>(null);

  const methodFilterValue: PaymentMethod | '' = invoiceFilter.startsWith('method:') ? (invoiceFilter.slice('method:'.length) as PaymentMethod) : '';
  const effectiveStatus = methodFilterValue ? '' : invoiceFilter || (tab === 'unpaid' ? 'unpaid' : tab === 'paid' ? 'paid' : '');

  const invoiceParams = {
    search: search || undefined,
    status: effectiveStatus || undefined,
    from: from || undefined,
    to: to || undefined,
    page: methodFilterValue ? 1 : page + 1,
    limit: methodFilterValue ? 100 : PAGE_SIZE,
    sortBy,
    sortOrder,
  };

  const invoicesQuery = useQuery({
    queryKey: ['invoices', invoiceParams, methodFilterValue],
    queryFn: () => invoicesApi.list(invoiceParams),
  });

  // Payment method filtering is resolved client-side over real payment records
  // because the invoice list endpoint exposes status/date/search filters only.
  const methodPaymentsQuery = useQuery({
    queryKey: ['invoices', 'method-payments', methodFilterValue],
    queryFn: () => invoicesApi.payments({ method: methodFilterValue, page: 1, limit: 100, sortOrder: 'desc' }),
    enabled: Boolean(methodFilterValue),
    staleTime: 15_000,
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
    enabled: historyOpen,
  });

  // Handle deep links: ?invoice=ID opens details, ?new=1&patientId=ID opens the create form.
  useEffect(() => {
    const invoiceParam = Number(searchParams.get('invoice'));
    // Keep the drawer in both directions: closing via browser history or removing ?invoice= also closes it.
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

  const openEdit = (invoice: Invoice) => {
    setEditingId(invoice.id);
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
    onSuccess: async (_data, id) => {
      const deletedNumber = deleteTarget?.invoiceNumber ?? '';
      // Close the deleted invoice's detail drawer before refreshing lists so its
      // cached detail query is never re-fetched from the server (which would 404).
      if (detailId === id) closeDetail();
      setDeleteTarget(null);
      queryClient.removeQueries({ queryKey: ['invoice', id] });
      await queryClient.invalidateQueries({
        predicate: (query) => !(query.queryKey[0] === 'invoice' && query.queryKey[1] === id),
      });
      toast.success(`Unpaid invoice ${deletedNumber} was deleted.`);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  // Client-side pagination slice when filtering by payment method
  const rawInvoices = invoicesQuery.data?.data ?? [];
  const methodInvoiceIds = new Set((methodPaymentsQuery.data?.data ?? []).map((payment) => payment.invoiceId));
  const methodFilteredInvoices = methodFilterValue ? rawInvoices.filter((invoice) => methodInvoiceIds.has(invoice.id)) : rawInvoices;
  const total = methodFilterValue ? methodFilteredInvoices.length : (invoicesQuery.data?.meta.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayPage = Math.min(page, totalPages - 1);
  const invoices = methodFilterValue ? methodFilteredInvoices.slice(displayPage * PAGE_SIZE, (displayPage + 1) * PAGE_SIZE) : rawInvoices;
  const invoiceLoading = invoicesQuery.isPending || (Boolean(methodFilterValue) && methodPaymentsQuery.isPending);
  const invoiceError = invoicesQuery.isError || (Boolean(methodFilterValue) && methodPaymentsQuery.isError);
  const invoiceErrorMessage = invoicesQuery.isError ? getErrorMessage(invoicesQuery.error) : methodPaymentsQuery.isError ? getErrorMessage(methodPaymentsQuery.error) : '';
  const rangeStart = total > 0 ? displayPage * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min((displayPage + 1) * PAGE_SIZE, total);

  useEffect(() => {
    if (invoicesQuery.isSuccess && (!methodFilterValue || methodPaymentsQuery.isSuccess) && page > totalPages - 1) {
      setPage(Math.max(0, totalPages - 1));
    }
  }, [invoicesQuery.isSuccess, methodPaymentsQuery.isSuccess, methodFilterValue, page, totalPages]);

  const hasInvoiceFilters = Boolean(searchInput || from || to || invoiceFilter);

  const resetInvoiceFilters = () => {
    setSearchInput('');
    setFrom('');
    setTo('');
    setInvoiceFilter('');
    setPage(0);
  };

  const switchTab = (next: BillingTab) => {
    setTab(next);
    setInvoiceFilter('');
    setPage(0);
  };

  const handleFilterSelect = (value: InvoiceFilterValue) => {
    setInvoiceFilter(value);
    if (value === 'unpaid') setTab('unpaid');
    else if (value === 'paid') setTab('paid');
    else setTab('all');
    setPage(0);
  };

  const handleInvoiceSort = (field: InvoiceSortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'patientName' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const openDatePicker = () => {
    const target = !from ? fromDateRef.current : !to ? toDateRef.current : fromDateRef.current;
    if (!target) return;
    const withPicker = target as HTMLInputElement & { showPicker?: () => void };
    if (typeof withPicker.showPicker === 'function') {
      try {
        withPicker.showPicker();
        return;
      } catch {
        // Fall through to focus when the browser blocks programmatic pickers.
      }
    }
    target.focus();
  };

  const sortLabelSx = (field: InvoiceSortField) => {
    const active = sortBy === field;
    const defaultSort = active && field === 'issuedDate' && sortOrder === 'desc';
    return {
      fontFamily: FONT,
      fontSize: 'inherit',
      fontWeight: 700,
      letterSpacing: 'inherit',
      textTransform: 'uppercase',
      color: 'inherit',
      '&:hover': { color: NAVY },
      '&.Mui-active': { color: '#2F465E' },
      '& .MuiTableSortLabel-icon': { fontSize: 14, opacity: 0, color: '#64748B', transition: 'opacity 120ms ease' },
      '&:hover .MuiTableSortLabel-icon': { opacity: 0.45 },
      '&.Mui-active .MuiTableSortLabel-icon': { opacity: defaultSort ? 0 : 1, color: TEAL },
    } as const;
  };

  const totalInvoices = summary?.totalInvoices ?? 0;
  const unpaidCount = summary?.unpaidCount ?? 0;
  const paidCount = Math.max(0, totalInvoices - unpaidCount);

  const closeActionMenu = () => setActionMenu(null);

  const renderActions = (invoice: Invoice) => {
    const unpaid = invoice.status === 'unpaid';
    const menuOpen = Boolean(actionMenu && actionMenu.invoice.id === invoice.id);
    return (
      <>
        {unpaid ? (
          <Button size="small" variant="outlined" startIcon={<CreditCard size={15} />} onClick={() => setPayTarget(invoice)} sx={recordBtnSx}>
            Record payment
          </Button>
        ) : (
          <Button component={RouterLink} to={`/billing/${invoice.id}/print`} size="small" variant="outlined" startIcon={<Printer size={15} />} sx={receiptBtnSx}>
            Print receipt
          </Button>
        )}
        <Tooltip title="More actions" arrow>
          <IconButton
            size="small"
            aria-label={`More actions for ${invoice.invoiceNumber}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, invoice })}
            sx={menuTriggerSx}
          >
            <MoreVertical size={17} />
          </IconButton>
        </Tooltip>
      </>
    );
  };

  const renderPatientCell = (invoice: Invoice, avatarSize = 38) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '8px', lg: '9px' }, minWidth: 0 }}>
      <Avatar
        sx={{
          width: { xs: avatarSize - 2, lg: avatarSize },
          height: { xs: avatarSize - 2, lg: avatarSize },
          flexShrink: 0,
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: { xs: '0.71rem', lg: '0.755rem' },
          backgroundColor: '#E7F6F0',
          color: '#0B7A70',
          border: '1px solid #CFEDE4',
          [compactDesktop]: { width: 32, height: 32, fontSize: '0.665rem' },
        }}
      >
        {initials(invoice.patientName)}
      </Avatar>
      <Typography
        title={invoice.patientName}
        sx={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: { xs: '0.845rem', lg: '0.835rem' },
          color: NAVY,
          lineHeight: 1.35,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          [compactDesktop]: { fontSize: '0.75rem' },
        }}
      >
        {invoice.patientName}
      </Typography>
    </Box>
  );

  const renderInvoiceIdentity = (invoice: Invoice) => (
    <>
      <Typography
        component="button"
        type="button"
        onClick={() => openInvoice(invoice.id)}
        sx={{
          display: 'block',
          border: 0,
          p: 0,
          background: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: { xs: '0.86rem', lg: '0.85rem' },
          letterSpacing: '-0.012em',
          color: NAVY,
          lineHeight: 1.35,
          whiteSpace: 'nowrap',
          '&:hover': { color: TEAL_DARK },
          [compactDesktop]: { fontSize: '0.75rem' },
        }}
      >
        {invoice.invoiceNumber}
      </Typography>
      <Typography
        sx={{
          color: MUTED,
          display: 'block',
          mt: '2px',
          fontSize: { xs: '0.70rem', lg: '0.695rem' },
          lineHeight: 1.45,
          whiteSpace: 'nowrap',
          [compactDesktop]: { fontSize: '0.63rem' },
        }}
      >
        Created: {formatDate(invoice.createdAt, 'd MMM yyyy')}
      </Typography>
    </>
  );

  const renderPaymentDate = (invoice: Invoice) => (
    <Typography component="span" sx={{ fontSize: { xs: '0.80rem', lg: '0.795rem' }, color: invoice.paidAt ? '#334155' : MUTED, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.73rem' } }}>
      {invoice.paidAt ? formatDate(invoice.paidAt, 'd MMM yyyy') : '—'}
    </Typography>
  );

  const emptyState = (
    <EmptyState
      icon={ReceiptText}
      title={hasInvoiceFilters ? 'No invoices match these filters' : 'No invoices yet'}
      description={
        hasInvoiceFilters
          ? 'Try a different status, payment method, date range or search term.'
          : 'Create an invoice for a patient or generate cabin charges from a discharged admission.'
      }
      action={
        hasInvoiceFilters ? (
          <Button variant="outlined" onClick={resetInvoiceFilters}>
            Clear filters
          </Button>
        ) : (
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate} sx={{ ...solidButtonSx, height: 38 }}>
            Create invoice
          </Button>
        )
      }
    />
  );

  const payments = paymentsQuery.data?.data ?? [];
  const paymentsMeta = paymentsQuery.data?.meta;
  const paymentsTotal = paymentsMeta?.total ?? 0;
  const paymentsTotalPages = Math.max(1, Math.ceil(paymentsTotal / paymentsLimit));
  const paymentsRangeStart = paymentsTotal > 0 ? paymentsPage * paymentsLimit + 1 : 0;
  const paymentsRangeEnd = Math.min((paymentsPage + 1) * paymentsLimit, paymentsTotal);

  return (
    <Box className="page-enter">
      {/* Page heading */}
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px 24px', flexWrap: 'wrap', mb: { xs: '18px', sm: '22px' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="div"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: TEAL,
              fontFamily: FONT,
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              lineHeight: 1.4,
              mb: '8px',
            }}
          >
            <Box component="span" aria-hidden sx={{ width: 22, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
            Billing &amp; invoices
          </Typography>
          <Typography
            component="h1"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.9rem', md: '2.3rem' },
              lineHeight: 1.08,
              letterSpacing: '-0.032em',
              color: NAVY,
            }}
          >
            Billing &amp; invoices
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Manage patient invoices and payment records.
          </Typography>
        </Box>
        <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openCreate} sx={solidButtonSx}>
          Create invoice
        </Button>
      </Box>

      {/* KPI cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '14px', sm: '16px' },
        }}
      >
        <BillingKpi label="Total billed" value={formatMoney(summary?.totalBilled ?? '0.00')} icon={<Coins strokeWidth={1.8} />} />
        <BillingKpi label="Collected revenue" value={formatMoney(summary?.totalCollected ?? '0.00')} icon={<CheckCircle2 strokeWidth={1.8} />} />
        <BillingKpi label="Outstanding due" value={formatMoney(summary?.totalOutstanding ?? '0.00')} icon={<Hourglass strokeWidth={1.8} />} amber />
        <BillingKpi label="Invoices" value={String(totalInvoices)} icon={<FileText strokeWidth={1.8} />} />
      </Box>

      {/* Invoice directory */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box
          sx={{
            px: { xs: '16px', sm: '22px' },
            pt: { xs: '14px', sm: '17px' },
            pb: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            flexWrap: 'wrap',
          }}
        >
          <Typography
            component="h2"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.16rem', sm: '1.32rem' },
              letterSpacing: '-0.025em',
              color: NAVY,
              lineHeight: 1.25,
            }}
          >
            Invoice directory
          </Typography>
          <Button
            size="small"
            startIcon={<History size={15} />}
            onClick={() => setHistoryOpen(true)}
            sx={{
              color: '#51657B',
              fontWeight: 700,
              fontSize: '0.79rem',
              px: '9px',
              py: '5px',
              borderRadius: '8px',
              '&:hover': { color: TEAL_DARK, backgroundColor: '#F1FAF8' },
            }}
          >
            Payment history
          </Button>
        </Box>

        <Box sx={{ px: { xs: '16px', sm: '22px' } }}>
          <Tabs
            value={tab}
            onChange={(_event, next: BillingTab) => switchTab(next)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            aria-label="Filter invoices by status"
            sx={{
              minHeight: 40,
              borderBottom: '1px solid #E2EAF1',
              '& .MuiTabs-indicator': { backgroundColor: TEAL, height: 2.5, borderRadius: 2 },
              '& .MuiTab-root': {
                textTransform: 'none',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: '0.875rem',
                color: '#53677D',
                minHeight: 40,
                minWidth: 0,
                px: '2px',
                mr: { xs: '22px', sm: '30px' },
                '&.Mui-selected': { color: '#0B7A70' },
                '&:hover': { color: NAVY },
                [compactDesktop]: { fontSize: '0.82rem', mr: '22px' },
              },
            }}
          >
            <Tab value="all" label={`All invoices (${totalInvoices})`} sx={{ minWidth: 0 }} />
            <Tab value="unpaid" label={`Unpaid (${unpaidCount})`} sx={{ minWidth: 0 }} />
            <Tab value="paid" label={`Paid (${paidCount})`} sx={{ minWidth: 0 }} />
          </Tabs>
        </Box>

        {/* Filter bar */}
        <Box
          sx={{
            px: { xs: '16px', sm: '22px' },
            py: { xs: '10px', sm: '11px' },
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
            flexWrap: 'wrap',
          }}
        >
          <TextField
            placeholder="Search invoice or patient"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
            sx={[
              toolbarFieldSx,
              { width: { xs: '100%', sm: 230, lg: 270 }, [compactDesktop]: { width: 222 } },
            ]}
            inputProps={{ 'aria-label': 'Search invoices' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} />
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

          {/* Combined from/to date range */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              height: 40,
              width: { xs: '100%', sm: 286, lg: 350 },
              px: '12px',
              borderRadius: '9px',
              border: '1px solid #D6E1EA',
              backgroundColor: '#FFFFFF',
              transition: 'border-color 140ms ease, box-shadow 140ms ease',
              '&:focus-within': { borderColor: TEAL, boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
              [compactDesktop]: { width: 276 },
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="label" htmlFor="billing-from-date" sx={{ display: 'block', fontFamily: FONT, fontSize: '0.655rem', fontWeight: 700, color: '#475569', lineHeight: 1.25 }}>
                From date
              </Typography>
              <Box
                component="input"
                id="billing-from-date"
                ref={fromDateRef}
                type="date"
                value={from}
                aria-label="From date"
                max={to || undefined}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const next = event.target.value;
                  setFrom(next);
                  if (next && to && next > to) setTo('');
                  setPage(0);
                }}
                sx={dateInputSx}
              />
            </Box>
            <Box aria-hidden sx={{ width: '1px', alignSelf: 'stretch', my: '8px', backgroundColor: '#E2EAF1', flexShrink: 0 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="label" htmlFor="billing-to-date" sx={{ display: 'block', fontFamily: FONT, fontSize: '0.655rem', fontWeight: 700, color: '#475569', lineHeight: 1.25 }}>
                To date
              </Typography>
              <Box
                component="input"
                id="billing-to-date"
                ref={toDateRef}
                type="date"
                value={to}
                aria-label="To date"
                min={from || undefined}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const next = event.target.value;
                  setTo(next);
                  if (next && from && next < from) setFrom('');
                  setPage(0);
                }}
                sx={dateInputSx}
              />
            </Box>
            <IconButton
              type="button"
              size="small"
              aria-label="Open date picker"
              onClick={openDatePicker}
              sx={{ p: '3px', color: '#64748B', flexShrink: 0, '&:hover': { color: TEAL_DARK, backgroundColor: '#F1FAF8' } }}
            >
              <CalendarDays size={17} />
            </IconButton>
          </Box>

          <TextField
            select
            value={invoiceFilter}
            onChange={(event) => handleFilterSelect(event.target.value as InvoiceFilterValue)}
            sx={[
              toolbarFieldSx,
              { width: { xs: '100%', sm: 256, lg: 286 }, [compactDesktop]: { width: 272 } },
            ]}
            SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 360 } } } }}
            inputProps={{ 'aria-label': 'Filter by payment status or method' }}
          >
            <MenuItem value="">Payment status or payment method</MenuItem>
            <MenuItem value="unpaid">Unpaid</MenuItem>
            <MenuItem value="paid">Paid</MenuItem>
            <MenuItem value="overdue">Overdue</MenuItem>
            <ListSubheader sx={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7B8DA1', lineHeight: '28px', backgroundColor: '#FFFFFF' }}>
              Payment method
            </ListSubheader>
            {paymentMethods.map((option) => (
              <MenuItem key={option.value} value={`method:${option.value}`}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>

          {hasInvoiceFilters && (
            <Tooltip title="Reset filters" arrow>
              <IconButton
                size="small"
                aria-label="Reset filters"
                onClick={resetInvoiceFilters}
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: '9px',
                  border: '1px solid #D6E1EA',
                  backgroundColor: '#FFFFFF',
                  color: '#51657B',
                  '&:hover': { borderColor: '#0F9388', backgroundColor: '#F4FBFA', color: TEAL_DARK },
                  '& svg': { width: 15, height: 15 },
                }}
              >
                <RotateCcw size={15} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        {invoiceError ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>
            <ErrorState title="Invoices could not be loaded" message={invoiceErrorMessage} onRetry={() => { invoicesQuery.refetch(); if (methodFilterValue) methodPaymentsQuery.refetch(); }} />
          </Box>
        ) : invoiceLoading ? (
          <>
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <Table aria-label="Invoices loading">
                <TableBody>
                  <TableSkeletonRows rows={6} columns={6} />
                </TableBody>
              </Table>
            </Box>
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <Box key={index} sx={{ px: { xs: '16px', md: '20px' }, py: '15px', borderBottom: index === 3 ? 0 : '1px solid #EDF2F7', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Skeleton variant="circular" width={38} height={38} />
                  <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="50%" height={20} />
                    <Skeleton variant="text" width="35%" height={16} />
                  </Box>
                  <Skeleton variant="rounded" width={78} height={26} />
                </Box>
              ))}
            </Box>
          </>
        ) : invoices.length === 0 ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>{emptyState}</Box>
        ) : (
          <>
            {/* Desktop table */}
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <TableContainer>
                <Table sx={{ tableLayout: 'fixed', width: '100%', borderCollapse: 'separate', borderSpacing: 0 }} aria-label="Invoices">
                  <TableHead>
                    <TableRow>
                      <TableCell
                        sortDirection={sortBy === 'issuedDate' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '21%', pl: '12px', borderRadius: '8px 0 0 8px', [compactDesktop]: { pl: '8px' } }}
                      >
                        <TableSortLabel active={sortBy === 'issuedDate'} direction={sortBy === 'issuedDate' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('issuedDate')} sx={sortLabelSx('issuedDate')}>
                          Invoice
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'patientName' ? sortOrder : false} sx={{ ...headerCellSx, width: '20%' }}>
                        <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('patientName')} sx={sortLabelSx('patientName')}>
                          Patient
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'totalAmount' ? sortOrder : false} sx={{ ...headerCellSx, width: '12%' }}>
                        <TableSortLabel active={sortBy === 'totalAmount'} direction={sortBy === 'totalAmount' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('totalAmount')} sx={sortLabelSx('totalAmount')}>
                          Amount
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'status' ? sortOrder : false} sx={{ ...headerCellSx, width: '11%' }}>
                        <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleInvoiceSort('status')} sx={sortLabelSx('status')}>
                          Status
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '13%' }}>Payment date</TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '23%', pr: '8px', borderRadius: '0 8px 8px 0', [compactDesktop]: { pr: '6px' } }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {invoices.map((invoice) => {
                      const overdue = isOverdue(invoice.dueDate, invoice.status);
                      const displayStatus = overdue ? 'overdue' : invoice.status;
                      return (
                        <TableRow
                          key={invoice.id}
                          hover
                          sx={{
                            '&:last-of-type td': { borderBottom: 0 },
                            '&:hover': { backgroundColor: '#F8FBFC' },
                            transition: 'background-color 120ms ease',
                          }}
                        >
                          <TableCell sx={{ ...bodyCellSx, pl: '12px', [compactDesktop]: { pl: '8px' } }}>{renderInvoiceIdentity(invoice)}</TableCell>
                          <TableCell sx={bodyCellSx}>{renderPatientCell(invoice)}</TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography className="mono" sx={{ fontWeight: 700, fontSize: { xs: '0.825rem', lg: '0.815rem' }, color: NAVY, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.74rem' } }}>
                              {formatMoney(invoice.totalAmount)}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <InvoiceStatusPill status={displayStatus} />
                          </TableCell>
                          <TableCell sx={bodyCellSx}>{renderPaymentDate(invoice)}</TableCell>
                          <TableCell sx={{ ...bodyCellSx, pr: '8px', whiteSpace: 'nowrap', [compactDesktop]: { pr: '6px' } }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'nowrap' }}>{renderActions(invoice)}</Box>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Tablet / mobile cards */}
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
                {invoices.map((invoice, index) => {
                  const overdue = isOverdue(invoice.dueDate, invoice.status);
                  const displayStatus = overdue ? 'overdue' : invoice.status;
                  return (
                    <Box
                      key={invoice.id}
                      sx={{
                        px: { xs: '16px', md: '20px' },
                        py: '14px',
                        borderBottom: '1px solid #EDF2F7',
                        borderRight: { md: index % 2 === 0 ? '1px solid #EDF2F7' : 'none' },
                        '&:last-of-type': { borderBottom: 0 },
                        minWidth: 0,
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                        <Box sx={{ minWidth: 0 }}>{renderInvoiceIdentity(invoice)}</Box>
                        <InvoiceStatusPill status={displayStatus} />
                      </Box>
                      <Box sx={{ mt: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                        <Box sx={{ minWidth: 0 }}>{renderPatientCell(invoice, 36)}</Box>
                        <Typography className="mono" sx={{ fontWeight: 700, fontSize: '0.88rem', color: NAVY, whiteSpace: 'nowrap' }}>
                          {formatMoney(invoice.totalAmount)}
                        </Typography>
                      </Box>
                      <Box sx={{ mt: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Typography component="span" sx={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase', color: MUTED }}>
                          Payment date
                        </Typography>
                        {renderPaymentDate(invoice)}
                      </Box>
                      <Box sx={{ mt: '10px', pt: '9px', borderTop: '1px solid #EDF2F7', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {renderActions(invoice)}
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {/* Footer pagination */}
            {total > 0 && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px 16px',
                  flexWrap: 'wrap',
                  px: { xs: '16px', sm: '22px' },
                  py: '11px',
                  borderTop: '1px solid #EDF2F7',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: '0.785rem' }} aria-live="polite">
                  Showing{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {rangeStart}–{rangeEnd}
                  </Box>{' '}
                  of{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {total}
                  </Box>{' '}
                  invoice{total === 1 ? '' : 's'}
                </Typography>
                {totalPages > 1 && (
                  <Box sx={{ ml: { sm: 'auto' } }}>
                    <PageNumbers current={displayPage} totalPages={totalPages} onSelect={setPage} label="Invoices pagination" />
                  </Box>
                )}
              </Box>
            )}
          </>
        )}
      </Card>

      {/* Row action menu */}
      <Menu
        anchorEl={actionMenu?.anchorEl ?? null}
        open={Boolean(actionMenu)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': actionMenu ? `Actions for ${actionMenu.invoice.invoiceNumber}` : 'Invoice actions' }}
        PaperProps={{
          sx: {
            mt: '5px',
            minWidth: 196,
            borderRadius: '10px',
            border: `1px solid ${BORDER}`,
            boxShadow: '0 12px 32px rgba(16, 38, 60, 0.16)',
            py: '4px',
          },
        }}
      >
        {actionMenu && [
          <MenuItem
            key="view"
            onClick={() => {
              const target = actionMenu.invoice;
              closeActionMenu();
              openInvoice(target.id);
            }}
            sx={actionMenuItemSx}
          >
            <Eye size={15} /> View Invoice
          </MenuItem>,
          ...(actionMenu.invoice.status === 'unpaid'
            ? [
                <MenuItem
                  key="edit"
                  onClick={() => {
                    const target = actionMenu.invoice;
                    closeActionMenu();
                    openEdit(target);
                  }}
                  sx={actionMenuItemSx}
                >
                  <Pencil size={15} /> Edit Invoice
                </MenuItem>,
                <MenuItem
                  key="print"
                  component={RouterLink}
                  to={`/billing/${actionMenu.invoice.id}/print`}
                  onClick={closeActionMenu}
                  sx={actionMenuItemSx}
                >
                  <Printer size={15} /> Print Invoice
                </MenuItem>,
              ]
            : []),
        ]}
      </Menu>

      {/* Payment history drawer */}
      <SideDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="Payment history"
        subtitle="Search, filter and review every recorded payment."
        width={800}
        footer={
          <Button color="inherit" variant="outlined" onClick={() => setHistoryOpen(false)}>
            Close
          </Button>
        }
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '9px', flexWrap: 'wrap', mb: 2 }}>
          <TextField
            placeholder="Search invoice, patient or ref"
            value={paymentSearchInput}
            onChange={(event) => {
              setPaymentSearchInput(event.target.value);
              setPaymentsPage(0);
            }}
            sx={[toolbarFieldSx, { width: { xs: '100%', sm: 240 } }]}
            inputProps={{ 'aria-label': 'Search payment history' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={16} />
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
            sx={[toolbarFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 165 } }]}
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
            <Button
              size="small"
              color="inherit"
              startIcon={<RotateCcw size={14} />}
              onClick={() => { setPaymentSearchInput(''); setMethodFilter(''); setPaymentsPage(0); }}
              sx={{ color: '#51657B', fontWeight: 600, fontSize: '0.78rem' }}
            >
              Reset filters
            </Button>
          )}
          {paymentsMeta && (
            <Typography sx={{ ml: { sm: 'auto' }, fontSize: '0.77rem', color: MUTED, whiteSpace: 'nowrap' }}>
              Filtered total:{' '}
              <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                {formatMoney(paymentsMeta.totalCollected)}
              </Box>
            </Typography>
          )}
        </Box>

        {paymentsQuery.isError ? (
          <ErrorState title="Payment history could not be loaded" message={getErrorMessage(paymentsQuery.error)} onRetry={() => paymentsQuery.refetch()} compact />
        ) : (
          <>
            <TableContainer sx={{ border: '1px solid #EDF2F7', borderRadius: '10px' }}>
              <Table sx={{ minWidth: 700 }} aria-label="Payment history">
                <TableHead>
                  <TableRow>
                    {['Paid at', 'Invoice', 'Patient', 'Method', 'Reference', 'Received by'].map((label) => (
                      <TableCell key={label} sx={{ fontFamily: FONT, fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#4E6379', backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2EAF1', py: '10px', px: '10px' }}>
                        {label}
                      </TableCell>
                    ))}
                    <TableCell align="right" sx={{ fontFamily: FONT, fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#4E6379', backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2EAF1', py: '10px', px: '10px' }}>
                      Amount
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paymentsQuery.isLoading ? (
                    <TableSkeletonRows rows={5} columns={7} />
                  ) : payments.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={7} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={CreditCard}
                          title={paymentSearch || methodFilter ? 'No payments match these filters' : 'No payments recorded yet'}
                          description="Record a full payment against an unpaid invoice and it will appear in this payment history."
                          compact
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    payments.map((payment) => (
                      <TableRow key={payment.id} hover>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7' }}>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{formatDate(payment.paidAt, 'd MMM yyyy')}</Typography>
                          <Typography className="mono" sx={{ color: MUTED, fontSize: '0.68rem' }}>{formatDateTime(payment.paidAt, 'HH:mm')}</Typography>
                        </TableCell>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7' }}>
                          <Typography
                            component="button"
                            type="button"
                            onClick={() => { setHistoryOpen(false); openInvoice(payment.invoiceId); }}
                            className="mono"
                            sx={{ border: 0, p: 0, background: 'transparent', cursor: 'pointer', fontWeight: 700, fontSize: '0.76rem', color: NAVY, whiteSpace: 'nowrap', '&:hover': { color: TEAL_DARK } }}
                          >
                            {payment.invoiceNumber}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7' }}>
                          <Typography sx={{ fontSize: '0.8rem', fontWeight: 600 }} noWrap>{payment.patientName}</Typography>
                          <Typography className="mono" sx={{ color: MUTED, fontSize: '0.66rem' }}>{payment.patientCode}</Typography>
                        </TableCell>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{paymentMethodLabel(payment.paymentMethod)}</TableCell>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7' }}>
                          <Typography className="mono" sx={{ color: MUTED, fontSize: '0.74rem' }}>{payment.reference || '—'}</Typography>
                        </TableCell>
                        <TableCell sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>{payment.receivedByName || 'System'}</TableCell>
                        <TableCell align="right" sx={{ px: '10px', py: '10px', borderBottom: '1px solid #EDF2F7' }}>
                          <Typography className="mono" sx={{ fontWeight: 700, fontSize: '0.8rem', color: '#126530', whiteSpace: 'nowrap' }}>+{formatMoney(payment.amount)}</Typography>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>

            {paymentsMeta && paymentsMeta.total > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px 14px', flexWrap: 'wrap', pt: '12px' }}>
                <Typography sx={{ color: MUTED, fontSize: '0.775rem' }}>
                  Showing{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {paymentsRangeStart}–{paymentsRangeEnd}
                  </Box>{' '}
                  of{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {paymentsTotal}
                  </Box>{' '}
                  payment{paymentsTotal === 1 ? '' : 's'}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', ml: { sm: 'auto' } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Typography component="span" sx={{ color: MUTED, fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                      Rows per page
                    </Typography>
                    <TextField
                      select
                      size="small"
                      value={paymentsLimit}
                      onChange={(event) => { setPaymentsLimit(Number(event.target.value)); setPaymentsPage(0); }}
                      inputProps={{ 'aria-label': 'Payment history rows per page' }}
                      sx={{
                        width: 62,
                        '& .MuiOutlinedInput-root': {
                          height: 32,
                          borderRadius: '7px',
                          fontSize: '0.77rem',
                          fontWeight: 600,
                          color: NAVY,
                          '& fieldset': { borderColor: '#DCE5ED' },
                        },
                        '& .MuiSelect-select': { py: '0 !important', pl: '9px !important', pr: '22px !important', height: 30, display: 'flex', alignItems: 'center' },
                        '& .MuiSelect-icon': { right: 3, fontSize: 17 },
                      }}
                    >
                      {[10, 20, 50].map((option) => (
                        <MenuItem key={option} value={option} sx={{ fontSize: '0.8rem' }}>
                          {option}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Box>
                  {paymentsTotalPages > 1 && (
                    <PageNumbers current={paymentsPage} totalPages={paymentsTotalPages} onSelect={setPaymentsPage} label="Payment history pagination" />
                  )}
                </Box>
              </Box>
            )}
          </>
        )}
      </SideDrawer>

      <InvoiceFormDrawer
        open={formOpen}
        invoiceId={editingId}
        presetPatientId={presetPatientId}
        onClose={closeForm}
        onSaved={(saved) => {
          setTab('all');
          setInvoiceFilter('');
          setPage(0);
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
