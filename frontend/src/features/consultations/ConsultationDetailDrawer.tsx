import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, Skeleton, Typography } from '@mui/material';
import { CheckCircle2, FilePenLine, Pencil } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DetailItem, MetaLabel } from '../../components/common/DetailItem';
import { EmptyState, ErrorState } from '../../components/common/States';
import { SideDrawer } from '../../components/common/SideDrawer';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { consultationsApi } from '../../services/clinical';
import type { Consultation } from '../../types';
import { getErrorMessage } from '../../utils/errors';
import { doctorName, formatDate, formatDateTime } from '../../utils/format';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';

function ConsultationStatusBadge({ status }: { status: Consultation['status'] }) {
  const finalized = status === 'finalized';
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 24,
        px: '10px',
        borderRadius: '6px',
        backgroundColor: finalized ? '#DDF7E5' : '#FCEFD2',
        color: finalized ? '#177A3D' : '#9A5B00',
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: '0.72rem',
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      {finalized ? 'Finalized' : 'Draft'}
    </Box>
  );
}

interface Props {
  open: boolean;
  consultationId: number | null;
  onClose: () => void;
  onEdit: (consultation: Consultation) => void;
  onAmend: (consultation: Consultation) => void;
}

export function ConsultationDetailDrawer({ open, consultationId, onClose, onEdit, onAmend }: Props) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirmFinalize, setConfirmFinalize] = useState(false);

  const query = useQuery({
    queryKey: ['consultation', consultationId],
    queryFn: () => consultationsApi.get(consultationId as number),
    enabled: open && Boolean(consultationId),
  });

  const finalizeMutation = useMutation({
    mutationFn: (id: number) => consultationsApi.finalize(id),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ['consultation', consultationId] });
      await queryClient.invalidateQueries({ queryKey: ['patient', updated.patientId] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard', 'doctor'] });
      await queryClient.invalidateQueries({ queryKey: ['consultations'] });
      toast.success('Consultation note finalized.');
      setConfirmFinalize(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setConfirmFinalize(false);
    },
  });

  const consultation = query.data;
  const isAuthor = Boolean(consultation && user?.role === 'doctor' && user.doctorId === consultation.doctorId);

  const renderSection = (label: string, value: string | null | undefined) => (
    <Box>
      <MetaLabel>{label}</MetaLabel>
      <Typography sx={{ mt: '5px', fontSize: '0.815rem', color: value ? '#334155' : '#8795A8', lineHeight: 1.65, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {value || 'Not recorded.'}
      </Typography>
    </Box>
  );

  return (
    <>
      <SideDrawer
        open={open}
        title="Consultation note"
        subtitle={consultation ? `${doctorName(consultation.doctorName)} · ${formatDateTime(consultation.consultationAt)}` : undefined}
        onClose={onClose}
        width={560}
        footer={
          consultation ? (
            <>
              <Button color="inherit" variant="outlined" onClick={onClose} sx={{ mr: 'auto', fontWeight: 600 }}>
                Close
              </Button>
              {isAuthor && consultation.status === 'draft' && (
                <>
                  <Button variant="outlined" startIcon={<Pencil size={15} />} onClick={() => onEdit(consultation)}>
                    Edit draft
                  </Button>
                  <Button variant="contained" disableElevation startIcon={<CheckCircle2 size={15} />} onClick={() => setConfirmFinalize(true)}>
                    Finalize note
                  </Button>
                </>
              )}
              {isAuthor && consultation.status === 'finalized' && (
                <Button variant="contained" disableElevation startIcon={<FilePenLine size={15} />} onClick={() => onAmend(consultation)}>
                  Amend note
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {query.isLoading && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Skeleton variant="rounded" height={76} sx={{ borderRadius: '12px' }} />
            <Skeleton variant="rounded" height={24} width="40%" />
            <Skeleton variant="rounded" height={96} sx={{ borderRadius: '10px' }} />
            <Skeleton variant="rounded" height={96} sx={{ borderRadius: '10px' }} />
          </Box>
        )}
        {query.isError && !query.isLoading && (
          <ErrorState title="Consultation note could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        )}
        {consultation && (
          <>
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                p: '12px 14px',
                border: `1px solid ${BORDER}`,
                borderRadius: '12px',
                backgroundColor: '#F8FAFC',
                mb: '16px',
              }}
            >
              <DoctorAvatar fullName={consultation.doctorName} photoPath={consultation.doctorPhotoPath} size={44} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.87rem', color: NAVY, lineHeight: 1.3 }}>
                  {doctorName(consultation.doctorName)}
                </Typography>
                <Typography sx={{ fontSize: '0.735rem', color: MUTED, mt: '2px' }}>
                  {consultation.doctorSpecialization} · {consultation.patientName} ({consultation.patientCode})
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                <ConsultationStatusBadge status={consultation.status} />
                {isAuthor && (
                  <Box component="span" sx={{ px: '6px', py: '2px', borderRadius: '5px', backgroundColor: '#E6F6F4', color: '#0B7A70', fontFamily: FONT, fontSize: '0.625rem', fontWeight: 700 }}>
                    By you
                  </Box>
                )}
              </Box>
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: '15px 18px' }}>
              <DetailItem label="Consultation date">{formatDateTime(consultation.consultationAt)}</DetailItem>
              <DetailItem label="Follow-up date">{consultation.followUpDate ? formatDate(consultation.followUpDate, 'd MMM yyyy') : 'Not required'}</DetailItem>
              <DetailItem label="Related appointment">{consultation.appointmentCode ?? 'Not linked'}</DetailItem>
              <DetailItem label="Related admission">{consultation.admissionCode ?? 'Not linked'}</DetailItem>
              <DetailItem label="Created">{formatDateTime(consultation.createdAt)}</DetailItem>
              <DetailItem label="Last updated">{formatDateTime(consultation.updatedAt)}</DetailItem>
            </Box>

            <Box sx={{ height: '1px', backgroundColor: '#EDF2F7', my: '16px' }} />

            <Box sx={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              {renderSection('Chief complaint / reason', consultation.chiefComplaint)}
              {renderSection('Clinical observations', consultation.clinicalObservations)}
              {renderSection('Diagnosis / assessment', consultation.diagnosis)}
              {renderSection('Treatment plan / recommendations', consultation.treatmentPlan)}
              {renderSection('Additional notes', consultation.additionalNotes)}
            </Box>

            {consultation.revisions && consultation.revisions.length > 0 && (
              <Box sx={{ mt: '18px' }}>
                <MetaLabel>Amendment history</MetaLabel>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: '8px', mt: '8px' }}>
                  {consultation.revisions.map((revision) => (
                    <Box key={revision.id} sx={{ p: '10px 12px', borderRadius: '10px', border: `1px solid ${BORDER}`, backgroundColor: '#F8FAFC' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.77rem', color: NAVY }}>
                          Revision v{revision.version}
                        </Typography>
                        <Typography sx={{ fontSize: '0.69rem', color: MUTED }}>
                          {formatDateTime(revision.changedAt)}{revision.changedByName ? ` · ${revision.changedByName}` : ''}
                        </Typography>
                      </Box>
                      <Typography sx={{ fontSize: '0.765rem', color: '#334155', mt: '4px', lineHeight: 1.55 }}>
                        {revision.reason}
                      </Typography>
                      <Box component="details" sx={{ mt: '5px' }}>
                        <Box component="summary" sx={{ cursor: 'pointer', fontSize: '0.71rem', fontWeight: 600, color: '#0B7A70' }}>
                          View superseded content
                        </Box>
                        <Box sx={{ mt: '7px', pl: '10px', borderLeft: '2px solid #DCE7F0', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <Typography sx={{ fontSize: '0.735rem', color: '#475569' }}>
                            <strong>Chief complaint:</strong> {revision.snapshot.chiefComplaint || 'Not recorded.'}
                          </Typography>
                          <Typography sx={{ fontSize: '0.735rem', color: '#475569' }}>
                            <strong>Diagnosis:</strong> {revision.snapshot.diagnosis || 'Not recorded.'}
                          </Typography>
                          <Typography sx={{ fontSize: '0.735rem', color: '#475569' }}>
                            <strong>Treatment plan:</strong> {revision.snapshot.treatmentPlan || 'Not recorded.'}
                          </Typography>
                        </Box>
                      </Box>
                    </Box>
                  ))}
                </Box>
              </Box>
            )}

            {consultation.status === 'finalized' && (
              <Alert severity="info" sx={{ mt: '16px', fontSize: '0.77rem' }}>
                This note is finalized and locked. Corrections are made through amendments that keep the previous version in the amendment history.
              </Alert>
            )}
          </>
        )}
      </SideDrawer>

      <ConfirmDialog
        open={confirmFinalize}
        title="Finalize this consultation note?"
        description="Once finalized, the note cannot be edited directly or deleted. Any later correction must be submitted as an amendment with a reason and preserves the previous version."
        confirmLabel="Finalize note"
        loading={finalizeMutation.isPending}
        onConfirm={() => consultation && finalizeMutation.mutate(consultation.id)}
        onClose={() => setConfirmFinalize(false)}
      />
    </>
  );
}
