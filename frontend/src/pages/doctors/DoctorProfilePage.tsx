import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  MenuItem,
  Select,
  Skeleton,
  Typography,
} from '@mui/material';
import {
  Activity,
  ArchiveRestore,
  ArrowLeft,
  BadgeCheck,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardPlus,
  Clock3,
  Mail,
  Pencil,
  Phone,
  Stethoscope,
} from 'lucide-react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { Panel } from '../../components/common/Panel';
import { StatusChip } from '../../components/common/StatusChip';
import { MetricStrip } from '../../components/common/MetricStrip';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState } from '../../components/common/States';
import { DoctorFormDrawer } from '../../features/doctors/DoctorFormDrawer';
import { useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { doctorsApi } from '../../services/clinical';
import type { DoctorAvailability } from '../../types';
import { doctorName, formatDate, formatDateTime, formatTime } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';
import { useAuth } from '../../contexts/AuthContext';

/* ------------------------------------------------------------------ */
/* Doctor profile design tokens — shared with the redesigned Doctors   */
/* directory and the rest of the operational pages.                    */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

const availabilityOptions: { value: DoctorAvailability; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'unavailable', label: 'Unavailable' },
];

function ProfileHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <Box component="header" sx={{ mb: { xs: '16px', sm: '22px' } }}>
      <Box
        component={RouterLink}
        to="/doctors"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          mb: '10px',
          color: '#51657B',
          fontSize: '0.78rem',
          fontWeight: 600,
          transition: 'color 140ms ease',
          '&:hover': { color: TEAL_DARK },
        }}
      >
        <ArrowLeft size={14} />
        Back to doctors
      </Box>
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
          mb: '7px',
        }}
      >
        <Box component="span" aria-hidden sx={{ width: 22, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
        Medical staff
      </Typography>
      <Typography
        component="h1"
        sx={{
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: { xs: '1.85rem', md: '2.3rem' },
          lineHeight: 1.08,
          letterSpacing: '-0.032em',
          color: NAVY,
        }}
      >
        {title}
      </Typography>
      {subtitle && (
        <Typography sx={{ color: MUTED, fontSize: { xs: '0.88rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}

export default function DoctorProfilePage() {
  const { id } = useParams();
  const doctorId = Number(id);
  const validId = Number.isInteger(doctorId) && doctorId > 0;
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDoctor } = useAuth();
  const [editOpen, setEditOpen] = useState(false);

  const query = useQuery({
    queryKey: ['doctor', doctorId],
    queryFn: () => doctorsApi.get(doctorId),
    enabled: validId,
  });

  useDocumentTitle(query.data ? doctorName(query.data.fullName) : 'Doctor profile');

  const availabilityMutation = useMutation({
    mutationFn: (status: DoctorAvailability) => doctorsApi.changeAvailability(doctorId, status),
    onSuccess: async (doctor) => {
      await queryClient.invalidateQueries();
      toast.success(`Availability updated to ${statusLabel(doctor.availabilityStatus).toLowerCase()}.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const restoreMutation = useMutation({
    mutationFn: () => doctorsApi.restore(doctorId),
    onSuccess: async (doctor) => {
      await queryClient.invalidateQueries();
      toast.success(`${doctorName(doctor.fullName)} was restored to active staff.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (!validId || (query.isError && !query.isLoading)) {
    return (
      <Box className="page-enter">
        <ProfileHeading title="Doctor profile" />
        <Card sx={cardSx}>
          <ErrorState
            title={validId ? 'Doctor profile could not be loaded' : 'Invalid doctor reference'}
            message={validId ? getErrorMessage(query.error) : 'The doctor identifier in the address is not valid.'}
            onRetry={validId ? () => query.refetch() : undefined}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', pb: 3 }}>
            <Button component={RouterLink} to={isDoctor ? '/' : '/doctors'} variant="outlined">
              {isDoctor ? 'Return to dashboard' : 'Return to doctors'}
            </Button>
          </Box>
        </Card>
      </Box>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <Box className="page-enter">
        <ProfileHeading title="Doctor profile" />
        <Skeleton variant="rounded" height={148} sx={{ borderRadius: '14px' }} />
        <Skeleton variant="rounded" height={84} sx={{ mt: '18px', borderRadius: '14px' }} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, minmax(0, 1fr))' }, gap: '18px', mt: '18px' }}>
          <Skeleton variant="rounded" height={340} sx={{ gridColumn: { lg: 'span 5' }, borderRadius: '14px' }} />
          <Skeleton variant="rounded" height={300} sx={{ gridColumn: { lg: 'span 7' }, borderRadius: '14px' }} />
        </Box>
      </Box>
    );
  }

  const doctor = query.data;
  const tone = TONE_COLORS[statusTone(doctor.availabilityStatus)];
  const metricItems = [
    { label: 'Total appointments', value: doctor.stats.totalAppointments, icon: CalendarDays },
    { label: 'Completed visits', value: doctor.stats.completedAppointments, icon: CheckCircle2, tone: 'teal' as const },
    { label: 'Upcoming visits', value: doctor.stats.upcomingAppointments, icon: CalendarCheck2, tone: 'blue' as const },
    { label: 'Total operations', value: doctor.stats.totalOperations, icon: Activity },
    { label: 'Scheduled operations', value: doctor.stats.scheduledOperations, icon: Clock3, tone: 'amber' as const },
    { label: 'Active admissions', value: doctor.stats.activeAdmissions, icon: ClipboardPlus, tone: 'slate' as const },
  ];

  return (
    <Box className="page-enter">
      <ProfileHeading title={doctorName(doctor.fullName)} subtitle={`${doctor.specialization} · ${doctor.departmentName}`} />

      {doctor.isArchived && (
        <Alert
          severity="warning"
          sx={{ mb: '18px', borderRadius: '12px' }}
          action={
            !isDoctor ? (
              <Button color="inherit" size="small" startIcon={<ArchiveRestore size={14} />} disabled={restoreMutation.isPending} onClick={() => restoreMutation.mutate()}>
                Restore doctor
              </Button>
            ) : undefined
          }
        >
          This doctor is archived. Historical records remain available, but they cannot be scheduled or edited until restored.
        </Alert>
      )}

      {/* Profile hero card */}
      <Card sx={{ ...cardSx, p: { xs: '16px', sm: '20px 22px' }, mb: '18px' }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: { xs: 'flex-start', md: 'center' },
            justifyContent: 'space-between',
            gap: '16px 24px',
            flexWrap: 'wrap',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '14px', sm: '20px' }, minWidth: 0, flex: '1 1 340px' }}>
            <DoctorAvatar
              fullName={doctor.fullName}
              photoPath={doctor.photoPath}
              size={108}
              ring
              sx={{ width: { xs: 84, sm: 108 }, height: { xs: 84, sm: 108 }, fontSize: { xs: 27, sm: 35 } }}
            />
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <Typography
                  component="h2"
                  sx={{
                    fontFamily: FONT,
                    fontWeight: 800,
                    fontSize: { xs: '1.2rem', sm: '1.4rem' },
                    letterSpacing: '-0.022em',
                    color: NAVY,
                    lineHeight: 1.25,
                  }}
                >
                  {doctorName(doctor.fullName)}
                </Typography>
                {doctor.isArchived ? <StatusChip status="archived" /> : <StatusChip status={doctor.availabilityStatus} />}
              </Box>
              <Typography sx={{ color: MUTED, fontSize: { xs: '0.8rem', sm: '0.86rem' }, mt: '4px', lineHeight: 1.45 }}>
                {doctor.specialization} · {doctor.departmentName}
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '8px 14px', sm: '10px 22px' }, flexWrap: 'wrap', mt: '11px' }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#51657B', fontSize: '0.775rem', minWidth: 0 }}>
                  <BadgeCheck size={15} style={{ color: TEAL, flexShrink: 0 }} />
                  <span className="mono">{doctor.licenseNumber}</span>
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#51657B', fontSize: '0.775rem', minWidth: 0 }}>
                  <Mail size={14} style={{ flexShrink: 0 }} />
                  <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {doctor.email || 'No email recorded'}
                  </Box>
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#51657B', fontSize: '0.775rem' }}>
                  <Phone size={14} style={{ flexShrink: 0 }} />
                  {doctor.phone}
                </Box>
              </Box>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', width: { xs: '100%', md: 'auto' } }}>
            {!doctor.isArchived && (
              <Select
                size="small"
                value={doctor.availabilityStatus}
                disabled={availabilityMutation.isPending}
                onChange={(event) => availabilityMutation.mutate(event.target.value as DoctorAvailability)}
                SelectDisplayProps={{ 'aria-label': 'Change availability' }}
                renderValue={(value) => (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
                    {availabilityMutation.isPending ? <CircularProgress size={10} /> : <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot }} />}
                    {statusLabel(String(value))}
                  </Box>
                )}
                sx={{
                  minWidth: 128,
                  height: 38,
                  fontSize: '0.815rem',
                  fontWeight: 700,
                  color: tone.color,
                  backgroundColor: tone.bg,
                  borderRadius: '9px',
                  border: `1px solid ${tone.border}`,
                  '& .MuiSelect-select': { py: '6px', pl: '12px', pr: '32px !important' },
                  '& .MuiSelect-icon': { fontSize: 19, color: tone.dot },
                  '& fieldset': { display: 'none' },
                  '&.Mui-disabled': { opacity: 0.75, backgroundColor: tone.bg, color: tone.color, WebkitTextFillColor: tone.color },
                }}
              >
                {availabilityOptions.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            )}
            {!doctor.isArchived && !isDoctor && (
              <Button
                variant="outlined"
                startIcon={<Pencil size={15} />}
                onClick={() => setEditOpen(true)}
                sx={{
                  height: 38,
                  px: '15px',
                  borderRadius: '9px',
                  borderColor: '#CBD8E4',
                  color: NAVY,
                  fontWeight: 700,
                  fontSize: '0.82rem',
                  backgroundColor: '#FFFFFF',
                  '&:hover': { borderColor: TEAL, backgroundColor: '#F3FBFA' },
                }}
              >
                Edit profile
              </Button>
            )}
          </Box>
        </Box>
      </Card>

      <MetricStrip items={metricItems} columns={{ xs: 2, sm: 3, md: 6, lg: 6 }} compact wrapLabels sx={{ mb: '18px', borderRadius: '12px' }} />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, minmax(0, 1fr))' }, gap: '18px' }}>
        <Panel
          title="Credentials & contact"
          icon={<Stethoscope size={16} />}
          sx={{
            gridColumn: { lg: 'span 5' },
            '@media (min-width: 1200px) and (max-width: 1379px)': { gridColumn: 'span 6' },
            alignSelf: 'start',
            borderRadius: '14px',
            borderColor: BORDER,
            boxShadow: CARD_SHADOW,
          }}
        >
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.1 }}>
            <DetailItem label="Doctor ID">
              <span className="mono">{doctor.doctorCode}</span>
            </DetailItem>
            <DetailItem label="License number">
              <span className="mono">{doctor.licenseNumber}</span>
            </DetailItem>
            <DetailItem label="Department">{doctor.departmentName}</DetailItem>
            <DetailItem label="Joined Medora">{formatDate(doctor.joinedDate, 'd MMMM yyyy')}</DetailItem>
            <DetailItem label="Specialization">{doctor.specialization}</DetailItem>
            <DetailItem label="Availability">{doctor.isArchived ? 'Archived' : statusLabel(doctor.availabilityStatus)}</DetailItem>
            <DetailItem label="Qualifications" span={2}>
              {doctor.qualifications}
            </DetailItem>
            <DetailItem label="Email address">{doctor.email || 'Not recorded'}</DetailItem>
            <DetailItem label="Phone number">{doctor.phone}</DetailItem>
            <DetailItem label="Record created">{formatDateTime(doctor.createdAt)}</DetailItem>
            <DetailItem label="Last updated">{formatDateTime(doctor.updatedAt)}</DetailItem>
          </Box>
        </Panel>

        <Box
          sx={{
            gridColumn: { lg: 'span 7' },
            '@media (min-width: 1200px) and (max-width: 1379px)': { gridColumn: 'span 6' },
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            minWidth: 0,
          }}
        >
          <Panel
            title="Upcoming clinic appointments"
            subtitle={`${doctor.upcomingAppointments.length} scheduled appointment${doctor.upcomingAppointments.length === 1 ? '' : 's'}`}
            icon={<CalendarDays size={16} />}
            flush
            sx={{ borderRadius: '14px', borderColor: BORDER, boxShadow: CARD_SHADOW }}
            action={
              <Button component={RouterLink} to="/appointments" size="small" sx={{ color: MUTED, fontSize: '0.78rem' }}>
                All appointments
              </Button>
            }
          >
            {doctor.upcomingAppointments.length === 0 ? (
              <EmptyState icon={CalendarDays} title="No upcoming appointments" description="New bookings assigned to this doctor will appear here." compact />
            ) : (
              doctor.upcomingAppointments.map((appointment, index) => (
                <Box
                  key={appointment.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 2.5,
                    py: 1.3,
                    borderBottom: index === doctor.upcomingAppointments.length - 1 ? 'none' : '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box sx={{ width: 46, textAlign: 'center', flexShrink: 0 }}>
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'secondary.dark', textTransform: 'uppercase', fontSize: 10 }}>
                      {formatDate(appointment.appointmentDate, 'MMM')}
                    </Typography>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: 16, lineHeight: 1.15 }}>
                      {formatDate(appointment.appointmentDate, 'd')}
                    </Typography>
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {appointment.patientName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap component="span" display="block">
                      {formatTime(appointment.startTime)} – {formatTime(appointment.endTime)} · {appointment.reason}
                    </Typography>
                  </Box>
                  <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'block' }, flexShrink: 0 }}>
                    {appointment.appointmentCode}
                  </Typography>
                  <StatusChip status={appointment.status} size="small" />
                </Box>
              ))
            )}
          </Panel>

          <Panel
            title="Upcoming operations"
            subtitle={`${doctor.upcomingOperations.length} scheduled procedure${doctor.upcomingOperations.length === 1 ? '' : 's'}`}
            icon={<Activity size={16} />}
            flush
            sx={{ borderRadius: '14px', borderColor: BORDER, boxShadow: CARD_SHADOW }}
          >
            {doctor.upcomingOperations.length === 0 ? (
              <EmptyState icon={Activity} title="No upcoming operations" description="Surgical procedures assigned to this doctor will appear here." compact />
            ) : (
              doctor.upcomingOperations.map((operation, index) => (
                <Box
                  key={operation.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 2.5,
                    py: 1.3,
                    borderBottom: index === doctor.upcomingOperations.length - 1 ? 'none' : '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box sx={{ width: 46, textAlign: 'center', flexShrink: 0 }}>
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'secondary.dark', textTransform: 'uppercase', fontSize: 10 }}>
                      {formatDate(operation.operationDate, 'MMM')}
                    </Typography>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: 16, lineHeight: 1.15 }}>
                      {formatDate(operation.operationDate, 'd')}
                    </Typography>
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {operation.operationName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap component="span" display="block">
                      {operation.patientName} · {formatTime(operation.startTime)} – {formatTime(operation.endTime)}
                    </Typography>
                  </Box>
                  <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'block' }, flexShrink: 0 }}>
                    {operation.operationCode}
                  </Typography>
                  <StatusChip status={operation.status} size="small" />
                </Box>
              ))
            )}
          </Panel>
        </Box>
      </Box>

      <DoctorFormDrawer
        open={editOpen && !isDoctor}
        doctor={doctor}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['doctor', doctorId] });
        }}
      />
    </Box>
  );
}
