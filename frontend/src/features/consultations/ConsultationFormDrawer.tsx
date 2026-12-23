import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Typography } from '@mui/material';
import { CheckCircle2, Save } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { SideDrawer } from '../../components/common/SideDrawer';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { consultationsApi } from '../../services/clinical';
import type { Consultation, ConsultationPayload, PatientAdmission, PatientAppointment } from '../../types';
import { formatDate, formatTime } from '../../utils/format';
import { parseApiError } from '../../utils/errors';

export type ConsultationFormMode = 'create' | 'edit' | 'amend';

interface Props {
  open: boolean;
  onClose: () => void;
  mode: ConsultationFormMode;
  patientId: number;
  patientName: string;
  appointments: PatientAppointment[];
  admissions: PatientAdmission[];
  consultation?: Consultation | null;
  onSaved?: (consultation: Consultation) => void;
}

export const schema = z.object({
  consultationAt: z.string().min(1, 'Consultation date and time is required.'),
  appointmentId: z.string().optional(),
  admissionId: z.string().optional(),
  chiefComplaint: z.string().trim().min(2, 'Enter the chief complaint or reason for consultation.').max(255, 'Chief complaint is too long.'),
  clinicalObservations: z.string().trim().max(4000, 'Observations are too long.').optional(),
  diagnosis: z.string().trim().max(2000, 'Diagnosis is too long.').optional(),
  treatmentPlan: z.string().trim().max(2000, 'Treatment plan is too long.').optional(),
  followUpDate: z.string().optional(),
  additionalNotes: z.string().trim().max(2000, 'Additional notes are too long.').optional(),
  amendmentReason: z.string().trim().max(500, 'Amendment reason is too long.').optional(),
});

type FormValues = z.infer<typeof schema>;

function toDateTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(' ', 'T').slice(0, 16);
}

