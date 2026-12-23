import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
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
  Activity,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Stethoscope,
  UserRound,
  X,
  XCircle,
} from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { SideDrawer } from '../../components/common/SideDrawer';
import { DetailItem } from '../../components/common/DetailItem';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { OperationFormDrawer } from '../../features/operations/OperationFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { doctorsApi, operationsApi } from '../../services/clinical';
import type { Doctor, Operation } from '../../types';
import { doctorName, durationBetween, formatDate, formatDateTime, formatDuration, formatTime, initials, todayISO } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';
import { useAuth } from '../../contexts/AuthContext';

type OperationTab = 'upcoming' | 'completed' | 'cancelled' | 'all';
type SortField = 'operationDate' | 'operationName' | 'patientName' | 'doctorName' | 'cost' | 'status';
type StatusAction = 'completed' | 'cancelled';

const PAGE_SIZE = 6;

const ACTION_COPY: Record<StatusAction, { title: string; description: string; confirmLabel: string }> = {
  completed: {
    title: 'Mark operation completed?',
    description: 'The procedure is recorded as completed. Completed operations are final and can be added to inpatient invoices as operation charges when they fall within the stay dates.',
    confirmLabel: 'Mark completed',
  },
  cancelled: {
    title: 'Cancel this operation?',
    description: 'The theatre slot is released from active scheduling and the operation becomes read-only. The hospital team will be notified. The record is preserved in the cancelled list.',
    confirmLabel: 'Cancel operation',
  },
};

/* ------------------------------------------------------------------ */
/* Surgical operations design tokens — shared with the redesigned      */
/* Dashboard, Analytics, Appointments, Doctors, Patients, Cabins and   */
/* Admissions pages.                                                   */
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
  py: '11px',
  px: '10px',
  borderBottom: 'none',
  backgroundColor: '#F1F5F9',
  whiteSpace: 'nowrap',
  [compactDesktop]: { fontSize: '0.625rem', letterSpacing: '0.06em', px: '6px', py: '10px' },
} as const;

const bodyCellSx = {
  py: '10px',
  px: '10px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
  [compactDesktop]: { py: '9px', px: '6px' },
} as const;

const sortLabelSx = {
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
  '&.Mui-active .MuiTableSortLabel-icon': { opacity: 1, color: TEAL },
} as const;

const iconActionSx = {
  width: 30,
  height: 30,
  borderRadius: '8px',
  color: '#51657B',
  '&:hover': { backgroundColor: '#EEF5F8', color: NAVY },
  '& svg': { width: 16, height: 16 },
  [compactDesktop]: { width: 25, height: 25, '& svg': { width: 14.5, height: 14.5 } },
} as const;

const menuItemSx = {
  fontSize: '0.8rem',
  fontWeight: 600,
  color: '#334155',
  gap: '9px',
  '& svg': { flexShrink: 0, color: '#64748B' },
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

/** Format "08:00"–"10:00" as "8:00–10:00 AM" (or full AM/PM when they differ). */
function formatTimeRange(start: string, end: string): string {
  const startLabel = formatTime(start);
  const endLabel = formatTime(end);
  const [startClock, startPeriod] = startLabel.split(' ');
  const [endClock, endPeriod] = endLabel.split(' ');
  if (startPeriod && startPeriod === endPeriod) return `${startClock}–${endClock} ${endPeriod}`;
  return `${startLabel}–${endLabel}`;
}

interface OperationKpiProps {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  compactValue?: boolean;
}

function OperationKpi({ label, value, icon, compactValue = false }: OperationKpiProps) {
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '10px', sm: '14px' },
        px: { xs: '12px', sm: '17px', lg: '20px' },
        py: { xs: '13px', sm: '16px', lg: '18px' },
        minWidth: 0,
        minHeight: { xs: 82, lg: 98 },
        [compactDesktop]: { gap: '11px', px: '14px', py: '15px', minHeight: 92 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: { xs: 36, sm: 42, lg: 46 },
          height: { xs: 36, sm: 42, lg: 46 },
          borderRadius: '11px',
          backgroundColor: '#E7F6F0',
          color: '#0E9388',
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
            [compactDesktop]: { fontSize: '0.605rem', letterSpacing: '0.05em' },
          }}
        >
          {label}
        </Typography>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: compactValue
              ? { xs: '1.22rem', sm: '1.42rem', lg: '1.64rem' }
              : { xs: '1.62rem', sm: '1.85rem', lg: '2rem' },
            lineHeight: 1.12,
            letterSpacing: '-0.03em',
            color: NAVY,
            mt: { xs: '4px', lg: '5px' },
            whiteSpace: 'nowrap',
            fontVariantNumeric: 'tabular-nums',
            [compactDesktop]: { fontSize: compactValue ? '1.46rem' : '1.82rem', mt: '3px' },
          }}
        >
          {value}
        </Typography>
      </Box>
    </Card>
  );
}

