import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { useToast } from '../../contexts/ToastContext';
import { patientsApi } from '../../services/clinical';
import type { Patient, PatientDetail } from '../../types';
import { parseApiError } from '../../utils/errors';

export const schema = z.object({
  allergies: z.string().trim().max(500, 'Allergies must be 500 characters or fewer.'),
  existingConditions: z.string().trim().max(1000, 'Existing conditions must be 1000 characters or fewer.'),
  medicalHistory: z.string().trim().max(2000, 'Medical history must be 2000 characters or fewer.'),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  patient: Patient | null;
  onSaved?: (patient: PatientDetail) => void;
}

/**
 * Narrow clinical-summary editor for authorized administrators and treating
 * doctors. Only allergies, existing conditions and medical history are sent;
 * administrative and identity fields can never be changed through this form.
 */
export function ClinicalSummaryDrawer({ open, onClose, patient, onSaved }: Props) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { allergies: '', existingConditions: '', medicalHistory: '' },
    mode: 'onTouched',
  });

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset({
      allergies: patient?.allergies ?? '',
      existingConditions: patient?.existingConditions ?? '',
      medicalHistory: patient?.medicalHistory ?? '',
    });
  }, [open, patient, reset]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      if (!patient) throw new Error('Patient is not loaded.');
      return patientsApi.updateClinicalSummary(patient.id, {
        version: patient.clinicalVersion,
        allergies: values.allergies.trim() || null,
        existingConditions: values.existingConditions.trim() || null,
        medicalHistory: values.medicalHistory.trim() || null,
      });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(`Clinical summary updated for ${saved.fullName}.`);
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      if (parsed.code === 'CLINICAL_VERSION_CONFLICT') {
        // Refresh the background patient record so closing/reopening loads the latest version.
        if (patient) queryClient.invalidateQueries({ queryKey: ['patient', patient.id] });
      }
    },
  });

  const archived = patient?.status === 'archived';

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title="Edit clinical information"
      subtitle={patient ? `Allergies, existing conditions and relevant history for ${patient.fullName}.` : 'Clinical summary'}
      width={540}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="clinical-summary-form"
            variant="contained"
            disabled={mutation.isPending || archived || !patient}
            startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}
          >
            {mutation.isPending ? 'Saving…' : 'Save clinical information'}
          </Button>
        </>
      }
    >
      <Box
        component="form"
        id="clinical-summary-form"
        noValidate
        onSubmit={handleSubmit((values) => {
          setFormError(null);
          mutation.mutate(values);
        })}
        sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}
      >
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}
        {archived && (
          <Alert severity="info">Archived patient records cannot be edited. Restore the patient record first.</Alert>
        )}
        <Alert severity="info" sx={{ fontSize: '0.78rem' }}>
          Only the clinical summary fields below can be changed here. Changes record your account, timestamp and a version history; another clinician's more recent update is never silently overwritten.
        </Alert>
        <TextField
          label="Allergies"
          placeholder="Known allergies, or leave blank if none recorded"
          error={Boolean(errors.allergies)}
          helperText={errors.allergies?.message}
          {...register('allergies')}
        />
        <TextField
          label="Existing medical conditions"
          multiline
          minRows={2}
          placeholder="Confirmed chronic or active conditions"
          error={Boolean(errors.existingConditions)}
          helperText={errors.existingConditions?.message}
          {...register('existingConditions')}
        />
        <TextField
          label="Relevant medical history"
          multiline
          minRows={3}
          placeholder="Previous procedures, significant history or clinical context"
          error={Boolean(errors.medicalHistory)}
          helperText={errors.medicalHistory?.message}
          {...register('medicalHistory')}
        />
        {patient && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Current clinical summary version: {patient.clinicalVersion}
          </Typography>
        )}
      </Box>
    </SideDrawer>
  );
}