function clean(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function ConsultationFormDrawer({ open, onClose, mode, patientId, patientName, appointments, admissions, consultation, onSaved }: Props) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const isAmend = mode === 'amend';
  const isEdit = mode === 'edit';

  const {
    register,
    control,
    reset,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), mode: 'onTouched' });

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset({
      consultationAt: consultation ? toDateTimeInput(consultation.consultationAt) : format(new Date(), "yyyy-MM-dd'T'HH:mm"),
      appointmentId: consultation?.appointmentId ? String(consultation.appointmentId) : '',
      admissionId: consultation?.admissionId ? String(consultation.admissionId) : '',
      chiefComplaint: consultation?.chiefComplaint ?? '',
      clinicalObservations: consultation?.clinicalObservations ?? '',
      diagnosis: consultation?.diagnosis ?? '',
      treatmentPlan: consultation?.treatmentPlan ?? '',
      followUpDate: consultation?.followUpDate ? consultation.followUpDate.slice(0, 10) : '',
      additionalNotes: consultation?.additionalNotes ?? '',
      amendmentReason: '',
    });
  }, [open, consultation, reset]);

  const ownAppointments = appointments.filter(
    (appointment) => appointment.doctorId === user?.doctorId && appointment.status !== 'cancelled',
  );
  const ownAdmissions = admissions.filter((admission) => admission.doctorId === user?.doctorId);

  const mutation = useMutation({
    mutationFn: async ({ values, finalize }: { values: FormValues; finalize: boolean }) => {
      const payload: ConsultationPayload = {
        appointmentId: values.appointmentId ? Number(values.appointmentId) : null,
        admissionId: values.admissionId ? Number(values.admissionId) : null,
        consultationAt: values.consultationAt,
        chiefComplaint: values.chiefComplaint.trim(),
        clinicalObservations: clean(values.clinicalObservations),
        diagnosis: clean(values.diagnosis),
        treatmentPlan: clean(values.treatmentPlan),
        followUpDate: values.followUpDate || null,
        additionalNotes: clean(values.additionalNotes),
      };
      if (isAmend && consultation) {
        const amended = await consultationsApi.amend(consultation.id, {
          ...payload,
          amendmentReason: values.amendmentReason?.trim() ?? '',
        });
        return { consultation: amended, outcome: 'amended' as const };
      }
      if (isEdit && consultation) {
        const updated = await consultationsApi.update(consultation.id, payload);
        if (finalize && updated.status === 'draft') {
          const finalized = await consultationsApi.finalize(consultation.id);
          return { consultation: finalized, outcome: 'finalized' as const };
        }
        return { consultation: updated, outcome: updated.status === 'finalized' ? ('finalized' as const) : ('draft' as const) };
      }
      const created = await consultationsApi.create({ patientId, ...payload, status: finalize ? 'finalized' : 'draft' });
      return { consultation: created, outcome: finalize ? ('finalized' as const) : ('draft' as const) };
    },
    onSuccess: async ({ consultation: saved, outcome }) => {
      await queryClient.invalidateQueries({ queryKey: ['patient', patientId] });
      await queryClient.invalidateQueries({ queryKey: ['consultation'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'doctor'] });
      await queryClient.invalidateQueries({ queryKey: ['consultations'] });
      toast.success(
        outcome === 'amended'
          ? `Consultation note amended (revision v${Math.max(1, saved.revisions?.length ?? 0)}).`
          : outcome === 'finalized'
            ? 'Consultation note finalized.'
            : 'Consultation draft saved.',
      );
      onSaved?.(saved);
      onClose();
    },
    onError: (error) => setFormError(parseApiError(error).message),
  });

  const submit = (finalize: boolean) =>
    handleSubmit((values) => {
      if (isAmend && (values.amendmentReason?.trim().length ?? 0) < 3) {
        setError('amendmentReason', { type: 'manual', message: 'Explain why this finalized note is being amended.' });
        return;
      }
      setFormError(null);
      mutation.mutate({ values, finalize });
    })();

  const title = isAmend ? 'Amend consultation note' : isEdit ? 'Edit draft consultation' : 'New consultation note';
  const subtitle = isAmend
    ? `Finalized notes are never overwritten. Record a reason and the updated note for ${patientName}; the previous version is preserved.`
    : isEdit
      ? `Update the draft for ${patientName} and save it again or finalize it when ready.`
      : `Record a consultation for ${patientName}. It is saved as a draft until you finalize it.`;

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={title}
      subtitle={subtitle}
      width={620}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          {isAmend ? (
            <Button
              type="button"
              variant="contained"
              disabled={mutation.isPending}
              onClick={() => submit(false)}
              startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : <CheckCircle2 size={15} />}
            >
              {mutation.isPending ? 'Submitting…' : 'Submit amendment'}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outlined"
                disabled={mutation.isPending}
                onClick={() => submit(false)}
                startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : <Save size={15} />}
              >
                Save draft
              </Button>
              <Button
                type="button"
                variant="contained"
                disabled={mutation.isPending}
                onClick={() => submit(true)}
                startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : <CheckCircle2 size={15} />}
              >
                {isEdit ? 'Finalize note' : 'Save & finalize'}
              </Button>
            </>
          )}
        </>
      }
    >
      <Box component="form" noValidate onSubmit={(event) => event.preventDefault()} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {formError && (
          <Alert severity="error" onClose={() => setFormError(null)}>
            {formError}
          </Alert>
        )}
        {isAmend && (
          <Alert severity="info">
            Finalized consultation notes cannot be edited or deleted. Submitting an amendment stores a snapshot of the previous version with your reason in the amendment history.
          </Alert>
        )}
        <Box>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.1 }}>
            Consultation context
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
            <TextField
              label="Consultation date & time"
              type="datetime-local"
              required
              InputLabelProps={{ shrink: true }}
              error={Boolean(errors.consultationAt)}
              helperText={errors.consultationAt?.message}
              {...register('consultationAt')}
            />
            <TextField
              label="Follow-up date"
              type="date"
              InputLabelProps={{ shrink: true }}
              error={Boolean(errors.followUpDate)}
              helperText={errors.followUpDate?.message ?? 'Optional'}
              {...register('followUpDate')}
            />
            <Controller
              name="appointmentId"
              control={control}
              render={({ field }) => (
                <TextField select label="Related appointment" value={field.value ?? ''} onChange={field.onChange} helperText="Optional · assigned to you" error={Boolean(errors.appointmentId)}>
                  <MenuItem value="">Not linked</MenuItem>
                  {ownAppointments.map((appointment) => (
                    <MenuItem key={appointment.id} value={String(appointment.id)}>
                      {appointment.appointmentCode} · {formatDate(appointment.appointmentDate, 'd MMM yyyy')} {formatTime(appointment.startTime)}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Controller
              name="admissionId"
              control={control}
              render={({ field }) => (
                <TextField select label="Related admission" value={field.value ?? ''} onChange={field.onChange} helperText="Optional · assigned to you" error={Boolean(errors.admissionId)}>
                  <MenuItem value="">Not linked</MenuItem>
                  {ownAdmissions.map((admission) => (
                    <MenuItem key={admission.id} value={String(admission.id)}>
                      {admission.admissionCode} · {formatDate(admission.admittedAt, 'd MMM yyyy')}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField label="Chief complaint / reason" required placeholder="Document the reason for this consultation" error={Boolean(errors.chiefComplaint)} helperText={errors.chiefComplaint?.message} {...register('chiefComplaint')} />
            </Box>
          </Box>
        </Box>

        <Box sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.1 }}>
            Clinical documentation
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <TextField label="Clinical observations" multiline minRows={3} placeholder="Findings, examination notes and observations" error={Boolean(errors.clinicalObservations)} helperText={errors.clinicalObservations?.message} {...register('clinicalObservations')} />
            <TextField label="Diagnosis / assessment" multiline minRows={2} placeholder="Assessment entered by the treating doctor" error={Boolean(errors.diagnosis)} helperText={errors.diagnosis?.message} {...register('diagnosis')} />
            <TextField label="Treatment plan / recommendations" multiline minRows={3} placeholder="Plan, medications, investigations, advice or referral" error={Boolean(errors.treatmentPlan)} helperText={errors.treatmentPlan?.message} {...register('treatmentPlan')} />
            <TextField label="Additional notes" multiline minRows={2} placeholder="Optional clinical notes" error={Boolean(errors.additionalNotes)} helperText={errors.additionalNotes?.message} {...register('additionalNotes')} />
          </Box>
        </Box>

        {isAmend && (
          <Box sx={{ pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
            <TextField
              label="Reason for amendment"
              required
              multiline
              minRows={2}
              placeholder="Explain what changed and why"
              error={Boolean(errors.amendmentReason)}
              helperText={errors.amendmentReason?.message ?? 'Stored with the revision snapshot for auditability.'}
              {...register('amendmentReason')}
            />
          </Box>
        )}
      </Box>
    </SideDrawer>
  );
}
