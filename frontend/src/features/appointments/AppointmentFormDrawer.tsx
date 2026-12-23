import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { PatientAutocomplete, type PatientOption } from '../../components/forms/PatientAutocomplete';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { appointmentsApi, departmentsApi, doctorsApi } from '../../services/clinical';
import type { Appointment, AppointmentPayload } from '../../types';
import { doctorName, durationBetween, formatDuration, todayISO, toTimeInput } from '../../utils/format';
import { statusLabel } from '../../utils/status';
import { parseApiError } from '../../utils/errors';

const CLINIC_OPEN_MIN = 8 * 60;
const CLINIC_CLOSE_MIN = 20 * 60;

export const schema = z
  .object({
    patientId: z.number().int().positive('Select a patient.'),
    doctorId: z.number({ error: 'Select a doctor.' }).int().positive('Select an available doctor.'),
    appointmentDate: z.string().min(1, 'Appointment date is required.'),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a start time.'),
    durationMinutes: z.coerce.number<number>().int().refine((value) => [15, 30, 45, 60, 90, 120].includes(value), 'Choose a valid duration.'),
    reason: z.string().trim().min(3, 'Enter a reason for the visit.').max(255, 'Reason is too long.'),
    notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer.').optional(),
  })
  .superRefine((values, ctx) => {
    const [hours, minutes] = values.startTime.split(':').map(Number);
    const start = hours * 60 + minutes;
    const end = start + values.durationMinutes;
    if (start < CLINIC_OPEN_MIN || end > CLINIC_CLOSE_MIN) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startTime'], message: 'Choose a slot within clinic hours (08:00 – 20:00).' });
    }
    const slot = new Date(`${values.appointmentDate}T${values.startTime}:00`);
    if (!Number.isNaN(slot.getTime()) && slot.getTime() <= Date.now()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startTime'], message: 'Choose a future date and time.' });
    }
  });

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  appointment?: Appointment | null;
  presetPatientId?: number | null;
  initialDate?: string | null;
  onSaved?: (appointment: Appointment) => void;
}

const durations = [15, 30, 45, 60, 90, 120];

