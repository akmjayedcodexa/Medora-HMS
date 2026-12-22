import { useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Card,
  FormControl,
  IconButton,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Activity,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  MoreHorizontal,
  Stethoscope,
  UserRound,
  Users,
  UserX,
  XCircle,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ProfileAvatar } from '../components/common/ProfileAvatar';
import { EmptyState, ErrorState } from '../components/common/States';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useDocumentTitle } from '../hooks';
import { appointmentsApi, doctorsApi } from '../services/clinical';
import { doctorDashboardApi } from '../services/dashboard';
import type { AppointmentStatus, DoctorAvailability, DoctorDashboardAppointment } from '../types';
import { getErrorMessage } from '../utils/errors';
import { cabinTypeLabel, doctorName, formatDate, formatDateTime, formatTime } from '../utils/format';
import { statusLabel, statusTone, TONE_COLORS } from '../utils/status';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const BLUE = '#1A7FD4';
const AMBER = '#B45309';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

type StatusAction = Exclude<AppointmentStatus, 'scheduled'>;

const STATUS_ACTION_COPY: Record<StatusAction, { title: string; description: string; confirmLabel: string; destructive: boolean }> = {
  completed: {
    title: 'Mark appointment completed?',
    description: 'The consultation is recorded as completed and the appointment becomes read-only. You can then add a consultation note from the patient profile.',
    confirmLabel: 'Mark completed',
    destructive: false,
  },
  no_show: {
    title: 'Mark patient as no-show?',
    description: 'The appointment is recorded as a no-show and the slot is released. This action is final.',
    confirmLabel: 'Mark no-show',
    destructive: false,
  },
  cancelled: {
    title: 'Cancel this appointment?',
    description: 'The appointment is cancelled and the slot is released. This action is final and the patient record remains available.',
    confirmLabel: 'Cancel appointment',
    destructive: true,
  },
};

const AVAILABILITY_LABELS: Record<DoctorAvailability, string> = {
  available: 'Available',
  on_leave: 'On leave',
  unavailable: 'Unavailable',
};

function StatusPill({ status }: { status: string }) {
  const tone = TONE_COLORS[statusTone(status)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: 24,
        px: '9px',
        borderRadius: '6px',
        backgroundColor: tone.bg,
        color: tone.color,
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: '0.71rem',
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: tone.dot }} />
      {statusLabel(status)}
    </Box>
  );
}

function KpiCard({
  label,
  value,
  icon,
  tone,
  loading,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone: 'mint' | 'blue' | 'amber' | 'teal';
  loading?: boolean;
}) {
  const palette =
    tone === 'blue'
      ? { backgroundColor: '#E8F3FE', color: BLUE }
      : tone === 'amber'
        ? { backgroundColor: '#FFF4E1', color: AMBER }
        : tone === 'teal'
          ? { backgroundColor: '#E6F7F1', color: TEAL }
          : { backgroundColor: '#E6F7F1', color: TEAL };
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '11px', sm: '13px' },
        px: { xs: '14px', sm: '18px' },
        py: { xs: '13px', sm: '15px' },
        minWidth: 0,
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: { xs: 44, sm: 50 },
          height: { xs: 44, sm: 50 },
          borderRadius: '12px',
          backgroundColor: palette.backgroundColor,
          color: palette.color,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          '& svg': { width: { xs: 22, sm: 25 }, height: { xs: 22, sm: 25 } },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontFamily: FONT, fontSize: { xs: '0.72rem', sm: '0.78rem' }, fontWeight: 600, color: '#334155', lineHeight: 1.35 }}>
          {label}
        </Typography>
        {loading ? (
          <Skeleton variant="rounded" width={38} height={26} sx={{ mt: '3px', borderRadius: '6px' }} />
        ) : (
          <Typography
            component="div"
            sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.4rem', sm: '1.62rem' }, lineHeight: 1.12, letterSpacing: '-0.03em', color: NAVY, mt: '2px', fontVariantNumeric: 'tabular-nums' }}
          >
            {value}
          </Typography>
        )}
      </Box>
    </Card>
  );
}

function CardHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', px: { xs: '16px', sm: '20px' }, pt: { xs: '14px', sm: '17px' }, pb: '12px' }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h2" sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.04rem', sm: '1.12rem' }, letterSpacing: '-0.02em', color: NAVY, lineHeight: 1.3 }}>
          {title}
        </Typography>
        {subtitle && (
          <Typography sx={{ fontSize: '0.76rem', color: MUTED, mt: '2px', lineHeight: 1.45 }}>{subtitle}</Typography>
        )}
      </Box>
      {action}
    </Box>
  );
}

function PatientLink({ patientId, patientCode, patientName, photoPath, size = 34 }: { patientId: number; patientCode: string; patientName: string; photoPath?: string | null; size?: number }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
      <ProfileAvatar fullName={patientName} photoPath={photoPath} kind="patient" entityId={patientId} size={size} />
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component={RouterLink}
          to={`/patients/${patientId}`}
          sx={{
            display: 'block',
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: '0.84rem',
            color: NAVY,
            lineHeight: 1.35,
            textDecoration: 'none',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            '&:hover': { color: TEAL_DARK, textDecoration: 'underline' },
          }}
        >
          {patientName}
        </Typography>
        <Typography sx={{ fontSize: '0.69rem', color: MUTED, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>{patientCode}</Typography>
      </Box>
    </Box>
  );
}

export default function DoctorDashboardPage() {
  useDocumentTitle('Doctor dashboard');
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [actionMenu, setActionMenu] = useState<{ anchorEl: HTMLElement; appointment: DoctorDashboardAppointment } | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ appointment: DoctorDashboardAppointment; status: StatusAction } | null>(null);

  const query = useQuery({ queryKey: ['dashboard', 'doctor'], queryFn: () => doctorDashboardApi.get() });
  const data = query.data;

  const availabilityMutation = useMutation({
    mutationFn: (availabilityStatus: DoctorAvailability) => doctorsApi.changeAvailability(data!.doctor.id, availabilityStatus),
    onSuccess: async (_updated, status) => {
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'doctor'] });
      toast.success(`Your availability is now ${AVAILABILITY_LABELS[status].toLowerCase()}.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: StatusAction }) => appointmentsApi.changeStatus(id, status),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'doctor'] });
      await queryClient.invalidateQueries({ queryKey: ['appointments'] });
      toast.success(`Appointment ${updated.appointmentCode} was marked ${statusLabel(updated.status).toLowerCase()}.`);
      setStatusTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setStatusTarget(null);
    },
  });

  const today = new Date();
  const copy = statusTarget ? STATUS_ACTION_COPY[statusTarget.status] : null;

  if (query.isError && !data) {
    return (
      <Box className="page-enter">
        <Box component="header" sx={{ mb: 2 }}>
          <Typography component="h1" sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.8rem', md: '2.1rem' }, letterSpacing: '-0.03em', color: NAVY }}>
            Doctor dashboard
          </Typography>
          <Typography sx={{ color: MUTED, mt: '6px', fontSize: '0.9rem' }}>Your assigned clinical work, scoped to your doctor profile.</Typography>
        </Box>
        <Card sx={cardSx}>
          <ErrorState title="Doctor workspace could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      </Box>
    );
  }

  const loading = query.isLoading || !data;
  const doctor = data?.doctor;
  const metrics = data?.metrics;

  return (
    <Box className="page-enter">
      {/* Page heading */}
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '14px 24px', flexWrap: 'wrap', mb: { xs: '16px', sm: '20px' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ display: 'flex', alignItems: 'center', gap: '9px', color: TEAL, fontFamily: FONT, fontSize: '0.67rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: '7px' }}>
            <Box component="span" aria-hidden sx={{ width: 20, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
            Doctor workspace
          </Typography>
          <Typography component="h1" sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.8rem', md: '2.1rem' }, lineHeight: 1.08, letterSpacing: '-0.03em', color: NAVY }}>
            {loading || !doctor ? 'Doctor dashboard' : doctorName(doctor.fullName)}
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.84rem', sm: '0.91rem' }, mt: '7px', lineHeight: 1.5 }}>
            {loading || !doctor
              ? 'Your assigned clinical work, scoped to your doctor profile.'
              : `${doctor.specialization} · ${doctor.departmentName} · ${doctor.doctorCode} · ${formatDate(today, 'EEEE, d MMMM yyyy')}`}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '9px', flexWrap: 'wrap' }}>
          {loading || !doctor ? (
            <Skeleton variant="rounded" width={160} height={38} />
          ) : (
            <FormControl size="small" sx={{ minWidth: 142 }}>
              <Select
                value={doctor.availabilityStatus}
                onChange={(event) => availabilityMutation.mutate(event.target.value as DoctorAvailability)}
                disabled={availabilityMutation.isPending}
                inputProps={{ 'aria-label': 'My availability' }}
                sx={{
                  height: 38,
                  borderRadius: '9px',
                  backgroundColor: '#FFFFFF',
                  fontSize: '0.79rem',
                  fontWeight: 700,
                  color: NAVY,
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#D6E1EA' },
                  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#B7C9D8' },
                  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: TEAL },
                  '& .MuiSelect-select': { py: 0, pl: '12px', pr: '32px !important', height: 36, display: 'flex', alignItems: 'center' },
                }}
              >
                {(['available', 'on_leave', 'unavailable'] as DoctorAvailability[]).map((option) => (
                  <MenuItem key={option} value={option} sx={{ fontSize: '0.81rem' }}>
                    {AVAILABILITY_LABELS[option]}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <Button
            component={RouterLink}
            to="/profile"
            variant="outlined"
            startIcon={<UserRound size={15} />}
            sx={{ height: 38, px: '14px', borderRadius: '9px', borderColor: '#D6E1EA', color: NAVY, fontWeight: 700, fontSize: '0.79rem', '&:hover': { borderColor: TEAL, backgroundColor: '#F4FBFA' } }}
          >
            My profile
          </Button>
        </Box>
      </Box>

      {/* Compact summary cards */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: { xs: '10px', sm: '14px' }, mb: { xs: '14px', sm: '16px' } }}>
        <KpiCard label="Today's appointments" value={metrics?.todayAppointments ?? 0} icon={<CalendarDays strokeWidth={1.85} />} tone="mint" loading={loading} />
        <KpiCard label="Assigned patients" value={metrics?.assignedPatients ?? 0} icon={<Users strokeWidth={1.85} />} tone="blue" loading={loading} />
        <KpiCard label="Current inpatients" value={metrics?.currentInpatients ?? 0} icon={<BedDouble strokeWidth={1.85} />} tone="teal" loading={loading} />
        <KpiCard label="Upcoming operations" value={metrics?.upcomingOperations ?? 0} icon={<Activity strokeWidth={1.85} />} tone="amber" loading={loading} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.55fr) minmax(0, 1fr)' }, gap: { xs: '14px', lg: '16px' }, alignItems: 'start' }}>
        {/* Today's schedule */}
        <Card sx={{ ...cardSx, overflow: 'hidden' }}>
          <CardHeading
            title="Today's schedule"
            subtitle={loading ? 'Loading appointments…' : `${(data?.todayAppointments ?? []).length} assigned appointment${(data?.todayAppointments ?? []).length === 1 ? '' : 's'} · ${formatDate(today, 'd MMM yyyy')}`}
            action={
              <Button component={RouterLink} to="/appointments" size="small" endIcon={<ChevronRight size={14} />} sx={{ fontWeight: 700, fontSize: '0.76rem', color: TEAL_DARK, minHeight: 30, px: '8px', '&:hover': { backgroundColor: '#F1FAF8' } }}>
                My appointments
              </Button>
            }
          />
          <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
            {loading ? (
              <Box sx={{ p: '16px 20px', display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                {[0, 1, 2].map((index) => (
                  <Skeleton key={index} variant="rounded" height={54} sx={{ borderRadius: '9px' }} />
                ))}
              </Box>
            ) : (data?.todayAppointments.length ?? 0) === 0 ? (
              <EmptyState
                compact
                icon={CalendarDays}
                title="No appointments scheduled today"
                description="Your assigned appointments for today will appear here. Check My appointments for upcoming days."
              />
            ) : (
              data!.todayAppointments.map((appointment, index, list) => (
                <Box
                  key={appointment.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: { xs: '10px', sm: '14px' },
                    flexWrap: { xs: 'wrap', sm: 'nowrap' },
                    px: { xs: '14px', sm: '20px' },
                    py: '11px',
                    borderBottom: index === list.length - 1 ? 'none' : '1px solid #EDF2F7',
                    '&:hover': { backgroundColor: '#FAFCFE' },
                  }}
                >
                  <Box sx={{ width: { xs: 62, sm: 72 }, flexShrink: 0 }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '0.79rem', color: NAVY, lineHeight: 1.3, whiteSpace: 'nowrap' }}>
                      {formatTime(appointment.startTime)}
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.35 }}>
                      to {formatTime(appointment.endTime)}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: '1 1 170px', minWidth: 0 }}>
                    <PatientLink patientId={appointment.patientId} patientCode={appointment.patientCode} patientName={appointment.patientName} photoPath={appointment.patientPhotoPath} size={34} />
                  </Box>
                  <Box sx={{ flex: '1 1 150px', minWidth: 0, display: { xs: 'none', sm: 'block' } }}>
                    <Typography title={appointment.reason} sx={{ fontSize: '0.76rem', color: '#334155', lineHeight: 1.45, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {appointment.reason}
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.4 }}>{appointment.appointmentCode}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', ml: { xs: 'auto', sm: 0 }, flexShrink: 0 }}>
                    <StatusPill status={appointment.status} />
                    {appointment.status === 'scheduled' && (
                      <>
                        <Tooltip title="Appointment actions" arrow>
                          <IconButton
                            size="small"
                            aria-label={`Actions for ${appointment.appointmentCode}`}
                            aria-haspopup="menu"
                            onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, appointment })}
                            sx={{ width: 30, height: 30, borderRadius: '7px', color: '#3E5369', '&:hover': { backgroundColor: '#F1FAF8', color: TEAL_DARK } }}
                          >
                            <MoreHorizontal size={18} />
                          </IconButton>
                        </Tooltip>
                      </>
                    )}
                  </Box>
                </Box>
              ))
            )}
          </Box>
        </Card>

        {/* Right column */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: { xs: '14px', lg: '16px' }, minWidth: 0 }}>
          {/* Current inpatients */}
          <Card sx={{ ...cardSx, overflow: 'hidden' }}>
            <CardHeading title="Current inpatients" subtitle="Patients currently admitted under your care" />
            <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
              {loading ? (
                <Box sx={{ p: '14px 18px' }}>
                  <Skeleton variant="rounded" height={50} sx={{ borderRadius: '9px' }} />
                </Box>
              ) : (data?.currentInpatients.length ?? 0) === 0 ? (
                <EmptyState compact icon={BedDouble} title="No current inpatients" description="Patients admitted under your care will appear here." />
              ) : (
                data!.currentInpatients.map((admission, index, list) => (
                  <Box
                    key={admission.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      px: { xs: '14px', sm: '20px' },
                      py: '10px',
                      borderBottom: index === list.length - 1 ? 'none' : '1px solid #EDF2F7',
                    }}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <PatientLink patientId={admission.patientId} patientCode={admission.patientCode} patientName={admission.patientName} photoPath={admission.patientPhotoPath} size={32} />
                    </Box>
                    <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                      <Typography sx={{ fontSize: '0.73rem', fontWeight: 700, color: NAVY, lineHeight: 1.35 }}>
                        Cabin {admission.cabinNumber}
                      </Typography>
                      <Typography sx={{ fontSize: '0.67rem', color: MUTED, lineHeight: 1.4 }}>
                        {cabinTypeLabel(admission.cabinType)} · Floor {admission.floor}
                      </Typography>
                    </Box>
                  </Box>
                ))
              )}
            </Box>
          </Card>

          {/* Upcoming operations */}
          <Card sx={{ ...cardSx, overflow: 'hidden' }}>
            <CardHeading title="Upcoming operations" subtitle="Scheduled procedures assigned to you" />
            <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
              {loading ? (
                <Box sx={{ p: '14px 18px' }}>
                  <Skeleton variant="rounded" height={50} sx={{ borderRadius: '9px' }} />
                </Box>
              ) : (data?.upcomingOperations.length ?? 0) === 0 ? (
                <EmptyState compact icon={Activity} title="No upcoming operations" description="Scheduled operations assigned to you will appear here." />
              ) : (
                data!.upcomingOperations.map((operation, index, list) => (
                  <Box
                    key={operation.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      px: { xs: '14px', sm: '20px' },
                      py: '10px',
                      borderBottom: index === list.length - 1 ? 'none' : '1px solid #EDF2F7',
                    }}
                  >
                    <Box sx={{ width: 42, py: '5px', borderRadius: '7px', backgroundColor: '#EEF3F8', textAlign: 'center', flexShrink: 0 }}>
                      <Typography sx={{ fontSize: '0.6rem', fontWeight: 700, color: TEAL_DARK, textTransform: 'uppercase', lineHeight: 1.2 }}>
                        {formatDate(operation.operationDate, 'MMM')}
                      </Typography>
                      <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '0.92rem', color: NAVY, lineHeight: 1.15 }}>
                        {formatDate(operation.operationDate, 'd')}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography title={operation.operationName} sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.79rem', color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {operation.operationName}
                      </Typography>
                      <Typography sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {operation.patientName} · {formatTime(operation.startTime)}
                      </Typography>
                    </Box>
                    <Button component={RouterLink} to={`/patients/${operation.patientId}`} size="small" aria-label={`Open patient ${operation.patientName}`} sx={{ minWidth: 30, width: 30, height: 30, p: 0, borderRadius: '7px', color: '#3E5369' }}>
                      <ChevronRight size={17} />
                    </Button>
                  </Box>
                ))
              )}
            </Box>
          </Card>

          {/* Draft consultation notes */}
          {!loading && (data?.draftConsultations.length ?? 0) > 0 && (
            <Card sx={{ ...cardSx, overflow: 'hidden' }}>
              <CardHeading title="Draft consultation notes" subtitle="Notes awaiting finalization" />
              <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
                {data!.draftConsultations.map((draft, index, list) => (
                  <Box
                    key={draft.id}
                    component={RouterLink}
                    to={`/patients/${draft.patientId}?tab=consultations`}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      px: { xs: '14px', sm: '20px' },
                      py: '10px',
                      borderBottom: index === list.length - 1 ? 'none' : '1px solid #EDF2F7',
                      textDecoration: 'none',
                      color: 'inherit',
                      '&:hover': { backgroundColor: '#FAFCFE' },
                    }}
                  >
                    <Box sx={{ width: 28, height: 28, borderRadius: '7px', backgroundColor: '#FFF4E1', color: AMBER, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <FileText size={14} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.79rem', color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {draft.patientName}
                      </Typography>
                      <Typography sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {formatDateTime(draft.consultationAt, 'd MMM yyyy, HH:mm')} · {draft.chiefComplaint}
                      </Typography>
                    </Box>
                    <ChevronRight size={16} style={{ color: '#94A3B8', flexShrink: 0 }} />
                  </Box>
                ))}
              </Box>
            </Card>
          )}

          {/* Recent assigned patients */}
          <Card sx={{ ...cardSx, overflow: 'hidden' }}>
            <CardHeading
              title="Recent patients"
              subtitle="Quick access to patients in your authorized care scope"
              action={
                <Button component={RouterLink} to="/patients" size="small" endIcon={<ChevronRight size={14} />} sx={{ fontWeight: 700, fontSize: '0.76rem', color: TEAL_DARK, minHeight: 30, px: '8px', '&:hover': { backgroundColor: '#F1FAF8' } }}>
                  My patients
                </Button>
              }
            />
            <Box sx={{ borderTop: `1px solid ${BORDER}`, p: { xs: '10px 14px 14px', sm: '12px 20px 16px' }, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: '1fr' }, gap: '8px' }}>
              {loading ? (
                <Skeleton variant="rounded" height={46} sx={{ borderRadius: '9px' }} />
              ) : (data?.recentPatients.length ?? 0) === 0 ? (
                <Typography sx={{ fontSize: '0.79rem', color: MUTED, py: '8px' }}>
                  No patients are currently linked to your appointments, admissions or operations.
                </Typography>
              ) : (
                data!.recentPatients.map((patient) => (
                  <Box
                    key={patient.id}
                    component={RouterLink}
                    to={`/patients/${patient.id}`}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '9px',
                      p: '7px 9px',
                      borderRadius: '9px',
                      border: `1px solid ${BORDER}`,
                      textDecoration: 'none',
                      color: 'inherit',
                      minWidth: 0,
                      '&:hover': { borderColor: '#B7D9D4', backgroundColor: '#F8FCFB' },
                    }}
                  >
                    <ProfileAvatar fullName={patient.fullName} photoPath={patient.photoPath} kind="patient" entityId={patient.id} size={30} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.765rem', color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {patient.fullName}
                      </Typography>
                      <Typography sx={{ fontSize: '0.665rem', color: MUTED, lineHeight: 1.4 }}>{patient.patientCode} · {patient.status}</Typography>
                    </Box>
                    <ChevronRight size={15} style={{ color: '#94A3B8', flexShrink: 0 }} />
                  </Box>
                ))
              )}
            </Box>
          </Card>
        </Box>
      </Box>

      {/* Appointment action menu */}
      <Menu
        anchorEl={actionMenu?.anchorEl ?? null}
        open={Boolean(actionMenu)}
        onClose={() => setActionMenu(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{ sx: { mt: '4px', minWidth: 188, borderRadius: '10px', border: `1px solid ${BORDER}`, boxShadow: '0 12px 32px rgba(16, 38, 60, 0.16)', py: '4px' } }}
      >
        {actionMenu
          ? [
              <MenuItem
                key="completed"
                onClick={() => {
                  const appointment = actionMenu.appointment;
                  setActionMenu(null);
                  setStatusTarget({ appointment, status: 'completed' });
                }}
                sx={{ gap: '9px', fontSize: '0.805rem', fontWeight: 600, color: '#334155', '& svg': { color: TEAL }, '&:hover': { backgroundColor: '#F4FBFA' } }}
              >
                <CheckCircle2 size={15} /> Mark completed
              </MenuItem>,
              <MenuItem
                key="no_show"
                onClick={() => {
                  const appointment = actionMenu.appointment;
                  setActionMenu(null);
                  setStatusTarget({ appointment, status: 'no_show' });
                }}
                sx={{ gap: '9px', fontSize: '0.805rem', fontWeight: 600, color: '#334155', '& svg': { color: AMBER }, '&:hover': { backgroundColor: '#FFF9F0' } }}
              >
                <UserX size={15} /> Mark no-show
              </MenuItem>,
              <MenuItem
                key="cancelled"
                onClick={() => {
                  const appointment = actionMenu.appointment;
                  setActionMenu(null);
                  setStatusTarget({ appointment, status: 'cancelled' });
                }}
                sx={{ gap: '9px', fontSize: '0.805rem', fontWeight: 600, color: '#B91C1C', '& svg': { color: '#B91C1C' }, '&:hover': { backgroundColor: '#FEF2F2' } }}
              >
                <XCircle size={15} /> Cancel appointment
              </MenuItem>,
            ]
          : []}
      </Menu>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={copy?.title ?? ''}
        description={
          statusTarget && copy ? (
            <>
              <strong>{statusTarget.appointment.appointmentCode}</strong> — {statusTarget.appointment.patientName} at {formatTime(statusTarget.appointment.startTime)}. {copy.description}
            </>
          ) : (
            ''
          )
        }
        confirmLabel={copy?.confirmLabel}
        destructive={copy?.destructive}
        loading={statusMutation.isPending}
        onConfirm={() => statusTarget && statusMutation.mutate({ id: statusTarget.appointment.id, status: statusTarget.status })}
        onClose={() => setStatusTarget(null)}
      />
    </Box>
  );
}
