import { useEffect, useState, type ReactNode } from 'react';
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
  Divider,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  BedDouble,
  BedSingle,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  LogOut,
  MoreVertical,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { StatusChip } from '../../components/common/StatusChip';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { AdmitPatientDrawer } from '../../features/admissions/AdmitPatientDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { admissionsApi, cabinsApi } from '../../services/clinical';
import type { Admission } from '../../types';
import {
  addDaysISO,
  billableStayDays,
  cabinTypeLabel,
  calendarDaysBetween,
  doctorName,
  formatDate,
  formatDateTime,
  initials,
  todayISO,
} from '../../utils/format';
import { centsToMoney, formatMoney, moneyToCents } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';
import { useAuth } from '../../contexts/AuthContext';

type SortField = 'admittedAt' | 'patientName' | 'cabinNumber' | 'status';
type StatusTab = 'admitted' | 'discharged';
type DateFilter = 'all' | 'today' | '7d' | '30d' | 'custom';

const PAGE_SIZE = 6;

/* ------------------------------------------------------------------ */
/* Admissions design tokens — shared with the redesigned Dashboard,    */
/* Analytics, Appointments, Doctors, Patients and Cabins pages.        */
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

const dateSelectSx = {
  ...toolbarFieldSx,
  '& .MuiSelect-select': { py: '0 !important', pl: '38px !important', pr: '32px !important', display: 'flex', alignItems: 'center', height: 38 },
  '& .MuiInputAdornment-root': { position: 'absolute', left: 10, ml: 0, pointerEvents: 'none' },
} as const;

const headerCellSx = {
  fontFamily: FONT,
  fontSize: '0.78rem',
  fontWeight: 700,
  color: '#3F5368',
  lineHeight: 1.4,
  letterSpacing: 'normal',
  textTransform: 'none',
  py: '11px',
  px: '12px',
  borderBottom: 'none',
  backgroundColor: '#F1F5F9',
  whiteSpace: 'nowrap',
} as const;

const bodyCellSx = {
  py: '10px',
  px: '12px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
} as const;

const rowIconBtnSx = {
  width: 34,
  height: 34,
  borderRadius: '8px',
  border: '1px solid #D6E1EA',
  backgroundColor: '#FFFFFF',
  color: '#51657B',
  flexShrink: 0,
  '&:hover': { borderColor: '#0F9388', backgroundColor: '#F4FBFA', color: TEAL_DARK },
  '& svg': { width: 16, height: 16 },
  [compactDesktop]: { width: 32, height: 32, '& svg': { width: 15, height: 15 } },
} as const;

const rowDischargeBtnSx = {
  height: 34,
  minWidth: 106,
  px: '16px',
  borderRadius: '8px',
  borderColor: '#0F9388',
  color: '#0B746C',
  backgroundColor: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.78rem',
  boxShadow: 'none',
  '&:hover': { borderColor: '#0B7A70', backgroundColor: '#F1FAF8' },
  [compactDesktop]: { height: 32, minWidth: 84, px: '10px', fontSize: '0.74rem' },
} as const;

const dateRangeFieldSx = {
  width: { xs: 'calc(50% - 4px)', sm: 156 },
  '& .MuiOutlinedInput-root': {
    height: 38,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.79rem',
    color: NAVY,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputLabel-root': { fontSize: '0.77rem', color: '#5E6E82' },
  '& .MuiInputLabel-root.Mui-focused': { color: TEAL_DARK },
  '& .MuiInputBase-input': { py: '7px', px: '11px' },
} as const;

const menuItemSx = {
  fontSize: '0.8rem',
  fontWeight: 600,
  color: '#334155',
  gap: '9px',
  '& svg': { flexShrink: 0, color: '#64748B' },
  '&.Mui-disabled': { opacity: 0.5 },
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

/** Person-with-arrow icon for the discharged-patients KPI. */
function DischargedIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="7" r="4" />
      <path d="M2.5 21a7 7 0 0 1 11.2-5.4" />
      <path d="M14 17h7" />
      <path d="m18 14 3 3-3 3" />
    </svg>
  );
}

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