export function AppointmentFormDrawer({ open, onClose, appointment, presetPatientId, initialDate, onSaved }: Props) {
  const isEdit = Boolean(appointment);
  const toast = useToast();
  const { user } = useAuth();
  const canManageClinicalNotes = user?.role !== 'staff';
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);
  const [departmentFilter, setDepartmentFilter] = useState('');

  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => departmentsApi.list(), enabled: open, staleTime: 60_000 });
  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'selectable'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'fullName', sortOrder: 'asc', includeArchived: true }),
    enabled: open,
    staleTime: 30_000,
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      patientId: 0,
      doctorId: 0,
      appointmentDate: initialDate && initialDate >= todayISO() ? initialDate : todayISO(),
      startTime: '09:00',
      durationMinutes: 30,
      reason: '',
      notes: '',
    },
    mode: 'onTouched',
  });

  // Layout effect runs before the child PatientAutocomplete's passive preset effect,
  // so a deep-linked patient is not wiped when the preset is already cached.
  useLayoutEffect(() => {
    if (!open) return;
    setFormError(null);
    setDepartmentFilter(appointment ? String(appointment.departmentId) : '');
    if (appointment) {
      setSelectedPatient({
        id: appointment.patientId,
        patientCode: appointment.patientCode,
        fullName: appointment.patientName,
        phone: appointment.patientPhone,
        status: 'active',
      });
      reset({
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        appointmentDate: appointment.appointmentDate,
        startTime: toTimeInput(appointment.startTime),
        durationMinutes: Math.max(15, durationBetween(appointment.startTime, appointment.endTime)) || 30,
        reason: appointment.reason,
        notes: appointment.notes ?? '',
      });
    } else {
      setSelectedPatient(null);
      reset({
        patientId: 0,
        doctorId: 0,
        appointmentDate: initialDate && initialDate >= todayISO() ? initialDate : todayISO(),
        startTime: '09:00',
        durationMinutes: 30,
        reason: '',
        notes: '',
      });
    }
  }, [open, appointment, reset, initialDate]);

  const doctors = useMemo(() => {
    const list = doctorsQuery.data?.data ?? [];
    return list.filter((doctor) => {
      const selectable = (!doctor.isArchived && doctor.availabilityStatus === 'available') || doctor.id === appointment?.doctorId;
      const inDepartment = !departmentFilter || doctor.departmentId === Number(departmentFilter);
      return selectable && inDepartment;
    });
  }, [doctorsQuery.data, departmentFilter, appointment?.doctorId]);

  const startTime = watch('startTime');
  const duration = Number(watch('durationMinutes'));
  const selectedDoctorId = Number(watch('doctorId'));
  const selectedDoctor = (doctorsQuery.data?.data ?? []).find((doctor) => doctor.id === selectedDoctorId);
  const selectedDoctorUnavailable = Boolean(
    selectedDoctor && (selectedDoctor.isArchived || selectedDoctor.availabilityStatus !== 'available'),
  );
  const estimatedEnd = useMemo(() => {
    if (!/^\d{2}:\d{2}$/.test(startTime) || !duration) return null;
    const [h, m] = startTime.split(':').map(Number);
    const total = h * 60 + m + duration;
    if (total >= 1440) return null;
    const eh = Math.floor(total / 60);
    const em = total % 60;
    const suffix = eh >= 12 ? 'PM' : 'AM';
    return `${eh % 12 === 0 ? 12 : eh % 12}:${String(em).padStart(2, '0')} ${suffix}`;
  }, [startTime, duration]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload: AppointmentPayload = {
        patientId: values.patientId,
        doctorId: values.doctorId,
        appointmentDate: values.appointmentDate,
        startTime: values.startTime,
        durationMinutes: values.durationMinutes,
        reason: values.reason.trim(),
      };
      if (canManageClinicalNotes) payload.notes = values.notes?.trim() || null;
      return isEdit && appointment ? appointmentsApi.update(appointment.id, payload) : appointmentsApi.create(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `Appointment ${saved.appointmentCode} was rescheduled.` : `Appointment ${saved.appointmentCode} was booked.`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        const field = detail.field as keyof FormValues | undefined;
        if (field && ['patientId', 'doctorId', 'appointmentDate', 'startTime', 'durationMinutes', 'reason', 'notes'].includes(field)) {
          setError(field, { type: 'server', message: detail.message });
        }
      }
    },
  });

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    if (!selectedPatient) {
      setError('patientId', { type: 'manual', message: 'Select a patient for this appointment.' });
      return;
    }
    mutation.mutate(values);
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={isEdit ? 'Reschedule appointment' : 'Book an appointment'}
      subtitle={isEdit ? `Update ${appointment?.appointmentCode}. Conflicts are re-checked for the new slot.` : 'Patient, doctor and slot conflicts are validated on the server before confirmation.'}
      width={590}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="appointment-form" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Book appointment'}
          </Button>
        </>
      }
    >
      <Box component="form" id="appointment-form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        <Box>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Patient & clinician
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <PatientAutocomplete
                value={selectedPatient}
                onChange={(patient) => {
                  setSelectedPatient(patient);
                  setValue('patientId', patient?.id ?? 0, { shouldValidate: true });
                  if (patient) clearErrors('patientId');
                }}
                presetPatientId={!isEdit ? presetPatientId : null}
                required
                error={Boolean(errors.patientId)}
                helperText={errors.patientId?.message ?? 'Search by name, patient ID or phone number.'}
              />
            </Box>
            <Controller
              name="doctorId"
              control={control}
              render={({ field }) => (
                <TextField
                  select
                  label="Doctor"
                  required
                  value={field.value > 0 ? field.value : ''}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  error={Boolean(errors.doctorId)}
                  helperText={errors.doctorId?.message ?? (doctors.length === 0 && !doctorsQuery.isLoading ? 'No available doctors in this selection.' : undefined)}
                  SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
                >
                  <MenuItem value="" disabled>
                    {doctorsQuery.isLoading ? 'Loading doctors…' : 'Select an available doctor'}
                  </MenuItem>
                  {doctors.map((doctor) => {
                    const selectable = !doctor.isArchived && doctor.availabilityStatus === 'available';
                    return (
                      <MenuItem key={doctor.id} value={doctor.id}>
                        {doctorName(doctor.fullName)} · {doctor.departmentName}
                        {selectable ? '' : ` — currently ${doctor.isArchived ? 'archived' : statusLabel(doctor.availabilityStatus).toLowerCase()}`}
                      </MenuItem>
                    );
                  })}
                </TextField>
              )}
            />
            <TextField select label="Filter doctors by department" value={departmentFilter} onChange={(event) => { setDepartmentFilter(event.target.value); if (event.target.value && Number(event.target.value) !== appointment?.departmentId) setValue('doctorId', 0); }}>
              <MenuItem value="">All departments</MenuItem>
              {(departmentsQuery.data ?? []).map((department) => (
                <MenuItem key={department.id} value={String(department.id)}>
                  {department.name}
                </MenuItem>
              ))}
            </TextField>
          </Box>
          {selectedDoctorUnavailable && selectedDoctor && (
            <Alert severity="warning" sx={{ mt: 1.75 }}>
              {doctorName(selectedDoctor.fullName)} is currently {selectedDoctor.isArchived ? 'archived' : statusLabel(selectedDoctor.availabilityStatus).toLowerCase()} and cannot be scheduled. Choose an available doctor to save changes.
            </Alert>
          )}
        </Box>

        <Box sx={{ pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Date, time & reason
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Appointment date"
              type="date"
              required
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: todayISO() }}
              error={Boolean(errors.appointmentDate)}
              helperText={errors.appointmentDate?.message}
              {...register('appointmentDate')}
            />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
              <TextField label="Start time" type="time" required InputLabelProps={{ shrink: true }} error={Boolean(errors.startTime)} helperText={errors.startTime?.message} {...register('startTime')} />
              <Controller
                name="durationMinutes"
                control={control}
                render={({ field }) => (
                  <TextField select label="Duration" value={field.value} onChange={(event) => field.onChange(Number(event.target.value))} error={Boolean(errors.durationMinutes)} helperText={errors.durationMinutes?.message}>
                    {durations.map((value) => (
                      <MenuItem key={value} value={value}>
                        {formatDuration(value)}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Box>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              {estimatedEnd ? (
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, px: 1.25, py: 0.65, borderRadius: '8px', backgroundColor: '#F8FAFC', border: '1px solid', borderColor: 'divider', fontSize: '0.78rem', color: 'text.secondary', mt: -0.5 }}>
                  Ends at <strong style={{ color: '#162337' }}>{estimatedEnd}</strong> · clinic hours 8:00 AM – 8:00 PM
                </Box>
              ) : (
                <Box sx={{ fontSize: '0.78rem', color: 'error.main', mt: -0.5 }}>This slot would run past midnight. Choose an earlier time or shorter duration.</Box>
              )}
            </Box>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField label="Reason for visit" required placeholder="e.g. Follow-up cardiology review" error={Boolean(errors.reason)} helperText={errors.reason?.message} {...register('reason')} />
            </Box>
            {canManageClinicalNotes && (
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <TextField label="Internal notes" multiline minRows={2.5} placeholder="Optional preparation notes for the clinical team" error={Boolean(errors.notes)} helperText={errors.notes?.message} {...register('notes')} />
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </SideDrawer>
  );
}
