import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { ProfilePhotoPicker } from '../../components/common/ProfilePhotoPicker';
import { patientsApi, type PatientPayload } from '../../services/clinical';
import type { Patient } from '../../types';
import { parseApiError } from '../../utils/errors';
import { todayISO } from '../../utils/format';

const bloodGroups = ['unknown', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

const phoneRegex = /^[+\d][\d\s\-()]{6,24}$/;

export const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the patient’s full name.').max(120, 'Name is too long.'),
    dateOfBirth: z.string().min(1, 'Date of birth is required.'),
    gender: z.enum(['male', 'female', 'other']),
    phone: z.string().trim().regex(phoneRegex, 'Enter a valid phone number.'),
    email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address.')]).optional(),
    address: z.string().trim().min(5, 'Enter the patient’s address (at least 5 characters).').max(300, 'Address is too long.'),
    bloodGroup: z.enum(bloodGroups),
    emergencyContactName: z.string().trim().max(120, 'Name is too long.').optional(),
    emergencyContactPhone: z.union([z.literal(''), z.string().trim().regex(phoneRegex, 'Enter a valid phone number.')]).optional(),
    allergies: z.string().trim().max(500, 'Allergies must be 500 characters or fewer.').optional(),
    existingConditions: z.string().trim().max(1000, 'Existing conditions must be 1000 characters or fewer.').optional(),
    medicalHistory: z.string().trim().max(2000, 'Medical history must be 2000 characters or fewer.').optional(),
  })
  .superRefine((values, ctx) => {
    const hasName = Boolean(values.emergencyContactName?.trim());
    const hasPhone = Boolean(values.emergencyContactPhone?.trim());
    if (hasName && !hasPhone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactPhone'], message: 'Add a phone number for the emergency contact.' });
    }
    if (!hasName && hasPhone) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['emergencyContactName'], message: 'Add a name for the emergency contact.' });
    }
  });

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  patient?: Patient | null;
  onSaved?: (patient: Patient) => void;
}

const emptyValues: FormValues = {
  fullName: '',
  dateOfBirth: '',
  gender: 'female',
  phone: '',
  email: '',
  address: '',
  bloodGroup: 'unknown',
  emergencyContactName: '',
  emergencyContactPhone: '',
  allergies: '',
  existingConditions: '',
  medicalHistory: '',
};

