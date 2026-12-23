import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { PatientAutocomplete, type PatientOption } from '../../components/forms/PatientAutocomplete';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { doctorsApi, operationsApi } from '../../services/clinical';
import type { Operation, OperationPayload } from '../../types';
import { doctorName, durationBetween, formatDuration, todayISO, toTimeInput } from '../../utils/format';
import { parseApiError } from '../../utils/errors';

const THEATRE_OPEN_MIN = 7 * 60;
const THEATRE_CLOSE_MIN = 22 * 60;

export const schema = z
  .object({
    patientId: z.number().int().positive('Select a patient.'),
    doctorId: z.number({ error: 'Select a surgeon.' }).int().positive('Select an available surgeon.'),
    operationName: z.string().trim().min(3, 'Enter the operation name.').max(180, 'Operation name is too long.'),
    operationDate: z.string().min(1, 'Operation date is required.'),
    startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a start time.'),
    durationMinutes: z.coerce
      .number<number>()
      .int()
      .min(30, 'Minimum duration is 30 minutes.')
      .max(480, 'Maximum duration is 8 hours.')
      .refine((value) => value % 15 === 0, 'Duration must be in 15-minute increments.'),
    cost: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter a non-negative cost with up to two decimal places.'),
    notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer.').optional(),
  })
  .superRefine((values, ctx) => {
    const [hours, minutes] = values.startTime.split(':').map(Number);
    const start = hours * 60 + minutes;
    const end = start + values.durationMinutes;
    if (start < THEATRE_OPEN_MIN || end > THEATRE_CLOSE_MIN) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startTime'], message: 'Choose a slot within theatre hours (07:00 – 22:00).' });
    }
    const slot = new Date(`${values.operationDate}T${values.startTime}:00`);
    if (!Number.isNaN(slot.getTime()) && slot.getTime() <= Date.now()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['startTime'], message: 'Choose a future date and time.' });
    }
  });

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  operation?: Operation | null;
  presetPatientId?: number | null;
  onSaved?: (operation: Operation) => void;
}

const durationOptions = Array.from({ length: (480 - 30) / 15 + 1 }, (_, index) => 30 + index * 15);

