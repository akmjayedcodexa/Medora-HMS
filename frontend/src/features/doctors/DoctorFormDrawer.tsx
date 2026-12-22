import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import { Trash2, Upload } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { SideDrawer } from '../../components/common/SideDrawer';
import { useToast } from '../../contexts/ToastContext';
import { departmentsApi, doctorsApi } from '../../services/clinical';
import type { Doctor } from '../../types';
import { getErrorMessage, parseApiError } from '../../utils/errors';
import { todayISO } from '../../utils/format';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const MUTED = '#64748B';
const TEAL = '#0E9388';
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const schema = z.object({
  fullName: z.string().trim().min(2, 'Enter the doctor’s full name.').max(120, 'Name is too long.'),
  licenseNumber: z
    .string()
    .trim()
    .min(4, 'License number must be at least 4 characters.')
    .max(40, 'License number is too long.')
    .regex(/^[A-Za-z0-9][A-Za-z0-9/-]*$/, 'Use letters, numbers, hyphens and slashes only.'),
  departmentId: z.number({ invalid_type_error: 'Select a department.' }).int().positive('Select a department.'),
  specialization: z.string().trim().min(2, 'Enter a specialization.').max(120, 'Specialization is too long.'),
  qualifications: z.string().trim().min(2, 'Enter qualifications.').max(255, 'Qualifications are too long.'),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address.')]).optional(),
  phone: z.string().trim().regex(/^[+\d][\d\s\-()]{6,24}$/, 'Enter a valid phone number.'),
  joinedDate: z.string().min(1, 'Joining date is required.'),
  availabilityStatus: z.enum(['available', 'on_leave', 'unavailable']),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  doctor?: Doctor | null;
  onSaved?: (doctor: Doctor) => void;
}

const availabilityOptions = [
  { value: 'available', label: 'Available — can be scheduled' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'unavailable', label: 'Unavailable' },
];

function validatePhotoFile(file: File): string | null {
  const type = file.type.toLowerCase();
  const extensionAllowed = /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!ALLOWED_PHOTO_TYPES.includes(type) && !(type === '' && extensionAllowed)) {
    return 'Photo must be a JPEG, PNG or WebP image.';
  }
  if (file.size === 0) return 'Choose a non-empty JPEG, PNG or WebP image.';
  if (file.size > MAX_PHOTO_BYTES) return 'Photo must be 2 MB or smaller.';
  return null;
}