export function PatientFormDrawer({ open, onClose, patient, onSaved }: Props) {
  const isEdit = Boolean(patient);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canEditClinical = user?.role === 'admin';
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: emptyValues, mode: 'onTouched' });
  const watchedName = watch('fullName');

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setSelectedPhoto(null);
    setRemovePhoto(false);
    reset(
      patient
        ? {
            fullName: patient.fullName,
            dateOfBirth: patient.dateOfBirth,
            gender: patient.gender,
            phone: patient.phone,
            email: patient.email ?? '',
            address: patient.address,
            bloodGroup: patient.bloodGroup as FormValues['bloodGroup'],
            emergencyContactName: patient.emergencyContactName ?? '',
            emergencyContactPhone: patient.emergencyContactPhone ?? '',
            allergies: patient.allergies ?? '',
            existingConditions: patient.existingConditions ?? '',
            medicalHistory: patient.medicalHistory ?? '',
          }
        : emptyValues,
    );
  }, [open, patient, reset]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload: PatientPayload = {
        fullName: values.fullName.trim(),
        dateOfBirth: values.dateOfBirth,
        gender: values.gender,
        phone: values.phone.trim(),
        email: values.email?.trim() || null,
        address: values.address.trim(),
        bloodGroup: values.bloodGroup,
        emergencyContactName: values.emergencyContactName?.trim() || null,
        emergencyContactPhone: values.emergencyContactPhone?.trim() || null,
        allergies: values.allergies?.trim() || null,
        existingConditions: values.existingConditions?.trim() || null,
        medicalHistory: values.medicalHistory?.trim() || null,
        ...(isEdit && patient ? { expectedClinicalVersion: patient.clinicalVersion } : {}),
      };
      const photoOptions = { photo: selectedPhoto, removePhoto: removePhoto && !selectedPhoto };
      return isEdit && patient ? patientsApi.update(patient.id, payload, photoOptions) : patientsApi.create(payload, photoOptions);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `${saved.fullName}'s record was updated.` : `${saved.fullName} was registered as a patient (${saved.patientCode}).`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        const field = detail.field as keyof FormValues | undefined;
        if (field && ['fullName', 'dateOfBirth', 'gender', 'phone', 'email', 'address', 'bloodGroup', 'emergencyContactName', 'emergencyContactPhone', 'allergies', 'existingConditions', 'medicalHistory'].includes(field)) {
          setError(field, { type: 'server', message: detail.message });
        }
      }
    },
  });

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={isEdit ? 'Edit patient record' : 'Register a patient'}
      subtitle={isEdit ? `Update demographic and contact details for ${patient?.fullName}.` : 'A unique patient identifier is generated automatically when the record is saved.'}
      width={600}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="patient-form" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Register patient'}
          </Button>
        </>
      }
    >
      <Box component="form" id="patient-form" noValidate onSubmit={handleSubmit((values) => { setFormError(null); mutation.mutate(values); })} sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        <ProfilePhotoPicker
          fullName={watchedName || 'New patient'}
          kind="patient"
          entityId={patient?.id}
          currentPhotoPath={patient?.photoPath}
          photo={selectedPhoto}
          removePhoto={removePhoto}
          onPhotoChange={setSelectedPhoto}
          onRemoveChange={setRemovePhoto}
          disabled={mutation.isPending}
        />

        <Box>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.1 }}>
            Personal details
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField label="Full name" required placeholder="As shown on identification" error={Boolean(errors.fullName)} helperText={errors.fullName?.message} {...register('fullName')} />
            </Box>
            <TextField
              label="Date of birth"
              type="date"
              required
              InputLabelProps={{ shrink: true }}
              inputProps={{ max: todayISO() }}
              error={Boolean(errors.dateOfBirth)}
              helperText={errors.dateOfBirth?.message}
              {...register('dateOfBirth')}
            />
            <Controller
              name="gender"
              control={control}
              render={({ field }) => (
                <TextField select label="Gender" required value={field.value} onChange={field.onChange} error={Boolean(errors.gender)} helperText={errors.gender?.message}>
                  <MenuItem value="female">Female</MenuItem>
                  <MenuItem value="male">Male</MenuItem>
                  <MenuItem value="other">Other</MenuItem>
                </TextField>
              )}
            />
            <TextField label="Phone number" required placeholder="+86 138 0000 0000" error={Boolean(errors.phone)} helperText={errors.phone?.message} {...register('phone')} />
            <TextField label="Email address" type="email" placeholder="Optional" error={Boolean(errors.email)} helperText={errors.email?.message} {...register('email')} />
            <Controller
              name="bloodGroup"
              control={control}
              render={({ field }) => (
                <TextField select label="Blood group" value={field.value} onChange={field.onChange} error={Boolean(errors.bloodGroup)} helperText={errors.bloodGroup?.message}>
                  {bloodGroups.map((group) => (
                    <MenuItem key={group} value={group}>
                      {group === 'unknown' ? 'Unknown / not tested' : group}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField label="Home address" required multiline minRows={2} placeholder="Street, district, city" error={Boolean(errors.address)} helperText={errors.address?.message} {...register('address')} />
            </Box>
          </Box>
        </Box>

        <Box sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 0.5 }}>
            Emergency contact
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1.5 }}>
            Optional — provide both a name and a phone number, or leave both blank.
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField label="Contact name" placeholder="Full name" error={Boolean(errors.emergencyContactName)} helperText={errors.emergencyContactName?.message} {...register('emergencyContactName')} />
            <TextField label="Contact phone" placeholder="+86 138 0000 0000" error={Boolean(errors.emergencyContactPhone)} helperText={errors.emergencyContactPhone?.message} {...register('emergencyContactPhone')} />
          </Box>
        </Box>

        {canEditClinical && (
          <Box sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 0.5 }}>
              Medical history
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1.5 }}>
              Optional clinical summary recorded by an administrator. Do not guess or auto-populate clinical information.
            </Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField label="Allergies" placeholder="Known allergies, or leave blank if none recorded" error={Boolean(errors.allergies)} helperText={errors.allergies?.message} {...register('allergies')} />
              <TextField label="Existing medical conditions" multiline minRows={2} placeholder="Confirmed chronic or active conditions" error={Boolean(errors.existingConditions)} helperText={errors.existingConditions?.message} {...register('existingConditions')} />
              <TextField label="Relevant medical history" multiline minRows={3} placeholder="Previous procedures, significant history or clinical context" error={Boolean(errors.medicalHistory)} helperText={errors.medicalHistory?.message} {...register('medicalHistory')} />
            </Box>
          </Box>
        )}
      </Box>
    </SideDrawer>
  );
}
