import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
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
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StatusChip } from '../../components/common/StatusChip';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { SideDrawer } from '../../components/common/SideDrawer';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { AppointmentFormDrawer } from '../../features/appointments/AppointmentFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { appointmentsApi, departmentsApi, doctorsApi } from '../../services/clinical';
import type { Appointment, AppointmentStatus } from '../../types';
import {
  doctorName,
  durationBetween,
  formatDate,
  formatDateTime,
  formatDuration,
  formatTime,
  initials,
  parseDateValue,
} from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';
import { useAuth } from '../../contexts/AuthContext';

type CalendarView = 'calendar' | 'list';
type StatusAction = 'completed' | 'cancelled' | 'no_show';
type SortField = 'appointmentDate' | 'patientName' | 'doctorName' | 'status';

/* ------------------------------------------------------------------ */
/* Scheduling UI tokens — aligned with the redesigned Dashboard and    */
/* Analytics pages (navy + medical teal, soft 14px cards).             */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const NAVY_SOFT = '#1D3853';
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

const filterFieldSx = {
  '& .MuiOutlinedInput-root': {
    height: 44,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.84rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '12px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 42, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '13px !important', pr: '36px !important', display: 'flex', alignItems: 'center', height: 42 },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '4px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const statusFilters: { value: AppointmentStatus; label: string }[] = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
];

function shortTimeLabel(time: string): string {
  return formatTime(time).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p');
}

function CalendarLegend() {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: { xs: '4px 13px', sm: '4px 18px' }, [compactDesktop]: { gap: '4px 11px' } }}>
      {(['scheduled', 'completed', 'cancelled', 'no_show'] as AppointmentStatus[]).map((status) => (
        <Box key={status} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, [compactDesktop]: { gap: 0.65 } }}>
          <Box component="span" aria-hidden sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: TONE_COLORS[statusTone(status)].dot, flexShrink: 0 }} />
          <Typography component="span" sx={{ fontSize: { xs: '0.74rem', sm: '0.76rem' }, fontWeight: 600, color: '#334E68', lineHeight: 1.3, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.7rem' } }}>
            {statusLabel(status)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

function AppointmentDetailDrawer({
  appointment,
  onClose,
  onEdit,
  onAction,
  canReschedule = true,
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onEdit: (appointment: Appointment) => void;
  onAction: (appointment: Appointment, status: StatusAction) => void;
  canReschedule?: boolean;
}) {
  const { user } = useAuth();
  if (!appointment) return null;
  const canViewClinicalNotes = user?.role !== 'staff';
  const minutes = durationBetween(appointment.startTime, appointment.endTime);
  return (
    <SideDrawer
      open={Boolean(appointment)}
      onClose={onClose}
      title={appointment.appointmentCode}
      subtitle={`${formatDate(appointment.appointmentDate, 'EEEE, d MMMM yyyy')} · ${formatTime(appointment.startTime)} – ${formatTime(appointment.endTime)}`}
      width={510}
      footer={
        appointment.status === 'scheduled' ? (
          <>
            <Button color="error" variant="outlined" onClick={() => onAction(appointment, 'cancelled')}>
              Cancel appointment
            </Button>
            <Button variant="outlined" onClick={() => onAction(appointment, 'no_show')}>
              Mark no-show
            </Button>
            {canReschedule && (
              <Button variant="outlined" startIcon={<Pencil size={14} />} onClick={() => onEdit(appointment)}>
                Reschedule
              </Button>
            )}
            <Button variant="contained" startIcon={<Check size={15} />} onClick={() => onAction(appointment, 'completed')}>
              Mark completed
            </Button>
          </>
        ) : (
          <Button color="inherit" variant="outlined" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2.5 }}>
        <StatusChip status={appointment.status} />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {formatDuration(minutes)} consultation · {appointment.departmentName}
        </Typography>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.25 }}>
        <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#F8FAFC' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.62rem', display: 'block', mb: 1 }}>
            Patient
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1 }}>
            <ProfileAvatar fullName={appointment.patientName} photoPath={appointment.patientPhotoPath} kind="patient" entityId={appointment.patientId} size={30} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>{appointment.patientName}</Typography>
              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{appointment.patientCode}</Typography>
            </Box>
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.1 }}>{appointment.patientPhone}</Typography>
        </Box>
        <Box sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#F8FAFC' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.62rem', display: 'block', mb: 1 }}>
            Clinician
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{doctorName(appointment.doctorName)}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>{appointment.doctorSpecialization}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.1 }}>{appointment.departmentName}</Typography>
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 2.25, mt: 2.75 }}>
        <DetailItem label="Reason for visit">{appointment.reason}</DetailItem>
        {canViewClinicalNotes && (
          <DetailItem label="Internal notes">{appointment.notes || 'No notes recorded.'}</DetailItem>
        )}
        <DetailItem label="Date & time">
          {formatDate(appointment.appointmentDate, 'EEEE, d MMMM yyyy')} · {formatTime(appointment.startTime)} – {formatTime(appointment.endTime)}
          <Box component="span" sx={{ color: 'text.secondary' }}> ({formatDuration(minutes)})</Box>
        </DetailItem>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <DetailItem label="Booked by">{appointment.createdByName || 'System'}</DetailItem>
          <DetailItem label="Booked on">{formatDateTime(appointment.createdAt)}</DetailItem>
          <DetailItem label="Last updated">{formatDateTime(appointment.updatedAt)}</DetailItem>
          <DetailItem label="Record ID"><span className="mono">#{appointment.id}</span></DetailItem>
        </Box>
      </Box>
    </SideDrawer>
  );
}

