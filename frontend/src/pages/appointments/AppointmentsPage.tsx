import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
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
  useMediaQuery,
  useTheme,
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
import { PageHeader } from '../../components/common/PageHeader';
import { Panel } from '../../components/common/Panel';
import { StatusChip } from '../../components/common/StatusChip';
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
  todayISO,
} from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

type CalendarView = 'calendar' | 'list';
type StatusAction = 'completed' | 'cancelled' | 'no_show';
type SortField = 'appointmentDate' | 'patientName' | 'doctorName' | 'status';

const statusFilters: { value: AppointmentStatus; label: string }[] = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'no_show', label: 'No-show' },
];

function CalendarLegend() {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '5px 12px' }}>
      {(['scheduled', 'completed', 'cancelled', 'no_show'] as AppointmentStatus[]).map((status) => (
        <Box key={status} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.55 }}>
          <Box sx={{ width: 7, height: 7, borderRadius: '2px', backgroundColor: TONE_COLORS[statusTone(status)].dot }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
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
}: {
  appointment: Appointment | null;
  onClose: () => void;
  onEdit: (appointment: Appointment) => void;
  onAction: (appointment: Appointment, status: StatusAction) => void;
}) {
  if (!appointment) return null;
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
            <Button variant="outlined" startIcon={<Pencil size={14} />} onClick={() => onEdit(appointment)}>
              Reschedule
            </Button>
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
            <Avatar sx={{ width: 30, height: 30, fontSize: 10.5, borderRadius: '5px', backgroundColor: '#EEF3F8', color: '#16324F' }}>{initials(appointment.patientName)}</Avatar>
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
        <DetailItem label="Internal notes">{appointment.notes || 'No notes recorded.'}</DetailItem>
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
  const theme = useTheme();
  const sidePanelBesideCalendar = useMediaQuery('(min-width:1380px)');
  const toast = useToast();
  const queryClient = useQueryClient();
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
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      setEditing(null);
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setFormOpen(true);
    }
  }, [searchParams]);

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
  const monthStatusCounts = useMemo(() => {
    const counts: Record<AppointmentStatus, number> = { scheduled: 0, completed: 0, cancelled: 0, no_show: 0 };
    // The calendar query also loads leading/trailing days from adjacent months;
    // count only appointments that actually fall inside the displayed month.
    for (const appointment of calendarAppointments) {
      if (isSameMonth(parseDateValue(appointment.appointmentDate), month)) counts[appointment.status] += 1;
    }
    return counts;
  }, [calendarAppointments, month]);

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

  const pageMetrics = calendarQuery.data?.meta;
  const actionCopy = statusAction ? STATUS_ACTION_COPY[statusAction.status] : null;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Outpatient scheduling"
        title="Appointments"
        subtitle="Manage outpatient bookings in calendar or list view. Each slot is checked against doctor and patient conflicts before confirmation."
        actions={
          <>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={view}
              onChange={(_event, next: CalendarView | null) => next && setView(next)}
              aria-label="Appointment view"
              sx={{ backgroundColor: '#FFFFFF' }}
            >
              <ToggleButton value="calendar" aria-label="Calendar view">
                <CalendarDays size={14} /> Calendar
              </ToggleButton>
              <ToggleButton value="list" aria-label="List view">
                <List size={14} /> List
              </ToggleButton>
            </ToggleButtonGroup>
            <Button variant="contained" startIcon={<CalendarPlus size={16} />} onClick={openCreate}>
              Book appointment
            </Button>
          </>
        }
      />

      <Card sx={{ px: 1.75, py: 1.3, mb: 1.65, display: 'flex', alignItems: 'center', gap: 1.15, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search patient or doctor"
          value={searchInput}
          onChange={(event) => {
            setSearchInput(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: '100%', sm: 245 } }}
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
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            if (doctorId) {
              const selectedDoctor = (doctorsQuery.data?.data ?? []).find((doctor) => String(doctor.id) === doctorId);
              if (selectedDoctor && String(selectedDoctor.departmentId) !== event.target.value) setDoctorId('');
            }
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 170 } }}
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
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 180 } }}
          SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
          inputProps={{ 'aria-label': 'Filter by doctor' }}
        >
          <MenuItem value="">All doctors</MenuItem>
          {(doctorsQuery.data?.data ?? [])
            .filter((doctor) => !departmentId || String(doctor.departmentId) === departmentId)
            .map((doctor) => (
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
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 145 } }}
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
              sx={{ width: { xs: 'calc(50% - 8px)', sm: 142 } }}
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
              sx={{ width: { xs: 'calc(50% - 8px)', sm: 142 } }}
            />
          </>
        )}
        {hasFilters && (
          <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
            Reset filters
          </Button>
        )}
      </Card>

      {view === 'calendar' ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: sidePanelBesideCalendar ? 'minmax(0, 1fr) 292px' : '1fr', gap: 2.25, alignItems: 'start' }}>
          <Panel flush>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, px: 2.1, py: 1.3, borderBottom: '1px solid', borderColor: 'divider', flexWrap: 'wrap' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85 }}>
                <IconButton size="small" aria-label="Previous month" onClick={() => goToMonth(subMonths(month, 1))} sx={{ border: '1px solid', borderColor: 'divider', width: 30, height: 30, borderRadius: '5px' }}>
                  <ChevronLeft size={16} />
                </IconButton>
                <IconButton size="small" aria-label="Next month" onClick={() => goToMonth(addMonths(month, 1))} sx={{ border: '1px solid', borderColor: 'divider', width: 30, height: 30, borderRadius: '5px' }}>
                  <ChevronRight size={16} />
                </IconButton>
                <Button size="small" variant="outlined" onClick={() => goToMonth(new Date())} sx={{ minHeight: 30, ml: 0.4 }}>
                  Today
                </Button>
                <Typography variant="h6" component="h2" sx={{ ml: 1, fontSize: '1rem', whiteSpace: 'nowrap' }}>
                  {format(month, 'MMMM yyyy')}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                <CalendarLegend />
                {pageMetrics && (
                  <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {pageMetrics.total} in view
                  </Typography>
                )}
              </Box>
            </Box>

            <Typography variant="caption" sx={{ display: { xs: 'block', md: 'none' }, px: 2, pt: 1.25, color: 'text.secondary' }}>
              Swipe sideways to view the full week.
            </Typography>
            <Box sx={{ overflowX: 'auto', p: 2 }}>
              {calendarQuery.isError && <ErrorState title="Calendar could not be loaded" message={getErrorMessage(calendarQuery.error)} onRetry={() => calendarQuery.refetch()} compact />}
              {!calendarQuery.isError && (
                <Box sx={{ minWidth: 680 }}>
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.75, mb: 0.75, px: 0.15 }}>
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => (
                      <Typography key={label} variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: '0.65rem', textAlign: 'center' }}>
                        {label}
                      </Typography>
                    ))}
                  </Box>
                  <Box role="grid" aria-label={`${format(month, 'MMMM yyyy')} calendar`} sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.75 }}>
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
                            minHeight: 102,
                            p: 0.75,
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: selected ? 'info.main' : today ? '#BFDBFE' : 'divider',
                            backgroundColor: selected ? '#F4F8FF' : inMonth ? '#FFFFFF' : '#FAFBFD',
                            boxShadow: selected ? '0 0 0 1px #2563EB' : 'none',
                            cursor: 'pointer',
                            transition: 'border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease',
                            '&:hover': { borderColor: selected ? 'info.main' : '#CBD5E1', backgroundColor: selected ? '#F4F8FF' : '#FAFCFE' },
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.65 }}>
                            <Box
                              component="button"
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedDay(day);
                              }}
                              aria-label={`Select ${format(day, 'EEEE, d MMMM yyyy')}${dayAppointments.length ? `, ${dayAppointments.length} appointment${dayAppointments.length === 1 ? '' : 's'}` : ', no appointments'}`}
                              aria-pressed={selected}
                              sx={{
                                display: 'inline-grid',
                                placeItems: 'center',
                                width: 22,
                                height: 22,
                                p: 0,
                                border: 0,
                                borderRadius: '4px',
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: 'pointer',
                                backgroundColor: today ? '#16324F' : selected ? '#DBEAFE' : 'transparent',
                                color: today ? '#FFFFFF' : inMonth ? 'text.primary' : 'text.disabled',
                                outline: 'none',
                                '&:focus-visible': { boxShadow: '0 0 0 2px rgba(37, 99, 235, 0.5)' },
                              }}
                            >
                              {format(day, 'd')}
                            </Box>
                            {dayAppointments.length > 0 && inMonth && (
                              <Typography component="span" className="mono" sx={{ fontSize: 10, fontWeight: 600, color: 'text.disabled' }}>
                                {dayAppointments.length}
                              </Typography>
                            )}
                          </Box>
                          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.45 }}>
                            {calendarQuery.isLoading && inMonth ? (
                              <Skeleton variant="rounded" height={18} />
                            ) : (
                              visible.map((appointment) => {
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
                                      gap: 0.45,
                                      width: '100%',
                                      border: 0,
                                      borderRadius: '3px',
                                      px: 0.5,
                                      py: 0.25,
                                      backgroundColor: tone.bg,
                                      color: tone.color,
                                      fontSize: 10.5,
                                      fontWeight: 600,
                                      textAlign: 'left',
                                      cursor: 'pointer',
                                      overflow: 'hidden',
                                      whiteSpace: 'nowrap',
                                      textOverflow: 'ellipsis',
                                      '&:hover': { filter: 'brightness(0.97)' },
                                    }}
                                  >
                                    <Box component="span" sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
                                    <Box component="span" className="mono" sx={{ flexShrink: 0, fontWeight: 700 }}>
                                      {formatTime(appointment.startTime).replace(':00', '').replace(' AM', 'a').replace(' PM', 'p')}
                                    </Box>
                                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                      {appointment.patientName}
                                    </Box>
                                  </Box>
                                );
                              })
                            )}
                            {extra > 0 && (
                              <Typography sx={{ fontSize: 10.5, fontWeight: 600, color: 'text.secondary', pl: 0.5 }}>
                                +{extra} more
                              </Typography>
                            )}
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                </Box>
              )}
            </Box>
          </Panel>

          {/* Selected day panel */}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
            <Panel
              title={format(selectedDay, 'EEEE, d MMMM')}
              subtitle={`${selectedAppointments.length} appointment${selectedAppointments.length === 1 ? '' : 's'} on this day`}
              action={
                <Button size="small" startIcon={<CalendarPlus size={14} />} onClick={() => { setEditing(null); setPresetPatientId(null); setFormOpen(true); }} sx={{ fontSize: '0.76rem' }}>
                  Book
                </Button>
              }
              flush
            >
              {selectedAppointments.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No appointments on this day" description="Select another day or book a new consultation for this date." compact />
              ) : (
                selectedAppointments.map((appointment, index) => (
                  <Box
                    key={appointment.id}
                    component="button"
                    type="button"
                    onClick={() => setDetail(appointment)}
                    sx={{
                      width: '100%',
                      display: 'block',
                      textAlign: 'left',
                      border: 0,
                      borderBottom: index === selectedAppointments.length - 1 ? 'none' : '1px solid',
                      borderColor: 'divider',
                      backgroundColor: 'transparent',
                      px: 2.25,
                      py: 1.35,
                      cursor: 'pointer',
                      color: 'text.primary',
                      transition: 'background-color 140ms ease',
                      '&:hover, &:focus-visible': { backgroundColor: '#F8FAFC', outline: 'none' },
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 0.55 }}>
                      <Typography className="mono" sx={{ fontSize: '0.78rem', fontWeight: 700 }}>
                        {formatTime(appointment.startTime)} – {formatTime(appointment.endTime)}
                      </Typography>
                      <StatusChip status={appointment.status} size="small" />
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                      {appointment.patientName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.2 }} noWrap>
                      {doctorName(appointment.doctorName)} · {appointment.departmentName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.35, fontSize: '0.69rem' }} noWrap>
                      {appointment.reason}
                    </Typography>
                  </Box>
                ))
              )}
            </Panel>

            <Panel title="This month" subtitle={format(month, 'MMMM yyyy')}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: '1px solid #DEE6EF', borderRadius: '6px', overflow: 'hidden' }}>
                {[
                  { label: 'Scheduled', status: 'scheduled' as AppointmentStatus, count: monthStatusCounts.scheduled },
                  { label: 'Completed', status: 'completed' as AppointmentStatus, count: monthStatusCounts.completed },
                  { label: 'Cancelled', status: 'cancelled' as AppointmentStatus, count: monthStatusCounts.cancelled },
                  { label: 'No-show', status: 'no_show' as AppointmentStatus, count: monthStatusCounts.no_show },
                ].map((item) => {
                  const tone = TONE_COLORS[statusTone(item.status)];
                  return (
                    <Box key={item.label} sx={{ p: 1.15, backgroundColor: '#FFFFFF', boxShadow: '1px 0 0 0 #DEE6EF, 0 1px 0 0 #DEE6EF' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.55, color: 'text.secondary', mb: 0.35 }}>
                        <Box sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: tone.dot }} />
                        <Typography variant="caption" sx={{ fontSize: '0.66rem', fontWeight: 600 }}>{item.label}</Typography>
                      </Box>
                      <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.15rem', lineHeight: 1 }}>
                        {item.count}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.2, lineHeight: 1.5, fontSize: '0.68rem' }}>
                Counts reflect the loaded month and active filters.
              </Typography>
            </Panel>
          </Box>
        </Box>
      ) : (
        <Card sx={{ overflow: 'hidden' }}>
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
                            description={hasFilters ? 'Try widening the date range or clearing one of the filters.' : 'Book the first consultation to populate the schedule.'}
                            action={
                              hasFilters ? (
                                <Button variant="outlined" onClick={resetFilters}>Clear filters</Button>
                              ) : (
                                <Button variant="contained" startIcon={<CalendarPlus size={15} />} onClick={openCreate}>Book appointment</Button>
                              )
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
                                <Avatar sx={{ width: 32, height: 32, fontSize: 11, backgroundColor: '#EEF3F8', color: '#16324F' }}>{initials(appointment.patientName)}</Avatar>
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
                                {scheduled && (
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
                                  {scheduled && (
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
        open={formOpen}
        appointment={editing}
        presetPatientId={presetPatientId}
        initialDate={format(selectedDay, 'yyyy-MM-dd')}
        onClose={closeForm}
        onSaved={onSaved}
      />

      <AppointmentDetailDrawer
        appointment={detail}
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