export function DoctorFormDrawer({ open, onClose, doctor, onSaved }: Props) {
  const isEdit = Boolean(doctor);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    enabled: open,
    staleTime: 60_000,
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: '',
      licenseNumber: '',
      departmentId: 0,
      specialization: '',
      qualifications: '',
      email: '',
      phone: '',
      joinedDate: todayISO(),
      availabilityStatus: 'available',
    },
    mode: 'onTouched',
  });

  const watchedName = watch('fullName');

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setSelectedPhoto(null);
    setRemovePhoto(false);
    setPhotoError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    reset({
      fullName: doctor?.fullName ?? '',
      licenseNumber: doctor?.licenseNumber ?? '',
      departmentId: doctor?.departmentId ?? 0,
      specialization: doctor?.specialization ?? '',
      qualifications: doctor?.qualifications ?? '',
      email: doctor?.email ?? '',
      phone: doctor?.phone ?? '',
      joinedDate: doctor?.joinedDate ?? todayISO(),
      availabilityStatus: doctor?.availabilityStatus ?? 'available',
    });
  }, [open, doctor, reset]);

  // Create (and revoke) an object URL for the local preview of a newly chosen file.
  useEffect(() => {
    if (!selectedPhoto) {
      setPhotoPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(selectedPhoto);
    setPhotoPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedPhoto]);

  const handlePhotoSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const problem = validatePhotoFile(file);
    if (problem) {
      setPhotoError(problem);
      event.target.value = '';
      return;
    }
    setPhotoError(null);
    setRemovePhoto(false);
    setSelectedPhoto(file);
  };

  const handleRemovePhoto = () => {
    setSelectedPhoto(null);
    setRemovePhoto(Boolean(doctor?.photoPath));
    setPhotoError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const mutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const payload = {
        fullName: values.fullName.trim(),
        licenseNumber: values.licenseNumber.trim().toUpperCase(),
        departmentId: values.departmentId,
        specialization: values.specialization.trim(),
        qualifications: values.qualifications.trim(),
        email: values.email?.trim() || null,
        phone: values.phone.trim(),
        joinedDate: values.joinedDate,
      };
      if (isEdit && doctor) {
        return doctorsApi.update(doctor.id, payload, {
          photo: selectedPhoto,
          removePhoto: removePhoto && !selectedPhoto,
        });
      }
      return doctorsApi.create({ ...payload, availabilityStatus: values.availabilityStatus }, selectedPhoto);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `${saved.fullName}'s profile was updated.` : `${saved.fullName} was added to the medical staff.`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      let hasPhotoIssue = false;
      let hasOtherIssues = false;
      for (const detail of parsed.details) {
        if (detail.field === 'photo') {
          hasPhotoIssue = true;
          setPhotoError(detail.message);
        } else if (detail.field && detail.field in schema.shape) {
          hasOtherIssues = true;
          setError(detail.field as keyof FormValues, { type: 'server', message: detail.message });
        }
      }
      if (!hasPhotoIssue || hasOtherIssues || parsed.details.length === 0) {
        setFormError(parsed.message || getErrorMessage(error));
      }
    },
  });

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    setPhotoError(null);
    mutation.mutate(values);
  };

  const existingPhoto = Boolean(doctor?.photoPath) && !removePhoto;
  const displayPhoto = selectedPhoto && photoPreviewUrl ? photoPreviewUrl : existingPhoto ? doctor?.photoPath : null;
  const canRemovePhoto = Boolean(selectedPhoto) || existingPhoto;
  const photoHelper = selectedPhoto
    ? 'Selected photo will be saved with this profile. JPEG, PNG or WebP, up to 2 MB.'
    : removePhoto && doctor?.photoPath
      ? 'Current photo will be removed when you save. Upload a new image to keep one instead.'
      : isEdit && doctor?.photoPath
        ? 'JPEG, PNG or WebP, up to 2 MB. Upload a new image to replace the current photo.'
        : 'Optional. JPEG, PNG or WebP, up to 2 MB. Without a photo, initials are shown.';

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={isEdit ? 'Edit doctor profile' : 'Add a doctor'}
      subtitle={isEdit ? `Update credentials and department for ${doctor?.fullName}.` : 'Register a clinician so they can be assigned to appointments, admissions and operations.'}
      width={590}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="doctor-form" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Add doctor'}
          </Button>
        </>
      }
    >
      <Box component="form" id="doctor-form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            p: '14px 16px',
            borderRadius: '12px',
            border: '1px solid #E2EAF1',
            backgroundColor: '#F8FBFC',
            flexWrap: 'wrap',
          }}
        >
          <DoctorAvatar fullName={watchedName || 'New doctor'} photoPath={displayPhoto} size={72} ring />
          <Box sx={{ flex: '1 1 210px', minWidth: 0 }}>
            <Typography component="div" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.86rem', color: NAVY, lineHeight: 1.3 }}>
              Profile photo
            </Typography>
            <Typography sx={{ color: MUTED, fontSize: '0.745rem', mt: '3px', lineHeight: 1.45 }}>{photoHelper}</Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mt: 1.1 }}>
              <Button
                type="button"
                size="small"
                variant="outlined"
                startIcon={<Upload size={13} />}
                disabled={mutation.isPending}
                onClick={() => fileInputRef.current?.click()}
                sx={{
                  height: 32,
                  px: '11px',
                  borderRadius: '8px',
                  borderColor: '#CFDCE8',
                  color: NAVY,
                  fontWeight: 700,
                  fontSize: '0.76rem',
                  backgroundColor: '#FFFFFF',
                  '&:hover': { borderColor: TEAL, backgroundColor: '#F2FBFA' },
                }}
              >
                {displayPhoto ? 'Replace photo' : 'Upload photo'}
              </Button>
              {canRemovePhoto && (
                <Button
                  type="button"
                  size="small"
                  color="inherit"
                  startIcon={<Trash2 size={13} />}
                  disabled={mutation.isPending}
                  onClick={handleRemovePhoto}
                  sx={{ height: 32, px: '9px', borderRadius: '8px', color: '#5B6E82', fontWeight: 600, fontSize: '0.76rem' }}
                >
                  Remove photo
                </Button>
              )}
            </Box>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              aria-label="Doctor profile photo"
              onChange={handlePhotoSelect}
              style={{ display: 'none' }}
            />
            {photoError && (
              <Typography role="alert" sx={{ color: '#B91C1C', fontSize: '0.745rem', fontWeight: 600, mt: 0.85, lineHeight: 1.4 }}>
                {photoError}
              </Typography>
            )}
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField label="Full name" required placeholder="e.g. Aisha Rahman" error={Boolean(errors.fullName)} helperText={errors.fullName?.message} {...register('fullName')} />
          <TextField
            label="License number"
            required
            placeholder="e.g. LIC-CARD-1001"
            error={Boolean(errors.licenseNumber)}
            helperText={errors.licenseNumber?.message ?? 'Must be unique across all doctors.'}
            inputProps={{ style: { textTransform: 'uppercase' } }}
            {...register('licenseNumber')}
          />
          <Controller
            name="departmentId"
            control={control}
            render={({ field }) => (
              <TextField
                select
                label="Department"
                required
                value={field.value > 0 ? field.value : ''}
                onChange={(event) => field.onChange(Number(event.target.value))}
                error={Boolean(errors.departmentId)}
                helperText={errors.departmentId?.message}
                SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 300 } } } }}
              >
                <MenuItem value="" disabled>
                  Select a department
                </MenuItem>
                {(departmentsQuery.data ?? []).map((department) => (
                  <MenuItem key={department.id} value={department.id}>
                    {department.name}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <TextField label="Specialization" required placeholder="e.g. Interventional Cardiology" error={Boolean(errors.specialization)} helperText={errors.specialization?.message} {...register('specialization')} />
          <Box sx={{ gridColumn: { sm: 'span 2' } }}>
            <TextField label="Qualifications" required placeholder="e.g. MBBS, MD (Cardiology), FACC" error={Boolean(errors.qualifications)} helperText={errors.qualifications?.message} {...register('qualifications')} />
          </Box>
          <TextField label="Email address" type="email" placeholder="name@medora.health" error={Boolean(errors.email)} helperText={errors.email?.message} {...register('email')} />
          <TextField label="Phone number" required placeholder="+86 25 5550 2101" error={Boolean(errors.phone)} helperText={errors.phone?.message} {...register('phone')} />
          <TextField
            label="Joining date"
            type="date"
            required
            InputLabelProps={{ shrink: true }}
            inputProps={{ max: todayISO() }}
            error={Boolean(errors.joinedDate)}
            helperText={errors.joinedDate?.message}
            {...register('joinedDate')}
          />
          {!isEdit ? (
            <Controller
              name="availabilityStatus"
              control={control}
              render={({ field }) => (
                <TextField select label="Initial availability" value={field.value} onChange={field.onChange} error={Boolean(errors.availabilityStatus)} helperText={errors.availabilityStatus?.message}>
                  {availabilityOptions.map((option) => (
                    <MenuItem key={option.value} value={option.value}>
                      {option.label}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
          ) : (
            <Box sx={{ display: 'flex', alignItems: 'center', px: 1.25, borderRadius: '5px', border: '1px dashed', borderColor: 'divider', backgroundColor: '#F8FAFC' }}>
              <Box>
                <Box component="span" sx={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: 'text.primary' }}>
                  Availability is managed separately
                </Box>
                <Box component="span" sx={{ display: 'block', fontSize: 11.5, color: 'text.secondary' }}>
                  Use the availability control on the profile to mark leave or unavailability.
                </Box>
              </Box>
            </Box>
          )}
        </Box>

        {departmentsQuery.isError && (
          <Alert severity="warning">Departments could not be loaded. Close this panel and check your connection before trying again.</Alert>
        )}
      </Box>
    </SideDrawer>
  );
}