const STATUS_ACTION_COPY: Record<StatusAction, { title: string; description: string; confirmLabel: string; destructive: boolean }> = {
  completed: {
    title: 'Mark appointment completed?',
    description: 'The appointment will be recorded as completed. Completed appointments are final and cannot be rescheduled or changed to another status.',
    confirmLabel: 'Mark completed',
    destructive: false,
  },
  cancelled: {
    title: 'Cancel this appointment?',
    description: 'The time slot will be released immediately and the appointment becomes read-only. The hospital team will be notified. You can book a new appointment for the patient if needed.',
    confirmLabel: 'Cancel appointment',
    destructive: true,
  },
  no_show: {
    title: 'Mark patient as no-show?',
    description: 'Use this when the patient did not attend the appointment. The record becomes final and the slot is released from active scheduling.',
    confirmLabel: 'Mark no-show',
    destructive: true,
  },
};

export default function AppointmentsPage() {
  useDocumentTitle('Appointments');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDoctor } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [view, setView] = useState<CalendarView>('calendar');
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState(() => new Date());
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [status, setStatus] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<SortField>('appointmentDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Appointment | null>(null);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Appointment | null>(null);
  const [statusAction, setStatusAction] = useState<{ appointment: Appointment; status: StatusAction } | null>(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState<HTMLElement | null>(null);
  const [actionMenuRow, setActionMenuRow] = useState<Appointment | null>(null);

  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => departmentsApi.list(), staleTime: 60_000 });
  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'filter-list'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'fullName', sortOrder: 'asc', includeArchived: true }),
    staleTime: 60_000,
  });

  const calendarFrom = format(startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const calendarTo = format(endOfWeek(endOfMonth(month), { weekStartsOn: 1 }), 'yyyy-MM-dd');

  const commonFilters = {
    search: search || undefined,
    status: status || undefined,
    departmentId: departmentId || undefined,
    doctorId: doctorId || undefined,
  };

  const calendarParams = { ...commonFilters, from: calendarFrom, to: calendarTo, page: 1, limit: 200, sortBy: 'appointmentDate', sortOrder: 'asc' };
  const calendarQuery = useQuery({
    queryKey: ['appointments', 'calendar', calendarParams],
    queryFn: () => appointmentsApi.list(calendarParams),
    enabled: view === 'calendar',
    placeholderData: keepPreviousData,
  });

  const listParams = { ...commonFilters, from: from || undefined, to: to || undefined, page: page + 1, limit, sortBy, sortOrder };
  const listQuery = useQuery({
    queryKey: ['appointments', 'list', listParams],
    queryFn: () => appointmentsApi.list(listParams),
    enabled: view === 'list',
    placeholderData: keepPreviousData,
  });

  // Open the booking drawer when navigated with ?new=1&patientId=…
  useEffect(() => {
    if (isDoctor) return;
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      setEditing(null);
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setFormOpen(true);
    }
  }, [searchParams, isDoctor]);

  const clearNewParams = () => {
    if (searchParams.has('new') || searchParams.has('patientId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      setSearchParams(next, { replace: true });
    }
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setPresetPatientId(null);
    clearNewParams();
  };

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: StatusAction }) => appointmentsApi.changeStatus(id, nextStatus),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries();
      toast.success(`Appointment ${updated.appointmentCode} marked ${statusLabel(updated.status).toLowerCase()}.`);
      setStatusAction(null);
      if (detail?.id === updated.id) setDetail(updated);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setStatusAction(null);
    },
  });

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [month]);

  const calendarAppointments = calendarQuery.data?.data ?? [];
  const appointmentsByDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appointment of calendarAppointments) {
      const key = appointment.appointmentDate.slice(0, 10);
      const list = map.get(key) ?? [];
      list.push(appointment);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    return map;
  }, [calendarAppointments]);

  const selectedKey = format(selectedDay, 'yyyy-MM-dd');
  const selectedAppointments = appointmentsByDay.get(selectedKey) ?? [];

  const listAppointments = listQuery.data?.data ?? [];
  const listMeta = listQuery.data?.meta;
  const hasFilters = Boolean(searchInput || status || departmentId || doctorId || (view === 'list' && (from || to)));

  const resetFilters = () => {
    setSearchInput('');
    setStatus('');
    setDepartmentId('');
    setDoctorId('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const openCreate = () => {
    setEditing(null);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const openEdit = (appointment: Appointment) => {
    setDetail(null);
    setEditing(appointment);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const openAction = (appointment: Appointment, nextStatus: StatusAction) => {
    setActionMenuAnchor(null);
    setStatusAction({ appointment, status: nextStatus });
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'patientName' || field === 'doctorName' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const goToMonth = (next: Date) => {
    setMonth(startOfMonth(next));
    const today = new Date();
    setSelectedDay(isSameMonth(today, next) ? today : startOfMonth(next));
  };

  const onSaved = (saved: Appointment) => {
    const savedDate = parseDateValue(saved.appointmentDate);
    if (view === 'calendar') {
      setMonth(startOfMonth(savedDate));
      setSelectedDay(savedDate);
    }
    clearNewParams();
  };

  const actionCopy = statusAction ? STATUS_ACTION_COPY[statusAction.status] : null;
  const filteredDoctors = (doctorsQuery.data?.data ?? []).filter((doctor) => !departmentId || String(doctor.departmentId) === departmentId);

  return (
    <Box className="page-enter">
      {/* Page heading — matches the Dashboard / Analytics header system */}
      <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 2.25, flexWrap: 'wrap', mb: 1.9 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="div"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              color: TEAL,
              fontFamily: FONT,
              fontSize: '0.7rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              lineHeight: 1.4,
              mb: 0.9,
            }}
          >
            <Box component="span" aria-hidden sx={{ width: 22, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
            Outpatient scheduling
          </Typography>
          <Typography
            component="h1"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '2rem', md: '2.3rem' },
              lineHeight: 1.08,
              letterSpacing: '-0.032em',
              color: NAVY,
            }}
          >
            Appointments
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: '0.94rem', mt: 0.9, lineHeight: 1.5 }}>
            Manage and schedule patient visits.
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, flexWrap: 'wrap', maxWidth: '100%' }}>
          <ToggleButtonGroup
            exclusive
            value={view}
            onChange={(_event, next: CalendarView | null) => next && setView(next)}
            aria-label="Appointment view"
            sx={{
              display: 'inline-flex',
              gap: '2px',
              p: '3px',
              borderRadius: '10px',
              border: '1px solid #DCE5ED',
              backgroundColor: '#FFFFFF',
              boxShadow: '0 1px 2px rgba(16, 38, 60, 0.03)',
              '& .MuiToggleButtonGroup-grouped': {
                m: 0,
                border: 0,
                borderRadius: '8px !important',
                height: 38,
                px: 1.75,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.85,
                textTransform: 'none',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: '0.84rem',
                color: NAVY,
                backgroundColor: 'transparent',
                '&:hover': { backgroundColor: '#F3F7FA' },
                '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: '#132E43', color: '#FFFFFF' },
                '&.Mui-selected svg': { color: '#FFFFFF' },
              },
            }}
          >
            <ToggleButton value="calendar" aria-label="Calendar view">
              <CalendarDays size={16} /> Calendar
            </ToggleButton>
            <ToggleButton value="list" aria-label="List view">
              <List size={16} /> List
            </ToggleButton>
          </ToggleButtonGroup>
          {!isDoctor && (
            <Button
              variant="contained"
              disableElevation
              startIcon={<Plus size={17} />}
              onClick={openCreate}
              sx={{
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
              }}
            >
              Book appointment
            </Button>
          )}
        </Box>
      </Box>

      {/* Filter bar */}
      <Card sx={{ ...cardSx, px: '14px', py: '12px', mb: 1.9, display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search patient or doctor"
          value={searchInput}
          onChange={(event) => {
            setSearchInput(event.target.value);
            setPage(0);
          }}
          sx={[filterFieldSx, { width: { xs: '100%', sm: 236, lg: 270 } }]}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={17} />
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
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            if (doctorId) {
              const selectedDoctor = (doctorsQuery.data?.data ?? []).find((doctor) => String(doctor.id) === doctorId);
              if (selectedDoctor && String(selectedDoctor.departmentId) !== event.target.value) setDoctorId('');
            }
            setPage(0);
          }}
          sx={[filterFieldSx, { width: { xs: 'calc(50% - 6px)', sm: 158, lg: 180 } }]}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by department' }}
        >
          <MenuItem value="">All departments</MenuItem>
          {(departmentsQuery.data ?? []).map((department) => (
            <MenuItem key={department.id} value={String(department.id)}>
              {department.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          value={doctorId}
          onChange={(event) => {
            setDoctorId(event.target.value);
            setPage(0);
          }}
          sx={[filterFieldSx, { width: { xs: 'calc(50% - 6px)', sm: 178, lg: 200 } }]}
          SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
          inputProps={{ 'aria-label': 'Filter by doctor' }}
        >
          <MenuItem value="">All doctors</MenuItem>
          {filteredDoctors.map((doctor) => (
            <MenuItem key={doctor.id} value={String(doctor.id)}>
              {doctorName(doctor.fullName)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(0);
          }}
          sx={[filterFieldSx, { width: { xs: '100%', sm: 138, lg: 158 } }]}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by status' }}
        >
          <MenuItem value="">Any status</MenuItem>
          {statusFilters.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
        {view === 'list' && (
          <>
            <TextField
              label="From"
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
              sx={[filterFieldSx, { width: { xs: 'calc(50% - 6px)', sm: 138 } }]}
            />
            <TextField
              label="To"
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
              sx={[filterFieldSx, { width: { xs: 'calc(50% - 6px)', sm: 138 } }]}
            />
          </>
        )}
        {hasFilters && (
          <Button
            size="small"
            color="inherit"
            startIcon={<RotateCcw size={14} />}
            onClick={resetFilters}
            sx={{ ml: { sm: 'auto' }, color: '#51657B', fontWeight: 600, fontSize: '0.78rem', whiteSpace: 'nowrap' }}
          >
            Reset filters
          </Button>
        )}
      </Card>

      {view === 'calendar' ? (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.95fr) minmax(0, 1fr)' },
            gap: '18px',
            alignItems: 'stretch',
          }}
        >
          {/* Month calendar */}
          <Card sx={{ ...cardSx, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: { xs: '10px 14px', sm: '10px 16px' },
                flexWrap: 'wrap',
                px: { xs: '14px', sm: '20px' },
                py: { xs: 1.25, sm: 1.5 },
                [compactDesktop]: { gap: '8px 10px', px: '16px', py: 1.25 },
                borderBottom: '1px solid #EDF2F7',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', [compactDesktop]: { gap: 0.5 } }}>
                <IconButton
                  size="small"
                  aria-label="Previous month"
                  onClick={() => goToMonth(subMonths(month, 1))}
                  sx={{ width: { xs: 32, sm: 34 }, height: { xs: 32, sm: 34 }, borderRadius: '8px', [compactDesktop]: { width: 31, height: 31 }, border: '1px solid #DCE5ED', color: NAVY, backgroundColor: '#FFFFFF', '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' } }}
                >
                  <ChevronLeft size={17} />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label="Next month"
                  onClick={() => goToMonth(addMonths(month, 1))}
                  sx={{ width: { xs: 32, sm: 34 }, height: { xs: 32, sm: 34 }, borderRadius: '8px', [compactDesktop]: { width: 31, height: 31 }, border: '1px solid #DCE5ED', color: NAVY, backgroundColor: '#FFFFFF', '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' } }}
                >
                  <ChevronRight size={17} />
                </IconButton>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => goToMonth(new Date())}
                  sx={{ height: { xs: 32, sm: 34 }, px: { xs: '11px', sm: '13px' }, borderRadius: '8px', borderColor: '#DCE5ED', color: NAVY, fontWeight: 600, fontSize: '0.78rem', backgroundColor: '#FFFFFF', '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' }, [compactDesktop]: { height: 31, px: '9px' } }}
                >
                  Today
                </Button>
                <Typography
                  component="h2"
                  sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.05rem', sm: '1.2rem' }, letterSpacing: '-0.02em', color: NAVY, ml: { xs: 0.35, sm: 0.9 }, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '1.04rem', ml: 0.55 } }}
                >
                  {format(month, 'MMMM yyyy')}
                </Typography>
              </Box>
              <CalendarLegend />
            </Box>

            <Box sx={{ p: { xs: '10px 10px 12px', sm: '12px 18px 16px' }, flex: 1 }}>
              {calendarQuery.isError ? (
                <ErrorState title="Calendar could not be loaded" message={getErrorMessage(calendarQuery.error)} onRetry={() => calendarQuery.refetch()} compact />
              ) : (
                <>
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: '4px', sm: '7px' }, mb: { xs: '4px', sm: '7px' } }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
                      <Typography
                        key={label}
                        component="div"
                        sx={{
                          textAlign: 'center',
                          fontFamily: FONT,
                          fontWeight: 700,
                          fontSize: { xs: '0.58rem', sm: '0.66rem' },
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          color: '#4E6379',
                          lineHeight: 1.4,
                          py: '2px',
                        }}
                      >
                        {label}
                      </Typography>
                    ))}
                  </Box>
                  <Box
                    role="grid"
                    aria-label={`${format(month, 'MMMM yyyy')} calendar`}
                    sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: { xs: '4px', sm: '7px' } }}
                  >
                    {days.map((day) => {
                      const key = format(day, 'yyyy-MM-dd');
                      const dayAppointments = appointmentsByDay.get(key) ?? [];
                      const inMonth = isSameMonth(day, month);
                      const selected = isSameDay(day, selectedDay);
                      const today = isToday(day);
                      const visible = dayAppointments.slice(0, 2);
                      const extra = dayAppointments.length - visible.length;
                      return (
                        <Box
                          key={key}
                          role="gridcell"
                          aria-selected={selected}
                          onClick={() => setSelectedDay(day)}
                          sx={{
                            minHeight: { xs: 58, sm: 84, lg: 88 },
                            p: { xs: '4px', sm: '6px' },
                            borderRadius: '8px',
                            border: '1px solid',
                            borderColor: selected ? TEAL : inMonth ? '#DCE6EE' : '#E6EDF3',
                            backgroundColor: selected ? '#F2FBF9' : inMonth ? '#FFFFFF' : '#F5F8FB',
                            boxShadow: selected ? '0 0 0 1px rgba(14, 147, 136, 0.22)' : 'none',
                            cursor: 'pointer',
                            transition: 'border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease',
                            '&:hover': {
                              borderColor: selected ? TEAL : '#B8CBD9',
                              backgroundColor: selected ? '#F2FBF9' : inMonth ? '#FAFCFE' : '#F1F5F9',
                            },
                            '&:hover .calendar-day-button': { backgroundColor: selected ? TEAL : today ? NAVY : '#EEF4F8' },
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '2px', mb: { xs: 0, sm: '3px' } }}>
                            <Box
                              component="button"
                              type="button"
                              className="calendar-day-button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedDay(day);
                              }}
                              aria-label={`Select ${format(day, 'EEEE, d MMMM yyyy')}${dayAppointments.length ? `, ${dayAppointments.length} appointment${dayAppointments.length === 1 ? '' : 's'}` : ', no appointments'}`}
                              aria-pressed={selected}
                              sx={{
                                display: 'inline-grid',
                                placeItems: 'center',
                                width: { xs: 20, sm: 22 },
                                height: { xs: 20, sm: 22 },
                                p: 0,
                                border: 0,
                                borderRadius: '5px',
                                backgroundColor: selected ? TEAL : today ? NAVY : 'transparent',
                                color: selected || today ? '#FFFFFF' : inMonth ? NAVY_SOFT : '#8A99AC',
                                fontFamily: FONT,
                                fontSize: { xs: '0.66rem', sm: '0.72rem' },
                                fontWeight: 700,
                                lineHeight: 1,
                                cursor: 'pointer',
                                outline: 'none',
                                transition: 'background-color 140ms ease',
                                '&:focus-visible': { boxShadow: '0 0 0 2px rgba(14, 147, 136, 0.55)' },
                              }}
                            >
                              {format(day, 'd')}
                            </Box>
                            {dayAppointments.length > 0 && inMonth && (
                              <Typography
                                component="span"
                                sx={{ fontFamily: FONT, fontSize: '0.63rem', fontWeight: 600, color: '#64748B', lineHeight: 1, pr: '1px' }}
                              >
                                {dayAppointments.length}
                              </Typography>
                            )}
                          </Box>

                          {calendarQuery.isLoading && inMonth ? (
                            <>
                              <Skeleton variant="rounded" height={14} sx={{ display: { xs: 'none', sm: 'block' }, borderRadius: '4px', mt: '3px' }} />
                              <Skeleton variant="rounded" height={5} sx={{ display: { xs: 'block', sm: 'none' }, borderRadius: '2px', mt: '6px' }} />
                            </>
                          ) : (
                            <>
                              {/* Desktop / tablet pills */}
                              <Box sx={{ display: { xs: 'none', sm: 'flex' }, flexDirection: 'column', gap: '3px' }}>
                                {visible.map((appointment) => {
                                  const tone = TONE_COLORS[statusTone(appointment.status)];
                                  return (
                                    <Box
                                      key={appointment.id}
                                      component="button"
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        setDetail(appointment);
                                      }}
                                      title={`${formatTime(appointment.startTime)} · ${appointment.patientName} · ${doctorName(appointment.doctorName)} · ${statusLabel(appointment.status)}`}
                                      sx={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '3px',
                                        width: '100%',
                                        minWidth: 0,
                                        height: 17,
                                        border: 0,
                                        borderRadius: '4px',
                                        px: '4px',
                                        backgroundColor: tone.bg,
                                        color: tone.color,
                                        fontFamily: 'inherit',
                                        fontSize: '0.635rem',
                                        fontWeight: 600,
                                        lineHeight: 1,
                                        textAlign: 'left',
                                        cursor: 'pointer',
                                        overflow: 'hidden',
                                        '&:hover': { filter: 'brightness(0.97)' },
                                        '&:focus-visible': { outline: `1px solid ${TEAL}`, outlineOffset: 1 },
                                      }}
                                    >
                                      <Box component="span" aria-hidden sx={{ width: 4.5, height: 4.5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
                                      <Box component="span" sx={{ fontWeight: 700, flexShrink: 0 }}>
                                        {shortTimeLabel(appointment.startTime)}
                                      </Box>
                                      <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                                        {appointment.patientName}
                                      </Box>
                                    </Box>
                                  );
                                })}
                                {extra > 0 && (
                                  <Typography sx={{ fontSize: '0.635rem', fontWeight: 600, color: '#51657B', pl: '4px', lineHeight: 1.25 }}>
                                    +{extra} more
                                  </Typography>
                                )}
                              </Box>

                              {/* Mobile status dots (keeps the full month on screen) */}
                              {dayAppointments.length > 0 && (
                                <Box sx={{ display: { xs: 'flex', sm: 'none' }, flexWrap: 'wrap', gap: '3px', mt: '5px', px: '1px' }} aria-hidden>
                                  {dayAppointments.slice(0, 4).map((appointment) => (
                                    <Box
                                      key={appointment.id}
                                      component="span"
                                      sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: TONE_COLORS[statusTone(appointment.status)].dot }}
                                    />
                                  ))}
                                </Box>
                              )}
                            </>
                          )}
                        </Box>
                      );
                    })}
                  </Box>
                </>
              )}
            </Box>
          </Card>

          {/* Selected day panel */}
          <Card sx={{ ...cardSx, display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden', height: '100%' }}>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: { xs: 1.25, sm: 1.5 },
                px: { xs: '16px', sm: '22px' },
                [compactDesktop]: { gap: 1, px: '16px' },
                pt: { xs: 1.6, sm: '18px' },
                pb: { xs: 1.35, sm: '15px' },
                borderBottom: '1px solid #EDF2F7',
                flexShrink: 0,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  component="h2"
                  sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.06rem', sm: '1.28rem' }, letterSpacing: '-0.02em', color: NAVY, lineHeight: 1.25, [compactDesktop]: { fontSize: '1.1rem' } }}
                >
                  {format(selectedDay, 'EEEE, d MMMM')}
                </Typography>
                <Typography sx={{ color: MUTED, fontSize: '0.8rem', mt: '5px', lineHeight: 1.35 }}>
                  {selectedAppointments.length} appointment{selectedAppointments.length === 1 ? '' : 's'}
                </Typography>
              </Box>
              {!isDoctor && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<CalendarPlus size={15} />}
                  onClick={() => {
                    setEditing(null);
                    setPresetPatientId(null);
                    setFormOpen(true);
                  }}
                  sx={{
                    height: 36,
                    px: { xs: '12px', sm: '14px' },
                    borderRadius: '9px',
                    borderColor: '#DCE5ED',
                    color: NAVY,
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    '& .MuiButton-startIcon': { mr: 0.75 },
                    '&:hover': { borderColor: TEAL, backgroundColor: '#F4FBFA' },
                    [compactDesktop]: { px: '11px' },
                  }}
                >
                  Book
                </Button>
              )}
            </Box>

            <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
              {selectedAppointments.length === 0 ? (
                <Box sx={{ py: 3.5, px: 2 }}>
                  <EmptyState icon={CalendarDays} title="No appointments on this day" description="Select another day or book a new visit for this date." compact />
                </Box>
              ) : (
                selectedAppointments.map((appointment, index) => (
                  <Box
                    key={appointment.id}
                    component="button"
                    type="button"
                    onClick={() => setDetail(appointment)}
                    sx={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: { xs: '12px', sm: '14px' },
                      px: { xs: '16px', sm: '22px' },
                      py: { xs: '11px', sm: '12px' },
                      border: 0,
                      borderBottom: index === selectedAppointments.length - 1 ? 'none' : '1px solid #EDF2F7',
                      backgroundColor: 'transparent',
                      textAlign: 'left',
                      color: 'inherit',
                      cursor: 'pointer',
                      transition: 'background-color 140ms ease',
                      '&:hover, &:focus-visible': { backgroundColor: '#F8FBFC', outline: 'none' },
                      [compactDesktop]: { gap: '11px', px: '16px' },
                    }}
                  >
                    <Typography
                      component="span"
                      sx={{
                        width: { xs: 60, sm: 66 },
                        flexShrink: 0,
                        fontFamily: FONT,
                        fontWeight: 800,
                        fontSize: { xs: '0.79rem', sm: '0.83rem' },
                        color: NAVY,
                        whiteSpace: 'nowrap',
                        [compactDesktop]: { width: 58, fontSize: '0.765rem' },
                      }}
                    >
                      {formatTime(appointment.startTime)}
                    </Typography>
                    <Box component="span" aria-hidden sx={{ width: '1px', alignSelf: 'stretch', backgroundColor: '#E3EBF2', flexShrink: 0 }} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography
                        component="div"
                        sx={{ fontWeight: 700, fontSize: { xs: '0.84rem', sm: '0.86rem' }, color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.82rem' } }}
                      >
                        {appointment.patientName}
                      </Typography>
                      <Typography
                        component="div"
                        sx={{ fontSize: { xs: '0.73rem', sm: '0.75rem' }, color: MUTED, mt: '2px', lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.7rem' } }}
                      >
                        {doctorName(appointment.doctorName)}
                      </Typography>
                    </Box>
                    <StatusChip status={appointment.status} />
                  </Box>
                ))
              )}
            </Box>
          </Card>
        </Box>
      ) : (
        <Card sx={{ ...cardSx, overflow: 'hidden' }}>
          {listQuery.isError ? (
            <ErrorState title="Appointments could not be loaded" message={getErrorMessage(listQuery.error)} onRetry={() => listQuery.refetch()} />
          ) : (
            <>
              <TableContainer>
                <Table sx={{ minWidth: 980 }} aria-label="Appointments list">
                  <TableHead>
                    <TableRow>
                      <TableCell sortDirection={sortBy === 'appointmentDate' ? sortOrder : false}>
                        <TableSortLabel active={sortBy === 'appointmentDate'} direction={sortBy === 'appointmentDate' ? sortOrder : 'asc'} onClick={() => handleSort('appointmentDate')}>
                          Date & time
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'patientName' ? sortOrder : false}>
                        <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleSort('patientName')}>
                          Patient
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'doctorName' ? sortOrder : false}>
                        <TableSortLabel active={sortBy === 'doctorName'} direction={sortBy === 'doctorName' ? sortOrder : 'asc'} onClick={() => handleSort('doctorName')}>
                          Doctor
                        </TableSortLabel>
                      </TableCell>
                      <TableCell>Reason</TableCell>
                      <TableCell sortDirection={sortBy === 'status' ? sortOrder : false}>
                        <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleSort('status')}>
                          Status
                        </TableSortLabel>
                      </TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {listQuery.isLoading ? (
                      <TableSkeletonRows rows={7} columns={6} />
                    ) : listAppointments.length === 0 ? (
                      <TableRow hover={false}>
                        <TableCell colSpan={6} sx={{ p: 0, border: 0 }}>
                          <EmptyState
                            icon={CalendarDays}
                            title={hasFilters ? 'No appointments match these filters' : 'No appointments yet'}
                            description={hasFilters ? 'Try widening the date range or clearing one of the filters.' : isDoctor ? 'Appointments assigned to you will appear here.' : 'Book the first consultation to populate the schedule.'}
                            action={
                              hasFilters ? (
                                <Button variant="outlined" onClick={resetFilters}>Clear filters</Button>
                              ) : !isDoctor ? (
                                <Button variant="contained" startIcon={<CalendarPlus size={15} />} onClick={openCreate}>Book appointment</Button>
                              ) : undefined
                            }
                          />
                        </TableCell>
                      </TableRow>
                    ) : (
                      listAppointments.map((appointment) => {
                        const scheduled = appointment.status === 'scheduled';
                        const isMenuOpen = actionMenuAnchor !== null && actionMenuRow?.id === appointment.id;
                        return (
                          <TableRow key={appointment.id} hover>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                                {formatDate(appointment.appointmentDate, 'd MMM yyyy')}
                              </Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'block' }}>
                                {formatTime(appointment.startTime)} – {formatTime(appointment.endTime)}
                              </Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.disabled', fontSize: '0.68rem' }}>
                                {appointment.appointmentCode}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1 }}>
                                <ProfileAvatar fullName={appointment.patientName} photoPath={appointment.patientPhotoPath} kind="patient" entityId={appointment.patientId} size={32} />
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>{appointment.patientName}</Typography>
                                  <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{appointment.patientCode}</Typography>
                                </Box>
                              </Box>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{doctorName(appointment.doctorName)}</Typography>
                              <Typography variant="caption" sx={{ color: 'text.secondary' }}>{appointment.departmentName}</Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2" sx={{ maxWidth: 200 }} className="truncate" title={appointment.reason}>{appointment.reason}</Typography>
                            </TableCell>
                            <TableCell><StatusChip status={appointment.status} /></TableCell>
                            <TableCell align="right">
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                                <Tooltip title="View appointment" arrow>
                                  <IconButton size="small" aria-label={`View ${appointment.appointmentCode}`} onClick={() => setDetail(appointment)}>
                                    <Eye size={16} />
                                  </IconButton>
                                </Tooltip>
                                {scheduled && !isDoctor && (
                                  <Tooltip title="Reschedule" arrow>
                                    <IconButton size="small" aria-label={`Reschedule ${appointment.appointmentCode}`} onClick={() => openEdit(appointment)}>
                                      <Pencil size={15.5} />
                                    </IconButton>
                                  </Tooltip>
                                )}
                                <Tooltip title="More actions" arrow>
                                  <IconButton
                                    size="small"
                                    aria-label={`More actions for ${appointment.appointmentCode}`}
                                    aria-haspopup="menu"
                                    onClick={(event) => {
                                      setActionMenuAnchor(event.currentTarget);
                                      setActionMenuRow(appointment);
                                    }}
                                  >
                                    <MoreHorizontal size={17} />
                                  </IconButton>
                                </Tooltip>
                                <Menu
                                  anchorEl={isMenuOpen ? actionMenuAnchor : null}
                                  open={isMenuOpen}
                                  onClose={() => setActionMenuAnchor(null)}
                                  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                                >
                                  <MenuItem onClick={() => { setActionMenuAnchor(null); setDetail(appointment); }}>
                                    <Eye size={15} /> View details
                                  </MenuItem>
                                  {scheduled && !isDoctor && (
                                    <MenuItem onClick={() => { setActionMenuAnchor(null); openEdit(appointment); }}>
                                      <Pencil size={15} /> Reschedule
                                    </MenuItem>
                                  )}
                                  {scheduled && (
                                    <MenuItem onClick={() => openAction(appointment, 'completed')}>
                                      <Check size={15} /> Mark completed
                                    </MenuItem>
                                  )}
                                  {scheduled && (
                                    <MenuItem onClick={() => openAction(appointment, 'no_show')}>
                                      <UserX size={15} /> Mark no-show
                                    </MenuItem>
                                  )}
                                  {scheduled && (
                                    <MenuItem onClick={() => openAction(appointment, 'cancelled')} sx={{ color: 'error.main' }}>
                                      <XCircle size={15} /> Cancel appointment
                                    </MenuItem>
                                  )}
                                </Menu>
                              </Box>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
              {listMeta && listMeta.total > 0 && (
                <TablePagination
                  component="div"
                  count={listMeta.total}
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
        </Card>
      )}

      <AppointmentFormDrawer
        open={formOpen && !isDoctor}
        appointment={editing}
        presetPatientId={presetPatientId}
        initialDate={format(selectedDay, 'yyyy-MM-dd')}
        onClose={closeForm}
        onSaved={onSaved}
      />

      <AppointmentDetailDrawer
        appointment={detail}
        canReschedule={!isDoctor}
        onClose={() => setDetail(null)}
        onEdit={openEdit}
        onAction={(appointment, nextStatus) => {
          setDetail(null);
          openAction(appointment, nextStatus);
        }}
      />

      <ConfirmDialog
        open={Boolean(statusAction)}
        title={actionCopy?.title ?? ''}
        description={
          statusAction ? (
            <>
              <strong>{statusAction.appointment.appointmentCode}</strong> — {statusAction.appointment.patientName} with {doctorName(statusAction.appointment.doctorName)} on{' '}
              {formatDate(statusAction.appointment.appointmentDate)} at {formatTime(statusAction.appointment.startTime)}. {actionCopy?.description}
            </>
          ) : (
            ''
          )
        }
        confirmLabel={actionCopy?.confirmLabel}
        destructive={actionCopy?.destructive}
        loading={statusMutation.isPending}
        onConfirm={() => statusAction && statusMutation.mutate({ id: statusAction.appointment.id, nextStatus: statusAction.status })}
        onClose={() => setStatusAction(null)}
      />
    </Box>
  );
}
