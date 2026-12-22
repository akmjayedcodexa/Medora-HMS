import { useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  IconButton,
  Skeleton,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Activity,
  Archive,
  ArchiveRestore,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  ClipboardPlus,
  FileText,
  Mail,
  MapPin,
  Pencil,
  Phone,
  ReceiptText,
  UserRound,
} from 'lucide-react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState } from '../../components/common/States';
import { PatientFormDrawer } from '../../features/patients/PatientFormDrawer';
import { useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { patientsApi } from '../../services/clinical';
import { billableStayDays, cabinTypeLabel, calculateAge, doctorName, formatDate, formatDateTime, formatTime, genderLabel, initials, isOverdue } from '../../utils/format';
import { centsToMoney, formatMoney, moneyToCents } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

export default function PatientProfilePage() {
  const { id } = useParams();
  const patientId = Number(id);
  const validId = Number.isInteger(patientId) && patientId > 0;
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const query = useQuery({ queryKey: ['patient', patientId], queryFn: () => patientsApi.get(patientId), enabled: validId });
  useDocumentTitle(query.data ? query.data.fullName : 'Patient profile');

  const archiveMutation = useMutation({
    mutationFn: () => patientsApi.archive(patientId),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success('Patient archived. Clinical and billing history is preserved.');
      setArchiveOpen(false);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setArchiveOpen(false);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () => patientsApi.restore(patientId),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success('Patient record restored as active.');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  if (!validId || (query.isError && !query.isLoading)) {
    return (
      <Box className="page-enter">
        <PageHeader backTo={{ label: 'Back to patients', to: '/patients' }} eyebrow="Patient records" title="Patient profile" />
        <Card>
          <ErrorState
            title={validId ? 'Patient record could not be loaded' : 'Invalid patient reference'}
            message={validId ? getErrorMessage(query.error) : 'The patient identifier in the address is not valid.'}
            onRetry={validId ? () => query.refetch() : undefined}
          />
          <Box sx={{ display: 'flex', justifyContent: 'center', pb: 3 }}>
            <Button component={RouterLink} to="/patients" variant="outlined">
              Return to patients
            </Button>
          </Box>
        </Card>
      </Box>
    );
  }

  if (query.isLoading || !query.data) {
    return (
      <Box className="page-enter">
        <PageHeader backTo={{ label: 'Back to patients', to: '/patients' }} eyebrow="Patient records" title="Patient profile" />
        <Skeleton variant="rounded" height={148} />
        <Skeleton variant="rounded" height={56} sx={{ mt: 2.25 }} />
        <Skeleton variant="rounded" height={320} sx={{ mt: 0 }} />
      </Box>
    );
  }

  const patient = query.data;
  const archived = patient.status === 'archived';
  const tabs = [
    { label: 'Overview', icon: UserRound, count: null as number | null },
    { label: 'Appointments', icon: CalendarDays, count: patient.appointments.length },
    { label: 'Admissions', icon: ClipboardPlus, count: patient.admissions.length },
    { label: 'Operations', icon: Activity, count: patient.operations.length },
    { label: 'Billing history', icon: ReceiptText, count: patient.invoices.length },
  ];

  const totalBilledCents = patient.invoices.reduce((sum, invoice) => sum + moneyToCents(invoice.totalAmount), 0n);
  const totalPaidCents = patient.invoices.reduce((sum, invoice) => sum + moneyToCents(invoice.amountPaid), 0n);
  const totalOutstandingCents = patient.invoices.reduce((sum, invoice) => sum + moneyToCents(invoice.balanceDue), 0n);

  const headerActions = archived ? (
    <Button variant="contained" startIcon={restoreMutation.isPending ? undefined : <ArchiveRestore size={15} />} disabled={restoreMutation.isPending} onClick={() => restoreMutation.mutate()}>
      Restore patient
    </Button>
  ) : (
    <>
      <Button component={RouterLink} to={`/appointments?new=1&patientId=${patient.id}`} variant="contained" size="small" startIcon={<CalendarPlus size={15} />}>
        Book appointment
      </Button>
      <Tooltip title={patient.status === 'admitted' ? 'Already admitted — discharge the current stay first' : 'Start an inpatient admission'} arrow>
        <span>
          <Button component={RouterLink} to={`/admissions?new=1&patientId=${patient.id}`} variant="outlined" size="small" startIcon={<ClipboardPlus size={15} />} disabled={patient.status === 'admitted'}>
            Admit patient
          </Button>
        </span>
      </Tooltip>
      <Button component={RouterLink} to={`/billing?new=1&patientId=${patient.id}`} variant="outlined" size="small" startIcon={<ReceiptText size={15} />}>
        Create invoice
      </Button>
      <Button variant="outlined" size="small" startIcon={<Pencil size={14} />} onClick={() => setEditOpen(true)}>
        Edit
      </Button>
      <Tooltip title="Archive patient" arrow>
        <IconButton size="small" onClick={() => setArchiveOpen(true)} aria-label="Archive patient" sx={{ border: '1px solid', borderColor: 'divider', width: 34, height: 34 }}>
          <Archive size={15.5} />
        </IconButton>
      </Tooltip>
    </>
  );

  return (
    <Box className="page-enter">
      <PageHeader backTo={{ label: 'Back to patients', to: '/patients' }} eyebrow="Patient records" title={patient.fullName} subtitle={`Patient ID ${patient.patientCode}`} actions={headerActions} />

      {archived && (
        <Alert severity="info" sx={{ mb: 2.25 }}>
          This patient record is archived. It is hidden from active lists and cannot be edited or used for new clinical activity until restored. All historical records remain available below.
        </Alert>
      )}

      {/* Identity band */}
      <Card sx={{ p: { xs: 2, md: 2.2 }, mb: 1.75 }}>
        <Box sx={{ display: 'flex', alignItems: { xs: 'flex-start', md: 'center' }, gap: 2.1, flexWrap: 'wrap' }}>
          <Avatar sx={{ width: 54, height: 54, fontSize: 17, borderRadius: '8px', backgroundColor: archived ? '#64748B' : '#16324F', color: '#FFFFFF', border: '2px solid #DEE6EF' }}>
            {initials(patient.fullName)}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 220 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography variant="h5" component="h2" sx={{ fontSize: '1.15rem' }}>
                {patient.fullName}
              </Typography>
              <StatusChip status={patient.status} />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.2, sm: 2.2 }, flexWrap: 'wrap', mt: 0.9, color: 'text.secondary', fontSize: '0.8rem' }}>
              <span>{calculateAge(patient.dateOfBirth)} years · {genderLabel(patient.gender)}</span>
              <span>Blood group {patient.bloodGroup === 'unknown' ? 'not recorded' : patient.bloodGroup}</span>
              <span>Registered {formatDate(patient.createdAt, 'd MMM yyyy')}</span>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.6, minWidth: { xs: '100%', md: 230 }, color: 'text.secondary', fontSize: '0.8rem' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
              <Phone size={14} />
              {patient.phone}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, minWidth: 0 }}>
              <MapPin size={14} style={{ flexShrink: 0 }} />
              <span className="truncate">{patient.address}</span>
            </Box>
          </Box>
        </Box>
      </Card>

      <Card sx={{ overflow: 'hidden' }}>
        <Tabs
          value={tab}
          onChange={(_event, value: number) => setTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Patient record sections"
          sx={{ px: 1.5, borderBottom: '1px solid', borderColor: 'divider', minHeight: 44 }}
        >
          {tabs.map(({ label, icon: Icon, count }) => (
            <Tab
              key={label}
              icon={<Icon size={15} />}
              iconPosition="start"
              label={
                <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7 }}>
                  {label}
                  {count !== null && (
                    <Box component="span" sx={{ px: 0.65, minWidth: 20, height: 19, display: 'inline-grid', placeItems: 'center', borderRadius: '4px', backgroundColor: tab === tabs.findIndex((item) => item.label === label) ? '#E6F6F4' : '#F1F5F9', color: tab === tabs.findIndex((item) => item.label === label) ? '#0B7C72' : '#64748B', fontSize: 11, fontWeight: 700 }}>
                      {count}
                    </Box>
                  )}
                </Box>
              }
              sx={{ minHeight: 44, gap: 0.7, minWidth: 0, px: 1.35 }}
            />
          ))}
        </Tabs>

        <Box sx={{ p: { xs: 1.85, md: 2.4 } }}>
          {tab === 0 && (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.35fr 1fr' }, gap: 3 }}>
              <Box>
                <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.65rem', display: 'block', mb: 1.75 }}>
                  Contact & demographic details
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.25 }}>
                  <DetailItem label="Full name">{patient.fullName}</DetailItem>
                  <DetailItem label="Patient ID"><span className="mono">{patient.patientCode}</span></DetailItem>
                  <DetailItem label="Date of birth">{formatDate(patient.dateOfBirth, 'd MMMM yyyy')} ({calculateAge(patient.dateOfBirth)} yrs)</DetailItem>
                  <DetailItem label="Gender">{genderLabel(patient.gender)}</DetailItem>
                  <DetailItem label="Phone">
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                      <Phone size={13} style={{ color: '#64748B' }} /> {patient.phone}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Email">
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                      <Mail size={13} style={{ color: '#64748B' }} /> {patient.email || 'Not recorded'}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Home address" span={2}>{patient.address}</DetailItem>
                  <DetailItem label="Blood group">{patient.bloodGroup === 'unknown' ? 'Unknown / not tested' : patient.bloodGroup}</DetailItem>
                  <DetailItem label="Current status"><StatusChip status={patient.status} size="small" /></DetailItem>
                  <DetailItem label="Emergency contact">
                    {patient.emergencyContactName ? (
                      <>
                        {patient.emergencyContactName}
                        <Box component="span" sx={{ color: 'text.secondary', ml: 0.75 }}>· {patient.emergencyContactPhone}</Box>
                      </>
                    ) : (
                      'Not recorded'
                    )}
                  </DetailItem>
                  <DetailItem label="Last updated">{formatDateTime(patient.updatedAt)}</DetailItem>
                </Box>
              </Box>
              <Box>
                <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.65rem', display: 'block', mb: 1.75 }}>
                  Care summary
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', border: '1px solid #DEE6EF', borderRadius: '6px', overflow: 'hidden' }}>
                  {[
                    { label: 'Appointments', value: patient.appointments.length, icon: CalendarDays, tab: 1 },
                    { label: 'Admissions', value: patient.admissions.length, icon: ClipboardPlus, tab: 2 },
                    { label: 'Operations', value: patient.operations.length, icon: Activity, tab: 3 },
                    { label: 'Invoices', value: patient.invoices.length, icon: ReceiptText, tab: 4 },
                  ].map((item) => (
                    <Box
                      key={item.label}
                      component="button"
                      type="button"
                      onClick={() => setTab(item.tab)}
                      sx={{
                        textAlign: 'left',
                        border: 0,
                        boxShadow: '1px 0 0 0 #DEE6EF, 0 1px 0 0 #DEE6EF',
                        backgroundColor: '#FFFFFF',
                        p: 1.4,
                        cursor: 'pointer',
                        color: 'text.primary',
                        transition: 'background-color 140ms ease',
                        '&:hover': { backgroundColor: '#F7F9FC' },
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, color: '#64748B', mb: 0.55 }}>
                        <item.icon size={13} />
                        <Typography variant="caption" sx={{ fontWeight: 600, fontSize: '0.69rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{item.label}</Typography>
                      </Box>
                      <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.25rem', lineHeight: 1 }}>
                        {item.value}
                      </Typography>
                    </Box>
                  ))}
                </Box>
                <Box sx={{ mt: 1.5, p: 1.55, borderRadius: '6px', border: '1px solid', borderColor: 'divider', backgroundColor: '#F7F9FC' }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', fontSize: '0.63rem' }}>
                    Billing position
                  </Typography>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mt: 0.75 }}>
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      Outstanding balance
                    </Typography>
                    <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.05rem', color: totalOutstandingCents > 0n ? 'warning.dark' : 'success.dark' }}>
                      {formatMoney(centsToMoney(totalOutstandingCents))}
                    </Typography>
                  </Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.4 }}>
                    {formatMoney(centsToMoney(totalPaidCents))} paid of {formatMoney(centsToMoney(totalBilledCents))} billed
                  </Typography>
                </Box>
              </Box>
            </Box>
          )}

          {tab === 1 &&
            (patient.appointments.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No appointments recorded"
                description="Outpatient consultations for this patient will be listed here."
                action={!archived ? <Button component={RouterLink} to={`/appointments?new=1&patientId=${patient.id}`} variant="contained" size="small" startIcon={<CalendarPlus size={14} />}>Book appointment</Button> : undefined}
              />
            ) : (
              <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}>
                <Table sx={{ minWidth: 760 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Date & time</TableCell>
                      <TableCell>Doctor</TableCell>
                      <TableCell>Department</TableCell>
                      <TableCell>Reason</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {patient.appointments.map((appointment) => (
                      <TableRow key={appointment.id}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{formatDate(appointment.appointmentDate, 'd MMM yyyy')}</Typography>
                          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{formatTime(appointment.startTime)} – {formatTime(appointment.endTime)}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 500 }}>{doctorName(appointment.doctorName)}</Typography>
                          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{appointment.appointmentCode}</Typography>
                        </TableCell>
                        <TableCell>{appointment.departmentName}</TableCell>
                        <TableCell><Typography variant="body2" sx={{ maxWidth: 240 }}>{appointment.reason}</Typography></TableCell>
                        <TableCell><StatusChip status={appointment.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            ))}

          {tab === 2 &&
            (patient.admissions.length === 0 ? (
              <EmptyState
                icon={ClipboardPlus}
                title="No admissions recorded"
                description="Inpatient stays, cabin allocations and discharge notes will be listed here."
                action={!archived && patient.status !== 'admitted' ? <Button component={RouterLink} to={`/admissions?new=1&patientId=${patient.id}`} variant="contained" size="small" startIcon={<ClipboardPlus size={14} />}>Admit patient</Button> : undefined}
              />
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
                {patient.admissions.map((admission) => (
                  <Box key={admission.id} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '8px', p: 1.9, backgroundColor: '#FFFFFF' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap', mb: 1.6 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="body2" className="mono" sx={{ fontWeight: 700 }}>{admission.admissionCode}</Typography>
                        <StatusChip status={admission.status} size="small" />
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: '0.78rem', color: 'text.secondary' }}>
                          <BedDouble size={14} /> {admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · Floor {admission.floor}
                        </Box>
                      </Box>
                      {admission.invoiceId ? (
                        <Button component={RouterLink} to={`/billing?invoice=${admission.invoiceId}`} size="small" variant="outlined" startIcon={<ReceiptText size={13} />} sx={{ minHeight: 29, fontSize: '0.74rem' }}>
                          {admission.invoiceNumber} · {admission.invoiceStatus}
                        </Button>
                      ) : admission.status === 'discharged' ? (
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>Not yet invoiced</Typography>
                      ) : null}
                    </Box>
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.75 }}>
                      <DetailItem label="Attending doctor">{doctorName(admission.doctorName)}</DetailItem>
                      <DetailItem label="Admitted">{formatDateTime(admission.admittedAt)}</DetailItem>
                      <DetailItem label={admission.dischargedAt ? 'Discharged' : 'Expected discharge'}>
                        {admission.dischargedAt ? formatDateTime(admission.dischargedAt) : admission.expectedDischargeDate ? formatDate(admission.expectedDischargeDate) : 'Not set'}
                        {admission.dischargedAt && (
                          <Box component="span" sx={{ color: 'text.secondary', ml: 0.6 }}>· {billableStayDays(admission.admittedAt, admission.dischargedAt)} billable days</Box>
                        )}
                      </DetailItem>
                      <DetailItem label="Reason for admission" span={3}>{admission.admissionReason}</DetailItem>
                      {admission.notes && <DetailItem label="Admission notes" span={3}>{admission.notes}</DetailItem>}
                      {admission.dischargeNotes && <DetailItem label="Discharge summary" span={3}>{admission.dischargeNotes}</DetailItem>}
                    </Box>
                  </Box>
                ))}
              </Box>
            ))}

          {tab === 3 &&
            (patient.operations.length === 0 ? (
              <EmptyState icon={Activity} title="No operations recorded" description="Surgical procedures scheduled or completed for this patient will be listed here." />
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {patient.operations.map((operation) => (
                  <Box key={operation.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.85, border: '1px solid', borderColor: 'divider', borderRadius: '8px', p: 1.8 }}>
                    <Box sx={{ width: 46, py: 0.8, borderRadius: '6px', backgroundColor: '#EEF3F8', textAlign: 'center', flexShrink: 0 }}>
                      <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'secondary.dark', textTransform: 'uppercase', fontSize: 10 }}>{formatDate(operation.operationDate, 'MMM')}</Typography>
                      <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 17, lineHeight: 1.15 }}>{formatDate(operation.operationDate, 'd')}</Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{operation.operationName}</Typography>
                        <StatusChip status={operation.status} size="small" />
                      </Box>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.35 }}>
                        <span className="mono">{operation.operationCode}</span> · {doctorName(operation.doctorName)} ({operation.doctorSpecialization}) · {formatTime(operation.startTime)} – {formatTime(operation.endTime)}
                      </Typography>
                      {operation.notes && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.75 }}>{operation.notes}</Typography>}
                    </Box>
                    <Typography className="mono" sx={{ fontWeight: 700, fontSize: '0.875rem', whiteSpace: 'nowrap' }}>{formatMoney(operation.cost)}</Typography>
                  </Box>
                ))}
              </Box>
            ))}

          {tab === 4 && (
            <Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 1.75, mb: 2.25 }}>
                {[
                  { label: 'Total billed', value: centsToMoney(totalBilledCents), color: 'text.primary' },
                  { label: 'Total paid', value: centsToMoney(totalPaidCents), color: 'success.dark' },
                  { label: 'Outstanding balance', value: centsToMoney(totalOutstandingCents), color: totalOutstandingCents > 0n ? 'warning.dark' : 'text.primary' },
                ].map((item) => (
                  <Box key={item.label} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px', p: 1.5, backgroundColor: '#F7F9FC' }}>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>{item.label}</Typography>
                    <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.3rem', mt: 0.5, color: item.color }}>{formatMoney(item.value)}</Typography>
                  </Box>
                ))}
              </Box>
              {patient.invoices.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No invoices for this patient"
                  description="Issued invoices, balances and payment status will be listed here."
                  action={!archived ? <Button component={RouterLink} to={`/billing?new=1&patientId=${patient.id}`} variant="contained" size="small" startIcon={<ReceiptText size={14} />}>Create invoice</Button> : undefined}
                />
              ) : (
                <TableContainer sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '6px' }}>
                  <Table sx={{ minWidth: 760 }}>
                    <TableHead>
                      <TableRow>
                        <TableCell>Invoice</TableCell>
                        <TableCell>Issued</TableCell>
                        <TableCell>Due</TableCell>
                        <TableCell align="right">Total</TableCell>
                        <TableCell align="right">Balance</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell align="right">Action</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {patient.invoices.map((invoice) => {
                        const overdue = isOverdue(invoice.dueDate, invoice.status);
                        return (
                          <TableRow key={invoice.id}>
                            <TableCell><Typography variant="body2" className="mono" sx={{ fontWeight: 700 }}>{invoice.invoiceNumber}</Typography></TableCell>
                            <TableCell>{formatDate(invoice.issuedDate)}</TableCell>
                            <TableCell sx={{ color: overdue ? 'error.main' : 'inherit', fontWeight: overdue ? 600 : 400 }}>{formatDate(invoice.dueDate)}</TableCell>
                            <TableCell align="right" className="mono">{formatMoney(invoice.totalAmount)}</TableCell>
                            <TableCell align="right" className="mono" sx={{ fontWeight: 600 }}>{formatMoney(invoice.balanceDue)}</TableCell>
                            <TableCell>{overdue ? <StatusChip status="overdue" /> : <StatusChip status={invoice.status} />}</TableCell>
                            <TableCell align="right">
                              <Button component={RouterLink} to={`/billing?invoice=${invoice.id}`} size="small" variant="outlined" sx={{ minHeight: 28, fontSize: '0.74rem' }}>
                                Open invoice
                              </Button>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Box>
          )}
        </Box>
      </Card>

      <PatientFormDrawer open={editOpen} patient={patient} onClose={() => setEditOpen(false)} />
      <ConfirmDialog
        open={archiveOpen}
        title={`Archive ${patient.fullName}?`}
        description="The record will be hidden from active lists but all appointments, admissions, operations and invoices are preserved. Patients with an active admission, upcoming appointments, scheduled operations or unpaid invoices cannot be archived."
        confirmLabel="Archive patient"
        destructive
        loading={archiveMutation.isPending}
        onConfirm={() => archiveMutation.mutate()}
        onClose={() => setArchiveOpen(false)}
      />
    </Box>
  );
}