/** Length of stay in whole calendar days, using actual admission/discharge dates. */
function lengthOfStayLabel(admission: Admission, today: string = todayISO()): string {
  const end = admission.status === 'discharged' && admission.dischargedAt ? admission.dischargedAt : today;
  const days = Math.max(0, calendarDaysBetween(admission.admittedAt.slice(0, 10), end.slice(0, 10)));
  if (days === 0) return admission.status === 'discharged' ? 'Same day' : 'Today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

function AdmissionStatusPill({ status }: { status: string }) {
  const tone = TONE_COLORS[statusTone(status)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: 28,
        px: '10px',
        borderRadius: '6px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.765rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

interface AdmissionKpiProps {
  label: string;
  value: number;
  icon: ReactNode;
  color: string;
}

function AdmissionKpi({ label, value, icon, color }: AdmissionKpiProps) {
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '9px', sm: '14px', lg: '16px' },
        px: { xs: '12px', sm: '17px', lg: '20px' },
        py: { xs: '13px', sm: '17px', lg: '19px' },
        minWidth: 0,
        minHeight: { xs: 82, lg: 100 },
        [compactDesktop]: { gap: '12px', px: '15px', py: '16px', minHeight: 94 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          color,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          '& svg': { width: { xs: 28, sm: 34, lg: 37 }, height: { xs: 28, sm: 34, lg: 37 } },
          [compactDesktop]: { '& svg': { width: 34, height: 34 } },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontSize: { xs: '0.565rem', sm: '0.63rem', lg: '0.665rem' },
            fontWeight: 700,
            letterSpacing: { xs: '0.05em', lg: '0.075em' },
            textTransform: 'uppercase',
            color: '#4E6379',
            lineHeight: 1.35,
            whiteSpace: 'normal',
            [compactDesktop]: { fontSize: '0.625rem', letterSpacing: '0.055em' },
          }}
        >
          {label}
        </Typography>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: { xs: '1.62rem', sm: '1.85rem', lg: '2rem' },
            lineHeight: 1.1,
            letterSpacing: '-0.03em',
            color: NAVY,
            mt: { xs: '4px', lg: '5px' },
            fontVariantNumeric: 'tabular-nums',
            [compactDesktop]: { fontSize: '1.82rem', mt: '3px' },
          }}
        >
          {value}
        </Typography>
      </Box>
    </Card>
  );
}

