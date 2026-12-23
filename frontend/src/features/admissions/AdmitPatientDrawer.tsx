import { useLayoutEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { PatientAutocomplete, type PatientOption } from '../../components/forms/PatientAutocomplete';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { admissionsApi, cabinsApi, doctorsApi } from '../../services/clinical';
import type { Admission, AdmissionPayload } from '../../types';
import { cabinTypeLabel, doctorName, todayISO } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { parseApiError } from '../../utils/errors';

const schema = z.object({
  patientId: z.number().int().positive('Select a patient.'),
  cabinId: z.number({ invalid_type_error: 'Select an available cabin.' }).int().positive('Select an available cabin.'),
  doctorId: z.number({ invalid_type_error: 'Select an attending doctor.' }).int().positive('Select an attending doctor.'),
  expectedDischargeDate: z.string().optional(),
  admissionReason: z.string().trim().min(3, 'Enter the reason for admission.').max(255, 'Reason is too long.'),
  notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer.').optional(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  presetPatientId?: number | null;
  presetCabinId?: number | null;
  onSaved?: (admission: Admission) => void;
}

export function AdmitPatientDrawer({ open, onClose, presetPatientId, presetCabinId, onSaved }: Props) {
  const toast = useToast();
  const { user } = useAuth();
  const canManageClinicalNotes = user?.role !== 'staff';
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);

  const cabinsQuery = useQuery({
    queryKey: ['cabins', 'available-for-admission'],
    queryFn: () => cabinsApi.list({ status: 'available', page: 1, limit: 200, sortBy: 'cabinNumber', sortOrder: 'asc' }),
    enabled: open,
    staleTime: 15_000,
  });
  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'available-for-admission'],
    queryFn: () => doctorsApi.list({ availability: 'available', page: 1, limit: 100, sortBy: 'fullName', sortOrder: 'asc' }),
    enabled: open,
    staleTime: 30_000,
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { patientId: 0, cabinId: 0, doctorId: 0, expectedDischargeDate: '', admissionReason: '', notes: '' },
    mode: 'onTouched',
  });

  // Layout effect runs before the child PatientAutocomplete's passive preset effect,
  // so a deep-linked patient is not wiped when the preset query is already cached.
  useLayoutEffect(() => {
    if (!open) return;
    setFormError(null);
    setSelectedPatient(null);
    reset({
      patientId: 0,
      cabinId: presetCabinId ?? 0,
      doctorId: 0,
      expectedDischargeDate: '',
      admissionReason: '',
      notes: '',
    });
  }, [open, presetCabinId, reset]);

  const availableCabins = useMemo(() => cabinsQuery.data?.data ?? [], [cabinsQuery.data]);
  const availableDoctors = useMemo(
    () => (doctorsQuery.data?.data ?? []).filter((doctor) => !doctor.isArchived && doctor.availabilityStatus === 'available'),
    [doctorsQuery.data],
  );

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload: AdmissionPayload = {
        patientId: values.patientId,
        cabinId: values.cabinId,
        doctorId: values.doctorId,
        expectedDischargeDate: values.expectedDischargeDate || null,
        admissionReason: values.admissionReason.trim(),
      };
      if (canManageClinicalNotes) payload.notes = values.notes?.trim() || null;
      return admissionsApi.create(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(`Patient admitted to cabin ${saved.cabinNumber} (${saved.admissionCode}).`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        const field = detail.field as keyof FormValues | undefined;
        if (field && ['patientId', 'cabinId', 'doctorId', 'expectedDischargeDate', 'admissionReason', 'notes'].includes(field)) {
          setError(field, { type: 'server', message: detail.message });
        }
      }
    },
  });

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    if (!selectedPatient) {
      setError('patientId', { type: 'manual', message: 'Select a patient to admit.' });
      return;
    }
    mutation.mutate(values);
  };

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title="Admit a patient"
      subtitle="The cabin becomes occupied and the patient’s status changes to admitted in a single transaction."
      width={590}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="admit-form" variant="contained" disabled={mutation.isPending || availableCabins.length === 0} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Admitting…' : 'Confirm admission'}
          </Button>
        </>
      }
    >
      <Box component="form" id="admit-form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2.4 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        {availableCabins.length === 0 && !cabinsQuery.isLoading && (
          <Alert severity="warning">
            No cabins are currently available. Discharge an inpatient or mark a maintenance cabin as available before admitting a new patient.
          </Alert>
        )}

        <Box>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Patient, cabin & attending doctor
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
                presetPatientId={presetPatientId}
                required
                error={Boolean(errors.patientId)}
                helperText={errors.patientId?.message ?? 'Already-admitted patients are rejected by the server.'}
              />
            </Box>
            <Controller
              name="cabinId"
              control={control}
              render={({ field }) => (
                <TextField
                  select
                  label="Available cabin"
                  required
                  value={field.value > 0 ? field.value : ''}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  error={Boolean(errors.cabinId)}
                  helperText={errors.cabinId?.message}
                  SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
                >
                  <MenuItem value="" disabled>
                    {cabinsQuery.isLoading ? 'Loading available cabins…' : 'Select an available cabin'}
                  </MenuItem>
                  {availableCabins.map((cabin) => (
                    <MenuItem key={cabin.id} value={cabin.id}>
                      {cabin.cabinNumber} · {cabinTypeLabel(cabin.cabinType)} · Floor {cabin.floor}{cabin.dailyRate ? ` · ${formatMoney(cabin.dailyRate)}/day` : ''}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Controller
              name="doctorId"
              control={control}
              render={({ field }) => (
                <TextField
                  select
                  label="Attending doctor"
                  required
                  value={field.value > 0 ? field.value : ''}
                  onChange={(event) => field.onChange(Number(event.target.value))}
                  error={Boolean(errors.doctorId)}
                  helperText={errors.doctorId?.message}
                  SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
                >
                  <MenuItem value="" disabled>
                    {doctorsQuery.isLoading ? 'Loading doctors…' : 'Select an available doctor'}
                  </MenuItem>
                  {availableDoctors.map((doctor) => (
                    <MenuItem key={doctor.id} value={doctor.id}>
                      {doctorName(doctor.fullName)} · {doctor.departmentName}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
          </Box>
        </Box>

        <Box sx={{ pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
            Admission details
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '220px 1fr' }, gap: 2 }}>
            <TextField
              label="Expected discharge date"
              type="date"
              InputLabelProps={{ shrink: true }}
              inputProps={{ min: todayISO() }}
              error={Boolean(errors.expectedDischargeDate)}
              helperText={errors.expectedDischargeDate?.message ?? 'Optional estimate.'}
              {...register('expectedDischargeDate')}
            />
            <TextField label="Reason for admission" required placeholder="e.g. Post-operative observation" error={Boolean(errors.admissionReason)} helperText={errors.admissionReason?.message} {...register('admissionReason')} />
            {canManageClinicalNotes && (
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <TextField label="Admission notes" multiline minRows={3} placeholder="Optional clinical notes, monitoring instructions or allergies" error={Boolean(errors.notes)} helperText={errors.notes?.message} {...register('notes')} />
              </Box>
            )}
          </Box>
        </Box>

        <Alert severity="info" sx={{ fontSize: '0.8rem' }}>
          The admission timestamp is recorded automatically at confirmation. Cabin charges accrue per started calendar day using the cabin’s daily rate.
        </Alert>
      </Box>
    </SideDrawer>
  );
}