function OperationStatusPill({ status }: { status: string }) {
  const tone = TONE_COLORS[statusTone(status)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: 27,
        px: '9px',
        borderRadius: '6px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.755rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        [compactDesktop]: { height: 24, px: '7px', gap: '5px', fontSize: '0.685rem' },
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 5.5, height: 5.5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

interface OperationDetailDrawerProps {
  operation: Operation | null;
  doctor: Doctor | undefined;
  onClose: () => void;
  onEdit: (operation: Operation) => void;
  onStatus: (operation: Operation, nextStatus: StatusAction) => void;
  canManage?: boolean;
}

function OperationDetailDrawer({ operation, doctor, onClose, onEdit, onStatus, canManage = true }: OperationDetailDrawerProps) {
  const { user } = useAuth();
  if (!operation) return null;
  const canViewClinicalNotes = user?.role !== 'staff';
  const minutes = Math.max(0, durationBetween(operation.startTime, operation.endTime));
  const scheduled = operation.status === 'scheduled';
  return (
    <SideDrawer
      open={Boolean(operation)}
      onClose={onClose}
      title={operation.operationCode}
      subtitle={operation.operationName}
      width={540}
      footer={
        <>
          <Button color="inherit" variant="outlined" onClick={onClose}>
            Close
          </Button>
          {scheduled && canManage && (
            <>
              <Button
                color="error"
                variant="outlined"
                startIcon={<XCircle size={15} />}
                onClick={() => onStatus(operation, 'cancelled')}
                sx={{ borderColor: '#F3C6C6', '&:hover': { borderColor: '#DC2626', backgroundColor: '#FEF2F2' } }}
              >
                Cancel operation
              </Button>
              <Button
                variant="outlined"
                startIcon={<CheckCircle2 size={15} />}
                onClick={() => onStatus(operation, 'completed')}
                sx={{
                  borderColor: '#0F9388',
                  color: '#0B746C',
                  fontWeight: 700,
                  '&:hover': { borderColor: '#0B7A70', backgroundColor: '#F1FAF8' },
                }}
              >
                Mark completed
              </Button>
              <Button variant="contained" startIcon={<Pencil size={14} />} onClick={() => onEdit(operation)}>
                Edit operation
              </Button>
            </>
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2.25, flexWrap: 'wrap' }}>
        <OperationStatusPill status={operation.status} />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Recorded {formatDateTime(operation.createdAt)}
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          gap: '15px 18px',
          p: '16px',
          mb: 2.25,
          borderRadius: '12px',
          border: `1px solid ${BORDER}`,
          backgroundColor: '#F8FBFC',
        }}
      >
        <DetailItem label="Procedure">{operation.operationName}</DetailItem>
        {canManage && operation.cost && (
          <DetailItem label="Procedure cost">
            <Box component="span" className="mono" sx={{ fontWeight: 700 }}>{formatMoney(operation.cost)}</Box>
          </DetailItem>
        )}
        <DetailItem label="Date">{formatDate(operation.operationDate, 'EEEE, d MMMM yyyy')}</DetailItem>
        <DetailItem label="Theatre slot">{formatTimeRange(operation.startTime, operation.endTime)}</DetailItem>
        <DetailItem label="Duration">{formatDuration(minutes)}</DetailItem>
        <DetailItem label="Operation code"><span className="mono">{operation.operationCode}</span></DetailItem>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '14px', mb: 2.25 }}>
        <Box sx={{ p: '14px', borderRadius: '12px', border: `1px solid ${BORDER}`, backgroundColor: '#FFFFFF' }}>
          <Typography sx={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: MUTED, mb: '9px' }}>
            Patient
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <ProfileAvatar fullName={operation.patientName} photoPath={operation.patientPhotoPath} kind="patient" entityId={operation.patientId} size={38} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.84rem', color: NAVY, lineHeight: 1.35 }} noWrap>
                {operation.patientName}
              </Typography>
              <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.69rem' }}>
                {operation.patientCode}
              </Typography>
            </Box>
          </Box>
          <Button component={RouterLink} to={`/patients/${operation.patientId}`} size="small" endIcon={<UserRound size={13} />} sx={{ mt: 1.1, px: 0, fontSize: '0.76rem', fontWeight: 600 }}>
            Open patient profile
          </Button>
        </Box>
        <Box sx={{ p: '14px', borderRadius: '12px', border: `1px solid ${BORDER}`, backgroundColor: '#FFFFFF' }}>
          <Typography sx={{ fontSize: '0.64rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: MUTED, mb: '9px' }}>
            Surgeon
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <DoctorAvatar fullName={doctorName(operation.doctorName)} photoPath={doctor?.photoPath ?? null} size={38} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.84rem', color: NAVY, lineHeight: 1.35 }} noWrap>
                {doctorName(operation.doctorName)}
              </Typography>
              <Typography sx={{ fontSize: '0.71rem', color: MUTED, display: 'block', lineHeight: 1.4 }} noWrap>
                {doctor?.specialization ?? operation.doctorSpecialization}
              </Typography>
            </Box>
          </Box>
          <Button component={RouterLink} to={`/doctors/${operation.doctorId}`} size="small" endIcon={<Stethoscope size={13} />} sx={{ mt: 1.1, px: 0, fontSize: '0.76rem', fontWeight: 600 }}>
            Open surgeon profile
          </Button>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
        <DetailItem label="Recorded by">{operation.createdByName || 'System'}</DetailItem>
        <DetailItem label="Last updated">{formatDateTime(operation.updatedAt)}</DetailItem>
        {canViewClinicalNotes && (
          <DetailItem label="Pre-operative notes" span={2}>{operation.notes || 'No pre-operative notes recorded.'}</DetailItem>
        )}
      </Box>
    </SideDrawer>
  );
}