function DischargeDialog({
  admission,
  loading,
  onConfirm,
  onClose,
}: {
  admission: Admission | null;
  loading: boolean;
  onConfirm: (notes: string | null) => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const canManageClinicalNotes = user?.role !== 'staff';
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (admission) setNotes('');
  }, [admission]);

  if (!admission) return null;
  const days = billableStayDays(admission.admittedAt, null);
  const estimated = admission.dailyRate ? centsToMoney(moneyToCents(admission.dailyRate) * BigInt(days)) : null;

  return (
    <Dialog open={Boolean(admission)} onClose={loading ? undefined : onClose} maxWidth="sm" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="discharge-dialog-title">
      <DialogTitle id="discharge-dialog-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.15 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: '6px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F6F4', color: '#0B7C72', flexShrink: 0 }}>
          <LogOut size={17} />
        </Box>
        Discharge {admission.patientName}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#F8FAFC', p: 2, mb: 2.25, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
          <DetailItem label="Admission">{admission.admissionCode}</DetailItem>
          <DetailItem label="Cabin">{admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)}</DetailItem>
          <DetailItem label="Admitted">{formatDateTime(admission.admittedAt)}</DetailItem>
          <DetailItem label="Attending doctor">{doctorName(admission.doctorName)}</DetailItem>
          {estimated && (
            <>
              <DetailItem label="Billable stay so far">{days} day{days === 1 ? '' : 's'} (inclusive)</DetailItem>
              <DetailItem label="Est. cabin charges">{formatMoney(estimated)}</DetailItem>
            </>
          )}
        </Box>
        <Alert severity="info" sx={{ mb: 2.25 }}>
          Confirming discharge records the current time, marks the stay discharged, changes the patient to discharged and releases cabin {admission.cabinNumber} to available. A final invoice can then be created from Billing.
        </Alert>
        {canManageClinicalNotes && (
          <TextField
            label="Discharge summary"
            multiline
            minRows={3}
            placeholder="Optional: outcome, medication changes and follow-up instructions"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            inputProps={{ maxLength: 500 }}
            helperText={`${notes.length}/500 characters · optional`}
          />
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => onConfirm(canManageClinicalNotes ? notes.trim() || null : null)} disabled={loading} startIcon={loading ? <CircularProgress size={14} color="inherit" /> : <LogOut size={15} />}>
          {loading ? 'Discharging…' : 'Confirm discharge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AdmissionDetailDrawer({ admission, onClose, onDischarge, canManage = true }: { admission: Admission | null; onClose: () => void; onDischarge: (admission: Admission) => void; canManage?: boolean }) {
  const { user } = useAuth();
  if (!admission) return null;
  const canViewClinicalNotes = user?.role !== 'staff';
  return (
    <SideDrawer
      open={Boolean(admission)}
      onClose={onClose}
      title={admission.admissionCode}
      subtitle={`${admission.patientName} · ${admission.cabinNumber} · ${cabinTypeLabel(admission.cabinType)}`}
      width={530}
      footer={
        <>
          <Button color="inherit" variant="outlined" onClick={onClose}>
            Close
          </Button>
          {canManage && admission.status === 'admitted' && (
            <Button variant="contained" startIcon={<LogOut size={15} />} onClick={() => onDischarge(admission)}>
              Discharge patient
            </Button>
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2.5, flexWrap: 'wrap' }}>
        <StatusChip status={admission.status} />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {admission.status === 'admitted' ? `Admitted ${formatDateTime(admission.admittedAt)}` : `Discharged ${formatDateTime(admission.dischargedAt)}`}
        </Typography>
        {canManage && admission.invoiceId && (
          <Button component={RouterLink} to={`/billing?invoice=${admission.invoiceId}`} size="small" variant="outlined" startIcon={<ReceiptText size={13} />} sx={{ ml: 'auto', minHeight: 28, fontSize: '0.74rem' }}>
            {admission.invoiceNumber} · {admission.invoiceStatus}
          </Button>
        )}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.2 }}>
        <Box sx={{ gridColumn: { sm: 'span 2' }, p: 1.85, border: '1px solid', borderColor: 'divider', borderRadius: '10px', backgroundColor: '#F8FBFC' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, mb: 1.1 }}>
            <ProfileAvatar fullName={admission.patientName} photoPath={admission.patientPhotoPath} kind="patient" entityId={admission.patientId} size={34} />
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{admission.patientName}</Typography>
              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{admission.patientCode} · {admission.patientPhone}</Typography>
            </Box>
            <Button component={RouterLink} to={`/patients/${admission.patientId}`} size="small" endIcon={<UserRound size={13} />} sx={{ ml: 'auto', fontSize: '0.75rem' }}>
              Patient profile
            </Button>
          </Box>
        </Box>
        <DetailItem label="Cabin">{admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · Floor {admission.floor}</DetailItem>
        {canManage && admission.dailyRate && (
          <DetailItem label="Daily cabin rate">{formatMoney(admission.dailyRate)} / day</DetailItem>
        )}
        <DetailItem label="Attending doctor">{doctorName(admission.doctorName)}</DetailItem>
        <DetailItem label="Specialization">{admission.doctorSpecialization}</DetailItem>
        <DetailItem label="Admitted at">{formatDateTime(admission.admittedAt)}</DetailItem>
        <DetailItem label="Expected discharge">{admission.expectedDischargeDate ? formatDate(admission.expectedDischargeDate) : 'Not set'}</DetailItem>
        <DetailItem label="Discharged at">{admission.dischargedAt ? formatDateTime(admission.dischargedAt) : 'Still admitted'}</DetailItem>
        {canManage && (
          <DetailItem label="Billable days">{admission.status === 'discharged' ? billableStayDays(admission.admittedAt, admission.dischargedAt) : `${billableStayDays(admission.admittedAt, null)} so far`}</DetailItem>
        )}
        <DetailItem label="Reason for admission" span={2}>{admission.admissionReason}</DetailItem>
        {canViewClinicalNotes && (
          <>
            <DetailItem label="Admission notes" span={2}>{admission.notes || 'No admission notes recorded.'}</DetailItem>
            {admission.status === 'discharged' && (
              <DetailItem label="Discharge summary" span={2}>{admission.dischargeNotes || 'No discharge summary recorded.'}</DetailItem>
            )}
          </>
        )}
        <DetailItem label="Recorded by">{admission.createdByName || 'System'}</DetailItem>
        <DetailItem label="Created at">{formatDateTime(admission.createdAt)}</DetailItem>
      </Box>
    </SideDrawer>
  );
}

export default function AdmissionsPage() {
  useDocumentTitle('Admissions');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDoctor } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const paramSearch = searchParams.get('search') ?? '';
  const rawParamStatus = searchParams.get('status');
  const paramStatus: StatusTab | null = rawParamStatus === 'admitted' || rawParamStatus === 'discharged' ? rawParamStatus : null;

  const [searchInput, setSearchInput] = useState(paramSearch);
  const search = useDebouncedValue(searchInput, 300);
  const [status, setStatus] = useState<StatusTab>(paramStatus ?? 'admitted');
  const [cabinType, setCabinType] = useState('');
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [page, setPage] = useState(0);
  const [sortBy, setSortBy] = useState<SortField>('admittedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [admitOpen, setAdmitOpen] = useState(false);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [presetCabinId, setPresetCabinId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Admission | null>(null);
  const [dischargeTarget, setDischargeTarget] = useState<Admission | null>(null);
  const [actionMenu, setActionMenu] = useState<{ anchorEl: HTMLElement; admission: Admission } | null>(null);

  // Sync deep-linked search and status parameters when the URL changes while mounted.
  useEffect(() => {
    setSearchInput(paramSearch);
    setPage(0);
  }, [paramSearch]);

  useEffect(() => {
    if (paramStatus) {
      setStatus(paramStatus);
      setPage(0);
    }
  }, [paramStatus]);

  useEffect(() => {
    if (isDoctor) return;
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      const cabinParam = Number(searchParams.get('cabinId'));
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setPresetCabinId(Number.isInteger(cabinParam) && cabinParam > 0 ? cabinParam : null);
      setAdmitOpen(true);
    }
  }, [searchParams, isDoctor]);

  const clearEntryParams = () => {
    if (['new', 'patientId', 'cabinId'].some((key) => searchParams.has(key))) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      next.delete('cabinId');
      setSearchParams(next, { replace: true });
    }
  };

  const closeAdmit = () => {
    setAdmitOpen(false);
    setPresetPatientId(null);
    setPresetCabinId(null);
    clearEntryParams();
  };

  const today = todayISO();
  let from: string | undefined;
  let to: string | undefined;
  if (dateFilter === 'today') {
    from = today;
    to = today;
  } else if (dateFilter === '7d') {
    from = addDaysISO(today, -6);
    to = today;
  } else if (dateFilter === '30d') {
    from = addDaysISO(today, -29);
    to = today;
  } else if (dateFilter === 'custom') {
    from = customFrom || undefined;
    to = customTo || undefined;
    if (from && to && from > to) to = from;
  }

  // Cabin-type filtering is applied client-side over the matching result window
  // because the admissions API does not expose a cabinType parameter.
  const clientTypeFilter = Boolean(cabinType);
  const params = {
    search: search || undefined,
    status,
    from,
    to,
    sortBy,
    sortOrder,
    page: clientTypeFilter ? 1 : page + 1,
    limit: clientTypeFilter ? 100 : PAGE_SIZE,
  };

  const query = useQuery({
    queryKey: ['admissions', params, clientTypeFilter ? cabinType : ''],
    queryFn: () => admissionsApi.list(params),
  });

  const summaryQuery = useQuery({
    queryKey: ['admissions', 'summary-counts'],
    queryFn: () => admissionsApi.list({ page: 1, limit: 1 }),
    staleTime: 15_000,
  });

  const todayQuery = useQuery({
    queryKey: ['admissions', 'today-count', today],
    queryFn: () => admissionsApi.list({ from: today, to: today, page: 1, limit: 1 }),
    staleTime: 15_000,
  });

  const cabinsQuery = useQuery({
    queryKey: ['cabins', 'summary'],
    queryFn: () => cabinsApi.list({ page: 1, limit: 1, sortBy: 'cabinNumber', sortOrder: 'asc' }),
    staleTime: 15_000,
  });

  const summary = summaryQuery.data?.meta.summary ?? query.data?.meta.summary ?? { admitted: 0, discharged: 0 };
  const admittedToday = todayQuery.data?.meta.total ?? 0;
  const availableCabins = cabinsQuery.data?.meta.summary.available ?? 0;

  const rawRows = query.data?.data ?? [];
  const filteredRows = clientTypeFilter ? rawRows.filter((row) => row.cabinType === cabinType) : rawRows;
  const total = clientTypeFilter ? filteredRows.length : (query.data?.meta.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayPage = Math.min(page, totalPages - 1);
  const rows = clientTypeFilter ? filteredRows.slice(displayPage * PAGE_SIZE, (displayPage + 1) * PAGE_SIZE) : rawRows;
  const pageNumbers = getPageItems(displayPage, totalPages);

  useEffect(() => {
    if (query.isSuccess && page > totalPages - 1) setPage(Math.max(0, totalPages - 1));
  }, [query.isSuccess, page, totalPages]);

  const hasFilters = Boolean(searchInput || cabinType || dateFilter !== 'all');
  const rangeStart = total > 0 ? displayPage * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min((displayPage + 1) * PAGE_SIZE, total);

  const selectTab = (next: StatusTab) => {
    if (next === status) return;
    setStatus(next);
    setPage(0);
  };

  const clearFilters = () => {
    setSearchInput('');
    setCabinType('');
    setDateFilter('all');
    setCustomFrom('');
    setCustomTo('');
    setPage(0);
    setSearchParams({}, { replace: true });
  };

  const dischargeMutation = useMutation({
    mutationFn: ({ id, notes }: { id: number; notes: string | null }) => admissionsApi.discharge(id, notes),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries();
      toast.success(`${updated.patientName} was discharged. Cabin ${updated.cabinNumber} is now available.`);
      setDischargeTarget(null);
      if (detail?.id === updated.id) setDetail(updated);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDischargeTarget(null);
    },
  });

  const openAdmit = () => {
    setPresetPatientId(null);
    setPresetCabinId(null);
    setAdmitOpen(true);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'patientName' || field === 'cabinNumber' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const closeActionMenu = () => setActionMenu(null);

  const sortLabelSx = (field: SortField) => {
    const active = sortBy === field;
    const defaultAdmittedSort = active && field === 'admittedAt' && sortOrder === 'desc';
    return {
      fontFamily: FONT,
      fontSize: 'inherit',
      fontWeight: 700,
      color: 'inherit',
      '&:hover': { color: NAVY },
      '&.Mui-active': { color: '#2F465E' },
      '& .MuiTableSortLabel-icon': { fontSize: 15, opacity: 0, color: '#64748B', transition: 'opacity 120ms ease' },
      '&:hover .MuiTableSortLabel-icon': { opacity: 0.45 },
      '&.Mui-active .MuiTableSortLabel-icon': { opacity: defaultAdmittedSort ? 0 : 1, color: TEAL },
    } as const;
  };

  const renderRowActions = (admission: Admission) => (
    <>
      <Tooltip title="View admission details" arrow>
        <IconButton size="small" aria-label={`View ${admission.admissionCode}`} onClick={() => setDetail(admission)} sx={rowIconBtnSx}>
          <Eye size={16} />
        </IconButton>
      </Tooltip>
      {!isDoctor && admission.status === 'admitted' && (
        <Button size="small" variant="outlined" onClick={() => setDischargeTarget(admission)} sx={rowDischargeBtnSx}>
          Discharge
        </Button>
      )}
      <Tooltip title="More actions" arrow>
        <IconButton
          size="small"
          aria-label={`More actions for admission ${admission.admissionCode}`}
          aria-haspopup="menu"
          aria-expanded={Boolean(actionMenu && actionMenu.admission.id === admission.id)}
          onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, admission })}
          sx={rowIconBtnSx}
        >
          <MoreVertical size={16} />
        </IconButton>
      </Tooltip>
    </>
  );

  const emptyState = (
    <EmptyState
      icon={BedDouble}
      title={hasFilters ? 'No admissions match these filters' : status === 'admitted' ? 'No current inpatient stays' : 'No discharged patients yet'}
      description={
        hasFilters
          ? 'Try a different search, date range or cabin type, or switch between current stays and discharged patients.'
          : status === 'admitted'
            ? 'Admit a patient into an available cabin to create the first inpatient stay.'
            : 'Discharged stays will appear here once patients complete their inpatient care.'
      }
      action={
        hasFilters ? (
          <Button variant="outlined" onClick={clearFilters}>
            Clear filters
          </Button>
        ) : status === 'admitted' && !isDoctor ? (
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={openAdmit} sx={{ ...solidButtonSx, height: 38 }}>
            Admit patient
          </Button>
        ) : undefined
      }
    />
  );

  const renderDateValue = (admission: Admission) => (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
      <CalendarDays size={15} style={{ color: '#64748B', flexShrink: 0 }} />
      <Typography component="span" sx={{ fontSize: '0.81rem', color: '#334155', whiteSpace: 'nowrap' }}>
        {formatDate(admission.admittedAt, 'd MMM yyyy')}
      </Typography>
    </Box>
  );

  const renderPatientCell = (admission: Admission) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
      <ProfileAvatar fullName={admission.patientName} photoPath={admission.patientPhotoPath} kind="patient" entityId={admission.patientId} size={40} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component={RouterLink}
          to={`/patients/${admission.patientId}`}
          sx={{
            display: 'block',
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: '0.86rem',
            color: NAVY,
            lineHeight: 1.35,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            '&:hover': { color: TEAL_DARK },
          }}
        >
          {admission.patientName}
        </Typography>
        <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.695rem', lineHeight: 1.45 }}>
          {admission.patientCode}
        </Typography>
      </Box>
    </Box>
  );

  const renderCabinCell = (admission: Admission) => (
    <>
      <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.845rem', color: NAVY, lineHeight: 1.35, whiteSpace: 'nowrap' }}>
        {admission.cabinNumber}
      </Typography>
      <Typography sx={{ fontSize: '0.75rem', color: MUTED, lineHeight: 1.45, mt: '1px' }}>{cabinTypeLabel(admission.cabinType)}</Typography>
    </>
  );

  return (
    <Box className="page-enter">
      {/* Page heading */}
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px 24px', flexWrap: 'wrap', mb: { xs: '18px', sm: '24px' } }}
      >
        <Box sx={{ minWidth: 0 }}>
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
            Admissions
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Manage inpatient stays and discharges.
          </Typography>
        </Box>
        {!isDoctor && (
          <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openAdmit} sx={solidButtonSx}>
            Admit patient
          </Button>
        )}
      </Box>

      {/* KPI cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '16px', sm: '20px' },
        }}
      >
        <AdmissionKpi label="Currently admitted" value={summary.admitted} icon={<BedDouble strokeWidth={1.75} />} color="#0E9388" />
        <AdmissionKpi label="Admissions today" value={admittedToday} icon={<CalendarPlus strokeWidth={1.75} />} color="#0C9A8D" />
        <AdmissionKpi label="Discharged patients" value={summary.discharged} icon={<DischargedIcon />} color="#2563EB" />
        <AdmissionKpi label="Available cabins" value={availableCabins} icon={<BedSingle strokeWidth={1.75} />} color="#0E9388" />
      </Box>

      {/* Patient admissions board */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: '16px', sm: '22px' }, pt: { xs: '16px', sm: '20px' }, pb: '8px' }}>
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
            Patient admissions
          </Typography>
        </Box>

        <Box sx={{ px: { xs: '16px', sm: '22px' }, pb: { xs: '14px', sm: '16px' }, display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px 12px', flexWrap: 'wrap' }}>
            {/* Status tabs */}
            <Box role="tablist" aria-label="Admission status" sx={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
              {([
                { value: 'admitted' as const, label: `Current stays (${summary.admitted})` },
                { value: 'discharged' as const, label: 'Discharged' },
              ]).map((tab) => {
                const active = status === tab.value;
                return (
                  <Button
                    key={tab.value}
                    role="tab"
                    aria-selected={active}
                    disableElevation
                    onClick={() => selectTab(tab.value)}
                    sx={{
                      minWidth: 0,
                      height: 38,
                      px: { xs: '13px', sm: '16px' },
                      borderRadius: '9px',
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.81rem',
                      whiteSpace: 'nowrap',
                      color: active ? '#FFFFFF' : '#475569',
                      backgroundColor: active ? '#0E9187' : '#FFFFFF',
                      border: active ? '1px solid #0E9187' : '1px solid #D6E1EA',
                      boxShadow: active ? '0 4px 10px rgba(14, 145, 135, 0.24)' : 'none',
                      '&:hover': { backgroundColor: active ? '#0B7A70' : '#F4F8FB', borderColor: active ? '#0B7A70' : '#B7C9D8' },
                      [compactDesktop]: { height: 36, px: '12px', fontSize: '0.77rem' },
                    }}
                  >
                    {tab.label}
                  </Button>
                );
              })}
            </Box>

            {/* Filters */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '9px',
                flexWrap: 'wrap',
                ml: { sm: 'auto' },
                width: { xs: '100%', sm: 'auto' },
                flex: { xs: '1 1 100%', sm: '1 1 auto' },
                justifyContent: { sm: 'flex-end' },
              }}
            >
              <TextField
                placeholder="Search patient or admission ID"
                value={searchInput}
                onChange={(event) => {
                  setSearchInput(event.target.value);
                  setPage(0);
                }}
                sx={[toolbarFieldSx, { width: { xs: '100%', sm: 262, lg: 300 }, [compactDesktop]: { width: 268 } }]}
                inputProps={{ 'aria-label': 'Search admissions' }}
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
              <TextField
                select
                value={cabinType}
                onChange={(event) => {
                  setCabinType(event.target.value);
                  setPage(0);
                }}
                sx={[toolbarFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 150, lg: 180 }, [compactDesktop]: { width: 148 } }]}
                SelectProps={{ displayEmpty: true }}
                inputProps={{ 'aria-label': 'Filter by cabin type' }}
              >
                <MenuItem value="">All cabin types</MenuItem>
                <MenuItem value="general">General</MenuItem>
                <MenuItem value="vip">VIP</MenuItem>
                <MenuItem value="icu">ICU</MenuItem>
              </TextField>
              <TextField
                select
                value={dateFilter}
                onChange={(event) => {
                  setDateFilter(event.target.value as DateFilter);
                  if (event.target.value !== 'custom') {
                    setCustomFrom('');
                    setCustomTo('');
                  }
                  setPage(0);
                }}
                sx={[dateSelectSx, { width: { xs: 'calc(50% - 5px)', sm: 150, lg: 174 }, [compactDesktop]: { width: 148 } }]}
                SelectProps={{ displayEmpty: true }}
                inputProps={{ 'aria-label': 'Filter by admission date' }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <CalendarDays size={15} />
                    </InputAdornment>
                  ),
                }}
              >
                <MenuItem value="all">All dates</MenuItem>
                <MenuItem value="today">Today</MenuItem>
                <MenuItem value="7d">Last 7 days</MenuItem>
                <MenuItem value="30d">Last 30 days</MenuItem>
                <MenuItem value="custom">Custom range</MenuItem>
              </TextField>
              {hasFilters && (
                <Tooltip title="Reset filters" arrow>
                  <IconButton size="small" aria-label="Reset filters" onClick={clearFilters} sx={rowIconBtnSx}>
                    <RotateCcw size={15} />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          </Box>

          {dateFilter === 'custom' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: { sm: 'flex-end' } }}>
              <TextField
                label="From date"
                type="date"
                size="small"
                value={customFrom}
                onChange={(event) => {
                  const next = event.target.value;
                  setCustomFrom(next);
                  if (next && customTo && next > customTo) setCustomTo('');
                  setPage(0);
                }}
                InputLabelProps={{ shrink: true }}
                inputProps={{ 'aria-label': 'From date', max: customTo || today }}
                sx={dateRangeFieldSx}
              />
              <TextField
                label="To date"
                type="date"
                size="small"
                value={customTo}
                onChange={(event) => {
                  const next = event.target.value;
                  setCustomTo(next);
                  if (next && customFrom && next < customFrom) setCustomFrom('');
                  setPage(0);
                }}
                InputLabelProps={{ shrink: true }}
                inputProps={{ 'aria-label': 'To date', min: customFrom || undefined }}
                sx={dateRangeFieldSx}
              />
            </Box>
          )}
        </Box>

        {query.isError ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>
            <ErrorState title="Admissions could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
          </Box>
        ) : query.isLoading ? (
          <>
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <Table aria-label="Admissions loading">
                <TableBody>
                  <TableSkeletonRows rows={6} columns={6} />
                </TableBody>
              </Table>
            </Box>
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <Box key={index} sx={{ px: { xs: '16px', md: '20px' }, py: '15px', borderBottom: index === 3 ? 0 : '1px solid #EDF2F7', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Skeleton variant="circular" width={40} height={40} />
                  <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="50%" height={20} />
                    <Skeleton variant="text" width="32%" height={16} />
                  </Box>
                  <Skeleton variant="rounded" width={78} height={28} />
                </Box>
              ))}
            </Box>
          </>
        ) : rows.length === 0 ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>{emptyState}</Box>
        ) : (
          <>
            {/* Desktop table */}
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <TableContainer>
                <Table sx={{ tableLayout: 'fixed', width: '100%', borderCollapse: 'separate', borderSpacing: 0 }} aria-label="Admissions records">
                  <TableHead>
                    <TableRow>
                      <TableCell
                        sortDirection={sortBy === 'patientName' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '23%', pl: '14px', borderRadius: '8px 0 0 8px' }}
                      >
                        <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleSort('patientName')} sx={sortLabelSx('patientName')}>
                          Patient
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'cabinNumber' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '15%' }}
                      >
                        <TableSortLabel active={sortBy === 'cabinNumber'} direction={sortBy === 'cabinNumber' ? sortOrder : 'asc'} onClick={() => handleSort('cabinNumber')} sx={sortLabelSx('cabinNumber')}>
                          Cabin
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'admittedAt' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '15%' }}
                      >
                        <TableSortLabel active={sortBy === 'admittedAt'} direction={sortBy === 'admittedAt' ? sortOrder : 'asc'} onClick={() => handleSort('admittedAt')} sx={sortLabelSx('admittedAt')}>
                          Admitted on
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '12%' }}>Length of stay</TableCell>
                      <TableCell
                        sortDirection={sortBy === 'status' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '13%' }}
                      >
                        <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleSort('status')} sx={sortLabelSx('status')}>
                          Status
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '22%', pr: '12px', borderRadius: '0 8px 8px 0' }}>
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((admission) => (
                      <TableRow
                        key={admission.id}
                        hover
                        sx={{
                          '&:last-of-type td': { borderBottom: 0 },
                          '&:hover': { backgroundColor: '#F8FBFC' },
                          transition: 'background-color 120ms ease',
                        }}
                      >
                        <TableCell sx={{ ...bodyCellSx, pl: '14px' }}>{renderPatientCell(admission)}</TableCell>
                        <TableCell sx={bodyCellSx}>{renderCabinCell(admission)}</TableCell>
                        <TableCell sx={bodyCellSx}>{renderDateValue(admission)}</TableCell>
                        <TableCell sx={bodyCellSx}>
                          <Typography sx={{ fontSize: '0.81rem', color: '#334155', fontWeight: 500, whiteSpace: 'nowrap' }}>{lengthOfStayLabel(admission, today)}</Typography>
                        </TableCell>
                        <TableCell sx={bodyCellSx}>
                          <AdmissionStatusPill status={admission.status} />
                        </TableCell>
                        <TableCell sx={{ ...bodyCellSx, pr: '12px', whiteSpace: 'nowrap' }}>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>{renderRowActions(admission)}</Box>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Tablet / mobile cards */}
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
                {rows.map((admission, index) => (
                  <Box
                    key={admission.id}
                    sx={{
                      px: { xs: '16px', md: '20px' },
                      py: '14px',
                      borderBottom: '1px solid #EDF2F7',
                      borderRight: { md: index % 2 === 0 ? '1px solid #EDF2F7' : 'none' },
                      '&:last-of-type': { borderBottom: 0 },
                      minWidth: 0,
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                      {renderPatientCell(admission)}
                      <Box sx={{ ml: 'auto', flexShrink: 0 }}>
                        <AdmissionStatusPill status={admission.status} />
                      </Box>
                    </Box>
                    <Box sx={{ mt: '12px', pl: '51px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 12px' }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: MUTED, lineHeight: 1.4 }}>Cabin</Typography>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.81rem', color: NAVY, lineHeight: 1.4 }}>
                          {admission.cabinNumber} <Box component="span" sx={{ fontWeight: 500, color: MUTED }}>· {cabinTypeLabel(admission.cabinType)}</Box>
                        </Typography>
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: MUTED, lineHeight: 1.4 }}>Length of stay</Typography>
                        <Typography sx={{ fontSize: '0.81rem', color: '#334155', fontWeight: 500, lineHeight: 1.4 }}>{lengthOfStayLabel(admission, today)}</Typography>
                      </Box>
                      <Box sx={{ gridColumn: '1 / -1', minWidth: 0 }}>
                        <Typography sx={{ fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: MUTED, lineHeight: 1.4 }}>Admitted on</Typography>
                        {renderDateValue(admission)}
                      </Box>
                    </Box>
                    <Box sx={{ mt: '12px', pl: '51px', display: 'flex', alignItems: 'center', gap: '7px' }}>
                      {!isDoctor && admission.status === 'admitted' && (
                        <Button size="small" variant="outlined" onClick={() => setDischargeTarget(admission)} sx={{ ...rowDischargeBtnSx, flex: 1 }}>
                          Discharge
                        </Button>
                      )}
                      <Tooltip title="View admission details" arrow>
                        <IconButton size="small" aria-label={`View ${admission.admissionCode}`} onClick={() => setDetail(admission)} sx={rowIconBtnSx}>
                          <Eye size={16} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="More actions" arrow>
                        <IconButton
                          size="small"
                          aria-label={`More actions for admission ${admission.admissionCode}`}
                          aria-haspopup="menu"
                          aria-expanded={Boolean(actionMenu && actionMenu.admission.id === admission.id)}
                          onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, admission })}
                          sx={rowIconBtnSx}
                        >
                          <MoreVertical size={16} />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </Box>
                ))}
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
                  py: '13px',
                  borderTop: '1px solid #EDF2F7',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: '0.785rem' }} aria-live="polite">
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {rangeStart} – {rangeEnd}
                  </Box>{' '}
                  of{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {total}
                  </Box>{' '}
                  {status === 'admitted' ? 'active' : 'discharged'} admission{total === 1 ? '' : 's'}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px', ml: { sm: 'auto' } }} role="navigation" aria-label="Admissions pagination">
                  <IconButton
                    size="small"
                    aria-label="Previous page"
                    disabled={displayPage === 0}
                    onClick={() => setPage((current) => Math.max(0, current - 1))}
                    sx={pageButtonSx}
                  >
                    <ChevronLeft size={16} />
                  </IconButton>
                  {pageNumbers.map((item) =>
                    typeof item === 'number' ? (
                      <Button
                        key={item}
                        size="small"
                        aria-label={`Page ${item + 1}`}
                        aria-current={item === displayPage ? 'page' : undefined}
                        onClick={() => setPage(item)}
                        sx={{
                          minWidth: 32,
                          width: 32,
                          height: 32,
                          p: 0,
                          borderRadius: '8px',
                          border: '1px solid',
                          borderColor: item === displayPage ? TEAL : '#DCE5ED',
                          backgroundColor: item === displayPage ? '#0E9187' : '#FFFFFF',
                          color: item === displayPage ? '#FFFFFF' : '#334155',
                          fontFamily: FONT,
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          boxShadow: item === displayPage ? '0 4px 10px rgba(14, 145, 135, 0.24)' : 'none',
                          '&:hover': {
                            backgroundColor: item === displayPage ? TEAL_DARK : '#F4F8FB',
                            borderColor: item === displayPage ? TEAL_DARK : '#C4D3E0',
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
                    disabled={displayPage >= totalPages - 1}
                    onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                    sx={pageButtonSx}
                  >
                    <ChevronRight size={16} />
                  </IconButton>
                </Box>
              </Box>
            )}
          </>
        )}
      </Card>

      {/* Contextual overflow menu */}
      <Menu
        anchorEl={actionMenu?.anchorEl ?? null}
        open={Boolean(actionMenu)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': actionMenu ? `Actions for ${actionMenu.admission.admissionCode}` : 'Admission actions' }}
        PaperProps={{
          sx: {
            mt: '4px',
            minWidth: 214,
            borderRadius: '10px',
            border: `1px solid ${BORDER}`,
            boxShadow: '0 10px 30px rgba(16, 38, 60, 0.14)',
          },
        }}
      >
        {actionMenu && (
          <>
            <MenuItem
              aria-label={`View details ${actionMenu.admission.admissionCode}`}
              onClick={() => {
                const target = actionMenu.admission;
                closeActionMenu();
                setDetail(target);
              }}
              sx={menuItemSx}
            >
              <Eye size={15} /> View admission details
            </MenuItem>
            <MenuItem
              component={RouterLink}
              to={`/patients/${actionMenu.admission.patientId}`}
              onClick={closeActionMenu}
              sx={menuItemSx}
            >
              <UserRound size={15} /> Open patient profile
            </MenuItem>
            {!isDoctor && actionMenu.admission.invoiceId && (
              <MenuItem
                component={RouterLink}
                to={`/billing?invoice=${actionMenu.admission.invoiceId}`}
                onClick={closeActionMenu}
                sx={menuItemSx}
              >
                <ReceiptText size={15} /> Open invoice {actionMenu.admission.invoiceNumber}
              </MenuItem>
            )}
            {!isDoctor && actionMenu.admission.status === 'admitted' && [
              <Divider key="divider" sx={{ my: '4px' }} />,
              <MenuItem
                key="discharge"
                aria-label={`Discharge ${actionMenu.admission.patientName}`}
                onClick={() => {
                  const target = actionMenu.admission;
                  closeActionMenu();
                  setDischargeTarget(target);
                }}
                sx={menuItemSx}
              >
                <LogOut size={15} /> Discharge patient
              </MenuItem>,
            ]}
          </>
        )}
      </Menu>

      <AdmitPatientDrawer
        open={admitOpen && !isDoctor}
        presetPatientId={presetPatientId}
        presetCabinId={presetCabinId}
        onClose={closeAdmit}
        onSaved={() => {
          clearEntryParams();
          setStatus('admitted');
          setPage(0);
        }}
      />

      <AdmissionDetailDrawer
        admission={detail}
        canManage={!isDoctor}
        onClose={() => setDetail(null)}
        onDischarge={(admission) => {
          setDetail(null);
          setDischargeTarget(admission);
        }}
      />

      <DischargeDialog
        admission={dischargeTarget}
        loading={dischargeMutation.isPending}
        onClose={() => setDischargeTarget(null)}
        onConfirm={(notes) => dischargeTarget && dischargeMutation.mutate({ id: dischargeTarget.id, notes })}
      />
    </Box>
  );
}