export function OperationFormDrawer({ open, onClose, operation, presetPatientId, onSaved }: Props) {
  const isEdit = Boolean(operation);
  const toast = useToast();
  const { user } = useAuth();
  const canManageClinicalNotes = user?.role !== 'staff';
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);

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
    defaultValues: { patientId: 0, doctorId: 0, operationName: '', operationDate: todayISO(), startTime: '08:00', durationMinutes: 60, cost: '', notes: '' },
    mode: 'onTouched',
  });

  // Layout effect runs before the child PatientAutocomplete's passive preset effect.
  useLayoutEffect(() => {
    if (!open) return;
    setFormError(null);
    if (operation) {
      setSelectedPatient({ id: operation.patientId, patientCode: operation.patientCode, fullName: operation.patientName, phone: '', status: 'active' });
      reset({
        patientId: operation.patientId,
        doctorId: operation.doctorId,
        operationName: operation.operationName,
        operationDate: operation.operationDate,
        startTime: toTimeInput(operation.startTime),
        durationMinutes: Math.max(30, durationBetween(operation.startTime, operation.endTime)) || 60,
        cost: operation.cost,
        notes: operation.notes ?? '',
      });
    } else {
      setSelectedPatient(null);
      reset({ patientId: 0, doctorId: 0, operationName: '', operationDate: todayISO(), startTime: '08:00', durationMinutes: 60, cost: '', notes: '' });
    }
  }, [open, operation, reset]);

  const doctors = useMemo(
    () => (doctorsQuery.data?.data ?? []).filter((doctor) => (!doctor.isArchived && doctor.availabilityStatus === 'available') || doctor.id === operation?.doctorId),
    [doctorsQuery.data, operation?.doctorId],
  );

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
    return `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
  }, [startTime, duration]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload: OperationPayload = {
        patientId: values.patientId,
        doctorId: values.doctorId,
        operationName: values.operationName.trim(),
        operationDate: values.operationDate,
        startTime: values.startTime,
        durationMinutes: values.durationMinutes,
        cost: values.cost,
      };
      if (canManageClinicalNotes) payload.notes = values.notes?.trim() || null;
      return isEdit && operation ? operationsApi.update(operation.id, payload) : operationsApi.create(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `Operation ${saved.operationCode} was updated.` : `Operation ${saved.operationCode} was scheduled.`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        const field = detail.field as keyof FormValues | undefined;
        if (field && ['patientId', 'doctorId', 'operationName', 'operationDate', 'startTime', 'durationMinutes', 'cost', 'notes'].includes(field)) {
          setError(field, { type: 'server', message: detail.message });
        }
      }
    },
  });

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    if (!selectedPatient) {
      setError('patientId', { type: 'manual', message: 'Select a patient for this operation.' });
      return;
    }
    mutation.mutate(values);
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={isEdit ? 'Edit scheduled operation' : 'Schedule an operation'}
      subtitle={isEdit ? `Update ${operation?.operationCode}. Conflicts with appointments and operations are re-checked.` : 'The surgeon and patient must both be free for the entire procedure.'}
      width={600}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="operation-form" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Schedule operation'}
          </Button>
        </>
      }
    >
      <Box component="form" id="operation-form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        <Box>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Patient & surgeon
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
                  label="Surgeon"
                  required
                  value={field.value > 0 ? field.value : ''}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  error={Boolean(errors.doctorId)}
                  helperText={errors.doctorId?.message}
                  SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
                >
                  <MenuItem value="" disabled>
                    {doctorsQuery.isLoading ? 'Loading surgeons…' : 'Select an available surgeon'}
                  </MenuItem>
                  {doctors.map((doctor) => {
                    const selectable = !doctor.isArchived && doctor.availabilityStatus === 'available';
                    return (
                      <MenuItem key={doctor.id} value={doctor.id}>
                        {doctorName(doctor.fullName)} · {doctor.departmentName} · {doctor.specialization}
                        {selectable ? '' : ` — currently ${doctor.isArchived ? 'archived' : doctor.availabilityStatus === 'on_leave' ? 'on leave' : 'unavailable'}`}
                      </MenuItem>
                    );
                  })}
                </TextField>
              )}
            />
            <TextField label="Operation name" required placeholder="e.g. Laparoscopic cholecystectomy" error={Boolean(errors.operationName)} helperText={errors.operationName?.message} {...register('operationName')} />
          </Box>
          {selectedDoctorUnavailable && selectedDoctor && (
            <Alert severity="warning" sx={{ mt: 1.75 }}>
              {doctorName(selectedDoctor.fullName)} is currently {selectedDoctor.isArchived ? 'archived' : selectedDoctor.availabilityStatus === 'on_leave' ? 'on leave' : 'unavailable'} and cannot be scheduled. Choose an available surgeon to save changes.
            </Alert>
          )}
        </Box>

        <Box sx={{ pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Theatre slot & cost
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Operation date"
              type="date"
              required
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: todayISO() }}
              error={Boolean(errors.operationDate)}
              helperText={errors.operationDate?.message}
              {...register('operationDate')}
            />
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
              <TextField label="Start time" type="time" required InputLabelProps={{ shrink: true }} error={Boolean(errors.startTime)} helperText={errors.startTime?.message} {...register('startTime')} />
              <Controller
                name="durationMinutes"
                control={control}
                render={({ field }) => (
                  <TextField select label="Duration" value={field.value} onChange={(event) => field.onChange(Number(event.target.value))} error={Boolean(errors.durationMinutes)} helperText={errors.durationMinutes?.message}>
                    {durationOptions.map((value) => (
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
                  Theatre slot <strong style={{ color: '#162337' }}>{startTime} – {estimatedEnd}</strong> · theatre hours 07:00 – 22:00
                </Box>
              ) : (
                <Box sx={{ fontSize: '0.78rem', color: 'error.main', mt: -0.5 }}>The procedure would run past midnight. Choose an earlier start or shorter duration.</Box>
              )}
            </Box>
            <TextField
              label="Operation cost"
              required
              placeholder="0.00"
              InputProps={{ startAdornment: <InputAdornment position="start">¥</InputAdornment> }}
              inputMode="decimal"
              error={Boolean(errors.cost)}
              helperText={errors.cost?.message ?? 'Can be added to an inpatient invoice as an operation charge.'}
              {...register('cost')}
            />
            {canManageClinicalNotes && (
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <TextField label="Pre-operative notes" multiline minRows={2.5} placeholder="Optional notes for the theatre team" error={Boolean(errors.notes)} helperText={errors.notes?.message} {...register('notes')} />
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </SideDrawer>
  );
}