export default function OperationsPage() {
  useDocumentTitle('Surgical operations');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDoctor } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<OperationTab>('upcoming');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [doctorId, setDoctorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [sortBy, setSortBy] = useState<SortField>('operationDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Operation | null>(null);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Operation | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ operation: Operation; nextStatus: StatusAction } | null>(null);

  const fromDateRef = useRef<HTMLInputElement>(null);
  const toDateRef = useRef<HTMLInputElement>(null);

  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'filter-list'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'fullName', sortOrder: 'asc', includeArchived: true }),
    staleTime: 60_000,
  });
  const doctors = doctorsQuery.data?.data ?? [];
  const doctorById = useMemo(() => new Map(doctors.map((doctor) => [doctor.id, doctor])), [doctors]);

  // Deep link support: /operations?new=1&patientId=…
  useEffect(() => {
    if (isDoctor) return;
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      setEditing(null);
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setFormOpen(true);
    }
  }, [searchParams, isDoctor]);

  const effectiveFrom = from || (tab === 'upcoming' && !to ? todayISO() : '');
  const statusParam = tab === 'upcoming' ? 'scheduled' : tab === 'all' ? '' : tab;

  const params = {
    search: search || undefined,
    status: statusParam || undefined,
    doctorId: doctorId || undefined,
    from: effectiveFrom || undefined,
    to: to || undefined,
    page: page + 1,
    limit: PAGE_SIZE,
    sortBy,
    sortOrder,
  };

  const query = useQuery({
    queryKey: ['operations', params],
    queryFn: () => operationsApi.list(params),
  });

  const summaryQuery = useQuery({
    queryKey: ['operations', 'summary-counts'],
    queryFn: () => operationsApi.list({ page: 1, limit: 1 }),
    staleTime: 15_000,
  });
  const summary = summaryQuery.data?.meta.summary ?? query.data?.meta.summary;

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: StatusAction }) => operationsApi.changeStatus(id, nextStatus),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries();
      toast.success(`Operation ${updated.operationCode} marked ${updated.status}.`);
      setStatusTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setStatusTarget(null);
    },
  });

  const rows = query.data?.data ?? [];
  const meta = query.data?.meta;
  const total = meta?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const displayPage = Math.min(page, totalPages - 1);
  const pageNumbers = getPageItems(displayPage, totalPages);
  const rangeStart = total > 0 ? displayPage * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min((displayPage + 1) * PAGE_SIZE, total);
  const hasFilters = Boolean(searchInput || doctorId || from || to);

  useEffect(() => {
    if (query.isSuccess && page > totalPages - 1) setPage(Math.max(0, totalPages - 1));
  }, [query.isSuccess, page, totalPages]);

  const resetFilters = () => {
    setSearchInput('');
    setDoctorId('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const switchTab = (next: OperationTab) => {
    setTab(next);
    setPage(0);
    setSortBy('operationDate');
    setSortOrder(next === 'upcoming' ? 'asc' : 'desc');
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'cost' || field === 'operationDate' ? 'desc' : 'asc');
    }
    setPage(0);
  };

  const openCreate = () => {
    setEditing(null);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const openEdit = (operation: Operation) => {
    setEditing(operation);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setPresetPatientId(null);
    if (searchParams.has('new') || searchParams.has('patientId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      setSearchParams(next, { replace: true });
    }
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

  const copy = statusTarget ? ACTION_COPY[statusTarget.nextStatus] : null;
  const scheduledCount = summary?.scheduled ?? 0;
  const completedCount = summary?.completed ?? 0;
  const cancelledCount = summary?.cancelled ?? 0;
  const completedValue = summary?.completedValue ?? '0.00';

  const renderActions = (operation: Operation) => {
    const scheduled = operation.status === 'scheduled';
    return (
      <>
        <Tooltip title="View operation details" arrow>
          <IconButton size="small" aria-label={`View ${operation.operationCode}`} onClick={() => setDetail(operation)} sx={iconActionSx}>
            <Eye size={16} />
          </IconButton>
        </Tooltip>
        {scheduled && !isDoctor && (
          <>
            <Tooltip title="Edit operation" arrow>
              <IconButton size="small" aria-label={`Edit ${operation.operationCode}`} onClick={() => openEdit(operation)} sx={iconActionSx}>
                <Pencil size={15} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Mark completed" arrow>
              <IconButton
                size="small"
                aria-label={`Mark ${operation.operationCode} completed`}
                onClick={() => setStatusTarget({ operation, nextStatus: 'completed' })}
                sx={{ ...iconActionSx, color: '#16803C', '&:hover': { backgroundColor: '#ECFDF3', color: '#0F6B30' } }}
              >
                <CheckCircle2 size={17} />
              </IconButton>
            </Tooltip>
            <Tooltip title="Cancel operation" arrow>
              <IconButton
                size="small"
                aria-label={`Cancel ${operation.operationCode}`}
                onClick={() => setStatusTarget({ operation, nextStatus: 'cancelled' })}
                sx={{ ...iconActionSx, color: '#DC2626', '&:hover': { backgroundColor: '#FEF2F2', color: '#B91C1C' } }}
              >
                <XCircle size={17} />
              </IconButton>
            </Tooltip>
          </>
        )}
      </>
    );
  };

  const renderPatientCell = (operation: Operation) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '8px', lg: '9px' }, minWidth: 0 }}>
      <ProfileAvatar fullName={operation.patientName} photoPath={operation.patientPhotoPath} kind="patient" entityId={operation.patientId} size={38} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component={RouterLink}
          to={`/patients/${operation.patientId}`}
          title={operation.patientName}
          sx={{
            display: 'block',
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: { xs: '0.86rem', lg: '0.845rem' },
            color: NAVY,
            lineHeight: 1.35,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            '&:hover': { color: TEAL_DARK },
            [compactDesktop]: { fontSize: '0.765rem' },
          }}
        >
          {operation.patientName}
        </Typography>
        <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: { xs: '0.695rem', lg: '0.685rem' }, lineHeight: 1.45, [compactDesktop]: { fontSize: '0.62rem' } }}>
          {operation.patientCode}
        </Typography>
      </Box>
    </Box>
  );

  const renderSurgeonCell = (operation: Operation) => {
    const doctor = doctorById.get(operation.doctorId);
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '8px', lg: '9px' }, minWidth: 0 }}>
        <DoctorAvatar
          fullName={doctorName(operation.doctorName)}
          photoPath={doctor?.photoPath ?? null}
          size={38}
          sx={{ width: { xs: 36, lg: 38 }, height: { xs: 36, lg: 38 }, [compactDesktop]: { width: 32, height: 32, fontSize: 11 } }}
        />
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component={RouterLink}
            to={`/doctors/${operation.doctorId}`}
            title={doctorName(operation.doctorName)}
            sx={{
              display: 'block',
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: { xs: '0.845rem', lg: '0.835rem' },
              color: NAVY,
              lineHeight: 1.35,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              '&:hover': { color: TEAL_DARK },
              [compactDesktop]: { fontSize: '0.745rem' },
            }}
          >
            {doctorName(operation.doctorName)}
          </Typography>
          <Typography
            title={doctor?.specialization ?? operation.doctorSpecialization}
            sx={{
              fontSize: { xs: '0.735rem', lg: '0.725rem' },
              color: MUTED,
              display: 'block',
              lineHeight: 1.45,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              [compactDesktop]: { fontSize: '0.655rem' },
            }}
          >
            {doctor?.specialization ?? operation.doctorSpecialization}
          </Typography>
        </Box>
      </Box>
    );
  };

  const emptyState = (
    <EmptyState
      icon={Activity}
      title={hasFilters ? 'No operations match these filters' : tab !== 'all' ? 'No operations match this view' : 'No operations scheduled yet'}
      description={
        hasFilters
          ? 'Try a different tab, date range, surgeon or search term.'
          : 'Schedule a surgical procedure with an available surgeon and a conflict-free theatre slot.'
      }
      action={
        hasFilters ? (
          <Button variant="outlined" onClick={resetFilters}>
            Clear filters
          </Button>
        ) : !isDoctor ? (
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate} sx={{ ...solidButtonSx, height: 38 }}>
            Schedule operation
          </Button>
        ) : undefined
      }
    />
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
            Theatre scheduling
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
            Surgical operations
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Schedule and manage surgical procedures.
          </Typography>
        </Box>
        {!isDoctor && (
          <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openCreate} sx={solidButtonSx}>
            Schedule operation
          </Button>
        )}
      </Box>

      {/* KPI cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: isDoctor ? { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' } : { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '16px', sm: '20px' },
        }}
      >
        <OperationKpi label="Scheduled" value={scheduledCount} icon={<CalendarDays strokeWidth={1.8} />} />
        <OperationKpi label="Completed" value={completedCount} icon={<CheckCircle2 strokeWidth={1.8} />} />
        {!isDoctor && <OperationKpi label="Completed procedure value" value={formatMoney(completedValue)} icon={<Coins strokeWidth={1.8} />} compactValue />}
        <OperationKpi label="Cancelled" value={cancelledCount} icon={<XCircle strokeWidth={1.8} />} />
      </Box>

      {/* Operation schedule */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: '16px', sm: '22px' }, pt: { xs: '16px', sm: '20px' }, pb: '6px' }}>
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
            Operation schedule
          </Typography>
        </Box>

        <Box sx={{ px: { xs: '16px', sm: '22px' } }}>
          <Tabs
            value={tab}
            onChange={(_event, next: OperationTab) => switchTab(next)}
            variant="scrollable"
            scrollButtons="auto"
            allowScrollButtonsMobile
            aria-label="Filter operations by status"
            sx={{
              minHeight: 43,
              borderBottom: '1px solid #E2EAF1',
              '& .MuiTabs-indicator': { backgroundColor: TEAL, height: 2.5, borderRadius: 2 },
              '& .MuiTab-root': {
                textTransform: 'none',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: '0.875rem',
                color: '#53677D',
                minHeight: 43,
                minWidth: 0,
                px: '2px',
                mr: { xs: '22px', sm: '30px' },
                '&.Mui-selected': { color: '#0B7A70' },
                '&:hover': { color: NAVY },
                [compactDesktop]: { fontSize: '0.82rem', mr: '22px' },
              },
            }}
          >
            <Tab value="upcoming" label={`Upcoming (${scheduledCount})`} sx={{ minWidth: 0 }} />
            <Tab value="completed" label={`Completed (${completedCount})`} sx={{ minWidth: 0 }} />
            <Tab value="cancelled" label={`Cancelled (${cancelledCount})`} sx={{ minWidth: 0 }} />
            <Tab value="all" label="All operations" sx={{ minWidth: 0 }} />
          </Tabs>
        </Box>

        {/* Filter bar */}
        <Box
          sx={{
            px: { xs: '16px', sm: '22px' },
            py: { xs: '12px', sm: '15px' },
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <TextField
            placeholder="Search procedure or patient"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
            sx={[toolbarFieldSx, { width: { xs: '100%', sm: 250, lg: 270 }, [compactDesktop]: { width: 256 } }]}
            inputProps={{ 'aria-label': 'Search operations' }}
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
            value={doctorId}
            onChange={(event) => {
              setDoctorId(event.target.value);
              setPage(0);
            }}
            sx={[toolbarFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 146, lg: 170 }, [compactDesktop]: { width: 148 } }]}
            SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
            inputProps={{ 'aria-label': 'Filter by surgeon' }}
          >
            <MenuItem value="">All surgeons</MenuItem>
            {doctors.map((doctor) => (
              <MenuItem key={doctor.id} value={String(doctor.id)}>
                {doctorName(doctor.fullName)}
              </MenuItem>
            ))}
          </TextField>

          {/* Combined from/to date range */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              height: 40,
              width: { xs: '100%', sm: 304, lg: 360 },
              px: '12px',
              borderRadius: '9px',
              border: '1px solid #D6E1EA',
              backgroundColor: '#FFFFFF',
              transition: 'border-color 140ms ease, box-shadow 140ms ease',
              '&:focus-within': { borderColor: TEAL, boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
              [compactDesktop]: { width: 312 },
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="label" htmlFor="operations-from-date" sx={{ display: 'block', fontFamily: FONT, fontSize: '0.655rem', fontWeight: 700, color: '#475569', lineHeight: 1.25 }}>
                From date
              </Typography>
              <Box
                component="input"
                id="operations-from-date"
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
              <Typography component="label" htmlFor="operations-to-date" sx={{ display: 'block', fontFamily: FONT, fontSize: '0.655rem', fontWeight: 700, color: '#475569', lineHeight: 1.25 }}>
                To date
              </Typography>
              <Box
                component="input"
                id="operations-to-date"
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

          {hasFilters && (
            <Tooltip title="Reset filters" arrow>
              <IconButton
                size="small"
                aria-label="Reset filters"
                onClick={resetFilters}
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

        {query.isError ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>
            <ErrorState title="Operations could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
          </Box>
        ) : query.isLoading ? (
          <>
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <Table aria-label="Surgical operations loading">
                <TableBody>
                  <TableSkeletonRows rows={5} columns={isDoctor ? 6 : 7} />
                </TableBody>
              </Table>
            </Box>
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              {Array.from({ length: 4 }).map((_, index) => (
                <Box key={index} sx={{ px: { xs: '16px', md: '20px' }, py: '15px', borderBottom: index === 3 ? 0 : '1px solid #EDF2F7', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="65%" height={20} />
                    <Skeleton variant="text" width="35%" height={16} />
                  </Box>
                  <Skeleton variant="rounded" width={78} height={26} />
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
                <Table sx={{ tableLayout: 'fixed', width: '100%', borderCollapse: 'separate', borderSpacing: 0 }} aria-label="Surgical operations">
                  <TableHead>
                    <TableRow>
                      <TableCell
                        sortDirection={sortBy === 'operationName' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '19%', pl: '12px', borderRadius: '8px 0 0 8px', [compactDesktop]: { pl: '8px' } }}
                      >
                        <TableSortLabel active={sortBy === 'operationName'} direction={sortBy === 'operationName' ? sortOrder : 'asc'} onClick={() => handleSort('operationName')} sx={sortLabelSx}>
                          Procedure
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'patientName' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '15.5%' }}
                      >
                        <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleSort('patientName')} sx={sortLabelSx}>
                          Patient
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'doctorName' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '19%' }}
                      >
                        <TableSortLabel active={sortBy === 'doctorName'} direction={sortBy === 'doctorName' ? sortOrder : 'asc'} onClick={() => handleSort('doctorName')} sx={sortLabelSx}>
                          Surgeon
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'operationDate' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '13.5%' }}
                      >
                        <TableSortLabel active={sortBy === 'operationDate'} direction={sortBy === 'operationDate' ? sortOrder : 'asc'} onClick={() => handleSort('operationDate')} sx={sortLabelSx}>
                          Date &amp; time
                        </TableSortLabel>
                      </TableCell>
                      {!isDoctor && (
                        <TableCell
                          sortDirection={sortBy === 'cost' ? sortOrder : false}
                          sx={{ ...headerCellSx, width: '9%' }}
                        >
                          <TableSortLabel active={sortBy === 'cost'} direction={sortBy === 'cost' ? sortOrder : 'asc'} onClick={() => handleSort('cost')} sx={sortLabelSx}>
                            Cost
                          </TableSortLabel>
                        </TableCell>
                      )}
                      <TableCell
                        sortDirection={sortBy === 'status' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '10.5%' }}
                      >
                        <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleSort('status')} sx={sortLabelSx}>
                          Status
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '13.5%', pr: '10px', borderRadius: '0 8px 8px 0', [compactDesktop]: { pr: '6px' } }}>
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((operation) => (
                      <TableRow
                        key={operation.id}
                        hover
                        sx={{
                          '&:last-of-type td': { borderBottom: 0 },
                          '&:hover': { backgroundColor: '#F8FBFC' },
                          transition: 'background-color 120ms ease',
                        }}
                      >
                        <TableCell sx={{ ...bodyCellSx, pl: '12px', [compactDesktop]: { pl: '8px' } }}>
                          <Typography
                            title={operation.operationName}
                            sx={{
                              fontFamily: FONT,
                              fontWeight: 700,
                              fontSize: { xs: '0.855rem', lg: '0.845rem' },
                              color: NAVY,
                              lineHeight: 1.35,
                              [compactDesktop]: { fontSize: '0.785rem' },
                            }}
                          >
                            {operation.operationName}
                          </Typography>
                          <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', mt: '2px', fontSize: { xs: '0.695rem', lg: '0.685rem' }, lineHeight: 1.45, [compactDesktop]: { fontSize: '0.62rem', mt: '1px' } }}>
                            {operation.operationCode}
                          </Typography>
                        </TableCell>
                        <TableCell sx={bodyCellSx}>{renderPatientCell(operation)}</TableCell>
                        <TableCell sx={bodyCellSx}>{renderSurgeonCell(operation)}</TableCell>
                        <TableCell sx={bodyCellSx}>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                            <CalendarDays size={14} style={{ color: '#64748B', flexShrink: 0 }} />
                            <Typography component="span" sx={{ fontSize: { xs: '0.805rem', lg: '0.795rem' }, color: '#334155', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.73rem' } }}>
                              {formatDate(operation.operationDate, 'd MMM yyyy')}
                            </Typography>
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px', mt: '3px' }}>
                            <Clock3 size={13} style={{ color: '#64748B', flexShrink: 0 }} />
                            <Typography component="span" sx={{ fontSize: { xs: '0.755rem', lg: '0.745rem' }, color: MUTED, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.68rem' } }}>
                              {formatTimeRange(operation.startTime, operation.endTime)}
                            </Typography>
                          </Box>
                        </TableCell>
                        {!isDoctor && (
                          <TableCell sx={bodyCellSx}>
                            <Typography className="mono" sx={{ fontWeight: 700, fontSize: { xs: '0.82rem', lg: '0.81rem' }, color: NAVY, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.74rem' } }}>
                              {operation.cost ? formatMoney(operation.cost) : '—'}
                            </Typography>
                          </TableCell>
                        )}
                        <TableCell sx={bodyCellSx}>
                          <OperationStatusPill status={operation.status} />
                        </TableCell>
                        <TableCell sx={{ ...bodyCellSx, pr: '10px', whiteSpace: 'nowrap', [compactDesktop]: { pr: '6px' } }}>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '1px' }}>{renderActions(operation)}</Box>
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
                {rows.map((operation, index) => (
                  <Box
                    key={operation.id}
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
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.88rem', color: NAVY, lineHeight: 1.35 }}>
                          {operation.operationName}
                        </Typography>
                        <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.69rem', lineHeight: 1.45 }}>
                          {operation.operationCode}
                        </Typography>
                      </Box>
                      <OperationStatusPill status={operation.status} />
                    </Box>

                    <Box sx={{ mt: '12px', display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: '10px 10px' }}>
                      <Box sx={{ minWidth: 0 }}>{renderPatientCell(operation)}</Box>
                      <Box sx={{ minWidth: 0 }}>{renderSurgeonCell(operation)}</Box>
                    </Box>

                    <Box sx={{ mt: '12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                      <Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <CalendarDays size={14} style={{ color: '#64748B' }} />
                          <Typography component="span" sx={{ fontSize: '0.79rem', color: '#334155' }}>
                            {formatDate(operation.operationDate, 'd MMM yyyy')}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px', mt: '2px' }}>
                          <Clock3 size={13} style={{ color: '#64748B' }} />
                          <Typography component="span" sx={{ fontSize: '0.745rem', color: MUTED }}>
                            {formatTimeRange(operation.startTime, operation.endTime)}
                          </Typography>
                        </Box>
                      </Box>
                      {!isDoctor && (
                        <Typography className="mono" sx={{ fontWeight: 700, fontSize: '0.86rem', color: NAVY }}>
                          {operation.cost ? formatMoney(operation.cost) : '—'}
                        </Typography>
                      )}
                    </Box>

                    <Box sx={{ mt: '10px', pt: '8px', borderTop: '1px solid #EDF2F7', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '2px' }}>
                      {renderActions(operation)}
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
                  Showing{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {rangeStart}–{rangeEnd}
                  </Box>{' '}
                  of{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {total}
                  </Box>{' '}
                  operation{total === 1 ? '' : 's'}
                </Typography>
                {totalPages > 1 && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px', ml: { sm: 'auto' } }} role="navigation" aria-label="Operations pagination">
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
                )}
              </Box>
            )}
          </>
        )}
      </Card>

      <OperationFormDrawer
        open={formOpen && !isDoctor}
        operation={editing}
        presetPatientId={presetPatientId}
        onClose={closeForm}
        onSaved={(saved) => {
          if (saved.status === 'scheduled') switchTab('upcoming');
        }}
      />

      <OperationDetailDrawer
        operation={detail}
        doctor={detail ? doctorById.get(detail.doctorId) : undefined}
        canManage={!isDoctor}
        onClose={() => setDetail(null)}
        onEdit={(operation) => {
          setDetail(null);
          openEdit(operation);
        }}
        onStatus={(operation, nextStatus) => {
          setDetail(null);
          setStatusTarget({ operation, nextStatus });
        }}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={copy?.title ?? ''}
        description={
          statusTarget ? (
            <>
              <strong>{statusTarget.operation.operationCode}</strong> — {statusTarget.operation.operationName} for {statusTarget.operation.patientName} with {doctorName(statusTarget.operation.doctorName)} on {formatDateTime(`${statusTarget.operation.operationDate} ${statusTarget.operation.startTime}`)}. {copy?.description}
            </>
          ) : (
            ''
          )
        }
        confirmLabel={copy?.confirmLabel}
        destructive={statusTarget?.nextStatus === 'cancelled'}
        loading={statusMutation.isPending}
        onConfirm={() => statusTarget && statusMutation.mutate({ id: statusTarget.operation.id, nextStatus: statusTarget.nextStatus })}
        onClose={() => setStatusTarget(null)}
      />
    </Box>
  );
}
