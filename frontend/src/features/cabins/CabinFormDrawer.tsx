import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, InputAdornment, MenuItem, TextField, Typography } from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { useToast } from '../../contexts/ToastContext';
import { cabinsApi } from '../../services/clinical';
import type { Cabin, CabinType } from '../../types';
import { parseApiError } from '../../utils/errors';

export const schema = z.object({
  cabinNumber: z
    .string()
    .trim()
    .min(1, 'Cabin number is required.')
    .max(16, 'Cabin number must be 16 characters or fewer.')
    .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/, 'Use letters, numbers and hyphens only.'),
  floor: z.coerce.number<number>().int('Floor must be a whole number.').min(0, 'Floor cannot be negative.').max(100, 'Floor must be 100 or below.'),
  cabinType: z.enum(['general', 'vip', 'icu']),
  dailyRate: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter a daily rate with up to two decimal places.'),
  status: z.enum(['available', 'maintenance']),
  notes: z.string().trim().max(255, 'Notes must be 255 characters or fewer.').optional(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  cabin?: Cabin | null;
  defaultFloor?: number;
  onSaved?: (cabin: Cabin) => void;
}

const typeOptions: { value: CabinType; label: string; hint: string }[] = [
  { value: 'general', label: 'General', hint: 'Standard inpatient ward room' },
  { value: 'vip', label: 'VIP', hint: 'Private suite with premium amenities' },
  { value: 'icu', label: 'ICU', hint: 'Intensive care with central monitoring' },
];

export function CabinFormDrawer({ open, onClose, cabin, defaultFloor, onSaved }: Props) {
  const isEdit = Boolean(cabin);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { cabinNumber: '', floor: 1, cabinType: 'general', dailyRate: '450.00', status: 'available', notes: '' },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset({
      cabinNumber: cabin?.cabinNumber ?? '',
      floor: cabin?.floor ?? defaultFloor ?? 1,
      cabinType: cabin?.cabinType ?? 'general',
      dailyRate: cabin?.dailyRate ?? '450.00',
      status: cabin?.status === 'maintenance' ? 'maintenance' : 'available',
      notes: cabin?.notes ?? '',
    });
  }, [open, cabin, defaultFloor, reset]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = {
        cabinNumber: values.cabinNumber.trim().toUpperCase(),
        floor: values.floor,
        cabinType: values.cabinType,
        dailyRate: values.dailyRate,
        status: values.status,
        notes: values.notes?.trim() || null,
      };
      return isEdit && cabin ? cabinsApi.update(cabin.id, payload) : cabinsApi.create(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `Cabin ${saved.cabinNumber} was updated.` : `Cabin ${saved.cabinNumber} was added.`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        const field = detail.field as keyof FormValues | undefined;
        if (field && ['cabinNumber', 'floor', 'cabinType', 'dailyRate', 'status', 'notes'].includes(field)) {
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
      title={isEdit ? `Edit cabin ${cabin?.cabinNumber}` : 'Add a cabin'}
      subtitle={isEdit ? 'Update room attributes and daily rate. Occupied cabins must be discharged before changes.' : 'Cabins become available for admission as soon as they are created.'}
      width={560}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="cabin-form" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Add cabin'}
          </Button>
        </>
      }
    >
      <Box component="form" id="cabin-form" noValidate onSubmit={handleSubmit((values) => { setFormError(null); mutation.mutate(values); })} sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField
            label="Cabin number"
            required
            placeholder="e.g. CAB-207"
            error={Boolean(errors.cabinNumber)}
            helperText={errors.cabinNumber?.message ?? 'Must be unique across the hospital.'}
            inputProps={{ style: { textTransform: 'uppercase' } }}
            {...register('cabinNumber')}
          />
          <TextField label="Floor" type="number" required inputProps={{ min: 0, max: 100 }} error={Boolean(errors.floor)} helperText={errors.floor?.message} {...register('floor', { valueAsNumber: true })} />
          <Controller
            name="cabinType"
            control={control}
            render={({ field }) => (
              <TextField select label="Cabin type" required value={field.value} onChange={field.onChange} error={Boolean(errors.cabinType)} helperText={errors.cabinType?.message}>
                {typeOptions.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <TextField
            label="Daily rate"
            required
            placeholder="450.00"
            error={Boolean(errors.dailyRate)}
            helperText={errors.dailyRate?.message ?? 'Charged per started calendar day.'}
            InputProps={{ startAdornment: <InputAdornment position="start">¥</InputAdornment> }}
            inputMode="decimal"
            {...register('dailyRate')}
          />
          <Controller
            name="status"
            control={control}
            render={({ field }) => (
              <TextField select label="Status" value={field.value} onChange={field.onChange} error={Boolean(errors.status)} helperText={errors.status?.message}>
                <MenuItem value="available">Available for admission</MenuItem>
                <MenuItem value="maintenance">Under maintenance</MenuItem>
              </TextField>
            )}
          />
          <Box sx={{ gridColumn: { sm: 'span 2' } }}>
            <TextField label="Notes" multiline minRows={2.5} placeholder="Optional room notes, e.g. garden-facing or near nurses' station" error={Boolean(errors.notes)} helperText={errors.notes?.message} {...register('notes')} />
          </Box>
        </Box>
        <Box sx={{ p: 1.6, borderRadius: '6px', backgroundColor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', fontSize: '0.63rem' }}>
            Cabin type guide
          </Typography>
          {typeOptions.map((option) => (
            <Typography key={option.value} variant="caption" sx={{ display: 'block', color: 'text.secondary', mt: 0.5, lineHeight: 1.5 }}>
              <strong style={{ color: '#162337' }}>{option.label}:</strong> {option.hint}
            </Typography>
          ))}
        </Box>
      </Box>
    </SideDrawer>
  );
}
