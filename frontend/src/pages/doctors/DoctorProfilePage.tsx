import { useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CircularProgress,
  MenuItem,
  Select,
  Skeleton,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Activity,
  ArchiveRestore,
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
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { Panel } from '../../components/common/Panel';
import { StatusChip } from '../../components/common/StatusChip';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState } from '../../components/common/States';
import { DoctorFormDrawer } from '../../features/doctors/DoctorFormDrawer';
import { useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { doctorsApi } from '../../services/clinical';
import type { DoctorAvailability } from '../../types';
import { doctorName, formatDate, formatDateTime, formatTime, initials } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

const availabilityOptions: { value: DoctorAvailability; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'unavailable', label: 'Unavailable' },
];

export default function DoctorProfilePage() {
  const { id } = useParams();
  const doctorId = Number(id);
  const validId = Number.isInteger(doctorId) && doctorId > 0;
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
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
        <PageHeader backTo={{ label: 'Back to doctors', to: '/doctors' }} eyebrow="Medical staff" title="Doctor profile" />
        <Card>
          <ErrorState
            title={validId ? 'Doctor profile could not be loaded' : 'Invalid doctor reference'}
            message={validId ? getErrorMessage(query.error) : 'The doctor identifier in the address is not valid.'}
            onRetry={validId ? () => query.refetch() : undefined}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', pb: 3 }}>
            <Button component={RouterLink} to="/doctors" variant="outlined">
              Return to doctors
            </Button>
          </Box>
        </Card>
      </Box>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <Box className="page-enter">
        <PageHeader backTo={{ label: 'Back to doctors', to: '/doctors' }} eyebrow="Medical staff" title="Doctor profile" />
        <Skeleton variant="rounded" height={184} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, gap: 1.75, mt: 2.25 }}>
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} variant="rounded" height={92} />
          ))}
        </Box>
        <Skeleton variant="rounded" height={260} sx={{ mt: 2.25 }} />
      </Box>
    );
  }

  const doctor = query.data;
  const tone = TONE_COLORS[statusTone(doctor.availabilityStatus)];
  const stats = [
    { label: 'Total appointments', value: doctor.stats.totalAppointments, icon: CalendarDays },
    { label: 'Completed visits', value: doctor.stats.completedAppointments, icon: CheckCircle2 },
    { label: 'Upcoming visits', value: doctor.stats.upcomingAppointments, icon: CalendarCheck2 },
    { label: 'Total operations', value: doctor.stats.totalOperations, icon: Activity },
    { label: 'Scheduled operations', value: doctor.stats.scheduledOperations, icon: Clock3 },
    { label: 'Active admissions', value: doctor.stats.activeAdmissions, icon: ClipboardPlus },
  ];

  return (
    <Box className="page-enter">
      <PageHeader
        backTo={{ label: 'Back to doctors', to: '/doctors' }}
        eyebrow="Medical staff"
        title={doctorName(doctor.fullName)}
        subtitle={`${doctor.specialization} · ${doctor.departmentName}`}
      />

      {doctor.isArchived && (
        <Alert
          severity="warning"
          sx={{ mb: 2.25 }}
          action={
            <Button color="inherit" size="small" startIcon={<ArchiveRestore size={14} />} disabled={restoreMutation.isPending} onClick={() => restoreMutation.mutate()}>
              Restore doctor
            </Button>
          }
        >
          This doctor is archived. Historical records remain available, but they cannot be scheduled or edited until restored.
        </Alert>
      )}

      <Card sx={{ p: { xs: 2.5, md: 3 }, mb: 2.25 }}>
        <Box sx={{ display: 'flex', alignItems: { xs: 'flex-start', md: 'center' }, justifyContent: 'space-between', gap: 2.5, flexWrap: 'wrap' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
            <Avatar
              sx={{
                width: 66,
                height: 66,
                fontSize: 21,
                backgroundColor: '#16324F',
                color: '#FFFFFF',
                border: '3px solid #EEF3F8',
                flexShrink: 0,
              }}
            >
              {initials(doctor.fullName)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h5" component="h2" sx={{ fontSize: '1.25rem' }}>
                  {doctorName(doctor.fullName)}
                </Typography>
                {doctor.isArchived ? <StatusChip status="archived" /> : <StatusChip status={doctor.availabilityStatus} />}
              </Box>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.45 }}>
                {doctor.specialization} · {doctor.departmentName}
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 2.5 }, flexWrap: 'wrap', mt: 1.1 }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, color: 'text.secondary', fontSize: '0.78rem' }}>
                  <BadgeCheck size={14} />
                  <span className="mono">{doctor.licenseNumber}</span>
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, color: 'text.secondary', fontSize: '0.78rem' }}>
                  <Mail size={14} />
                  {doctor.email || 'No email recorded'}
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, color: 'text.secondary', fontSize: '0.78rem' }}>
                  <Phone size={14} />
                  {doctor.phone}
                </Box>
              </Box>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            {!doctor.isArchived && (
              <Select
                size="small"
                value={doctor.availabilityStatus}
                disabled={availabilityMutation.isPending}
                onChange={(event) => availabilityMutation.mutate(event.target.value as DoctorAvailability)}
                aria-label="Change availability"
                renderValue={(value) => (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot }} />
                    {statusLabel(String(value))}
                  </Box>
                )}
                sx={{
                  minWidth: 128,
                  height: 36,
                  fontSize: '0.8125rem',
                  fontWeight: 600,
                  color: tone.color,
                  backgroundColor: tone.bg,
                  borderRadius: '9px',
                  border: `1px solid ${tone.border}`,
                  '& .MuiSelect-select': { py: '6px', pl: '11px', pr: '30px !important' },
                  '& .MuiSelect-icon': { color: tone.dot },
                  '& fieldset': { display: 'none' },
                }}
              >
                {availabilityOptions.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            )}
            {!doctor.isArchived && (
              <Button variant="outlined" startIcon={<Pencil size={15} />} onClick={() => setEditOpen(true)}>
                Edit profile
              </Button>
            )}
          </Box>
        </Box>
      </Card>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, gap: 1.75, mb: 2.25 }}>
        {stats.map(({ label, value, icon: Icon }) => (
          <Card key={label} sx={{ px: 2, py: 1.65 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'text.secondary', mb: 0.9 }}>
              <Icon size={14} />
              <Typography variant="caption" sx={{ fontWeight: 600, fontSize: '0.72rem' }}>
                {label}
              </Typography>
            </Box>
            <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.5rem', lineHeight: 1.1, letterSpacing: '-0.02em' }}>
              {value}
            </Typography>
          </Card>
        ))}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, minmax(0, 1fr))' }, gap: 2.25 }}>
        <Panel title="Credentials & contact" icon={<Stethoscope size={16} />} sx={{ gridColumn: { lg: 'span 5' }, alignSelf: 'start' }}>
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

        <Box sx={{ gridColumn: { lg: 'span 7' }, display: 'flex', flexDirection: 'column', gap: 2.25, minWidth: 0 }}>
          <Panel
            title="Upcoming clinic appointments"
            subtitle={`${doctor.upcomingAppointments.length} scheduled appointment${doctor.upcomingAppointments.length === 1 ? '' : 's'}`}
            icon={<CalendarDays size={16} />}
            flush
            action={
              <Button component={RouterLink} to="/appointments" size="small" sx={{ color: 'text.secondary', fontSize: '0.78rem' }}>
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
                    <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 16, lineHeight: 1.15 }}>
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

          <Panel title="Upcoming operations" subtitle={`${doctor.upcomingOperations.length} scheduled procedure${doctor.upcomingOperations.length === 1 ? '' : 's'}`} icon={<Activity size={16} />} flush>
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
                    <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 16, lineHeight: 1.15 }}>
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
        open={editOpen}
        doctor={doctor}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          queryClient.invalidateQueries({ queryKey: ['doctor', doctorId] });
        }}
      />
    </Box>
  );
}
