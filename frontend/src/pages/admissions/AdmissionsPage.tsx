import { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { BedDouble, CalendarDays, ClipboardPlus, Eye, LogOut, ReceiptText, RotateCcw, Search, UserRound, X } from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { SideDrawer } from '../../components/common/SideDrawer';
import { DetailItem } from '../../components/common/DetailItem';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { AdmitPatientDrawer } from '../../features/admissions/AdmitPatientDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { admissionsApi } from '../../services/clinical';
import type { Admission } from '../../types';
import {
  billableStayDays,
  cabinTypeLabel,
  doctorName,
  formatDate,
  formatDateTime,
  initials,
  todayISO,
} from '../../utils/format';
import { centsToMoney, formatMoney, moneyToCents } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

type SortField = 'admittedAt' | 'patientName' | 'cabinNumber' | 'status';

function DischargeDialog({
  admission,
  loading,
  onConfirm,
  onClose,
}: {
  admission: Admission | null;
  loading: boolean;
  onConfirm: (notes: string | null) => void;
  onClose: () => void;
}) {
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (admission) setNotes('');
  }, [admission]);

  if (!admission) return null;
  const days = billableStayDays(admission.admittedAt, null);
  const estimated = centsToMoney(moneyToCents(admission.dailyRate) * BigInt(days));

  return (
    <Dialog open={Boolean(admission)} onClose={loading ? undefined : onClose} maxWidth="sm" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="discharge-dialog-title">
      <DialogTitle id="discharge-dialog-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.15 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F6F4', color: '#0B7C72', flexShrink: 0 }}>
          <LogOut size={17} />
        </Box>
        Discharge {admission.patientName}
      </DialogTitle>
      <DialogContent>
        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: '11px', backgroundColor: '#F8FAFC', p: 2, mb: 2.25, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.75 }}>
          <DetailItem label="Admission">{admission.admissionCode}</DetailItem>
          <DetailItem label="Cabin">{admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)}</DetailItem>
          <DetailItem label="Admitted">{formatDateTime(admission.admittedAt)}</DetailItem>
          <DetailItem label="Attending doctor">Dr. {admission.doctorName}</DetailItem>
          <DetailItem label="Billable stay so far">{days} day{days === 1 ? '' : 's'} (inclusive)</DetailItem>
          <DetailItem label="Est. cabin charges">{formatMoney(estimated)}</DetailItem>
        </Box>
        <Alert severity="info" sx={{ mb: 2.25 }}>
          Confirming discharge records the current time, marks the stay discharged, changes the patient to discharged and releases cabin {admission.cabinNumber} to available. A final invoice can then be created from Billing.
        </Alert>
        <TextField
          label="Discharge summary"
          multiline
          minRows={3}
          placeholder="Optional: outcome, medication changes and follow-up instructions"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          inputProps={{ maxLength: 500 }}
          helperText={`${notes.length}/500 characters · optional`}
        />
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant="contained" onClick={() => onConfirm(notes.trim() || null)} disabled={loading} startIcon={loading ? <CircularProgress size={14} color="inherit" /> : <LogOut size={15} />}>
          {loading ? 'Discharging…' : 'Confirm discharge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function AdmissionDetailDrawer({ admission, onClose, onDischarge }: { admission: Admission | null; onClose: () => void; onDischarge: (admission: Admission) => void }) {
  if (!admission) return null;
  return (
    <SideDrawer
      open={Boolean(admission)}
      onClose={onClose}
      title={admission.admissionCode}
      subtitle={`${admission.patientName} · ${admission.cabinNumber} · ${cabinTypeLabel(admission.cabinType)}`}
      width={530}
      footer={
        <>
          <Button color="inherit" variant="outlined" onClick={onClose}>
            Close
          </Button>
          {admission.status === 'admitted' && (
            <Button variant="contained" startIcon={<LogOut size={15} />} onClick={() => onDischarge(admission)}>
              Discharge patient
            </Button>
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2.5, flexWrap: 'wrap' }}>
        <StatusChip status={admission.status} />
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {admission.status === 'admitted' ? `Admitted ${formatDateTime(admission.admittedAt)}` : `Discharged ${formatDateTime(admission.dischargedAt)}`}
        </Typography>
        {admission.invoiceId && (
          <Button component={RouterLink} to={`/billing?invoice=${admission.invoiceId}`} size="small" variant="outlined" startIcon={<ReceiptText size={13} />} sx={{ ml: 'auto', minHeight: 28, fontSize: '0.74rem' }}>
            {admission.invoiceNumber} · {admission.invoiceStatus}
          </Button>
        )}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2.2 }}>
        <Box sx={{ gridColumn: { sm: 'span 2' }, p: 1.85, border: '1px solid', borderColor: 'divider', borderRadius: '11px', backgroundColor: '#FBFCFE' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, mb: 1.1 }}>
            <Avatar sx={{ width: 34, height: 34, fontSize: 11.5, backgroundColor: '#EEF3F8', color: '#16324F' }}>{initials(admission.patientName)}</Avatar>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{admission.patientName}</Typography>
              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{admission.patientCode} · {admission.patientPhone}</Typography>
            </Box>
            <Button component={RouterLink} to={`/patients/${admission.patientId}`} size="small" endIcon={<UserRound size={13} />} sx={{ ml: 'auto', fontSize: '0.75rem' }}>
              Patient profile
            </Button>
          </Box>
        </Box>
        <DetailItem label="Cabin">{admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · Floor {admission.floor}</DetailItem>
        <DetailItem label="Daily cabin rate">{formatMoney(admission.dailyRate)} / day</DetailItem>
        <DetailItem label="Attending doctor">Dr. {admission.doctorName}</DetailItem>
        <DetailItem label="Specialization">{admission.doctorSpecialization}</DetailItem>
        <DetailItem label="Admitted at">{formatDateTime(admission.admittedAt)}</DetailItem>
        <DetailItem label="Expected discharge">{admission.expectedDischargeDate ? formatDate(admission.expectedDischargeDate) : 'Not set'}</DetailItem>
        <DetailItem label="Discharged at">{admission.dischargedAt ? formatDateTime(admission.dischargedAt) : 'Still admitted'}</DetailItem>
        <DetailItem label="Billable days">{admission.status === 'discharged' ? billableStayDays(admission.admittedAt, admission.dischargedAt) : `${billableStayDays(admission.admittedAt, null)} so far`}</DetailItem>
        <DetailItem label="Reason for admission" span={2}>{admission.admissionReason}</DetailItem>
        <DetailItem label="Admission notes" span={2}>{admission.notes || 'No admission notes recorded.'}</DetailItem>
        {admission.status === 'discharged' && (
          <DetailItem label="Discharge summary" span={2}>{admission.dischargeNotes || 'No discharge summary recorded.'}</DetailItem>
        )}
        <DetailItem label="Recorded by">{admission.createdByName || 'System'}</DetailItem>
        <DetailItem label="Created at">{formatDateTime(admission.createdAt)}</DetailItem>
      </Box>
    </SideDrawer>
  );
}

export default function AdmissionsPage() {
  useDocumentTitle('Admissions');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') ?? '');
  const search = useDebouncedValue(searchInput, 300);
  const [status, setStatus] = useState(() => {
    const initial = searchParams.get('status');
    return initial === 'admitted' || initial === 'discharged' ? initial : '';
  });
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<SortField>('admittedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [admitOpen, setAdmitOpen] = useState(false);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [presetCabinId, setPresetCabinId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Admission | null>(null);
  const [dischargeTarget, setDischargeTarget] = useState<Admission | null>(null);

  const params = { search: search || undefined, status: status || undefined, page: page + 1, limit, sortBy, sortOrder };
  const query = useQuery({
    queryKey: ['admissions', params],
    queryFn: () => admissionsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const summaryQuery = useQuery({
    queryKey: ['admissions', 'summary-counts'],
    queryFn: () => admissionsApi.list({ page: 1, limit: 1 }),
    staleTime: 15_000,
  });
  const summary = summaryQuery.data?.meta.summary ?? query.data?.meta.summary ?? { admitted: 0, discharged: 0 };

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      const cabinParam = Number(searchParams.get('cabinId'));
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setPresetCabinId(Number.isInteger(cabinParam) && cabinParam > 0 ? cabinParam : null);
      setAdmitOpen(true);
    }
  }, [searchParams]);

  const clearEntryParams = () => {
    if (['new', 'patientId', 'cabinId'].some((key) => searchParams.has(key))) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      next.delete('cabinId');
      setSearchParams(next, { replace: true });
    }
  };

  const closeAdmit = () => {
    setAdmitOpen(false);
    setPresetPatientId(null);
    setPresetCabinId(null);
    clearEntryParams();
  };

  const dischargeMutation = useMutation({
    mutationFn: ({ id, notes }: { id: number; notes: string | null }) => admissionsApi.discharge(id, notes),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries();
      toast.success(`${updated.patientName} was discharged. Cabin ${updated.cabinNumber} is now available.`);
      setDischargeTarget(null);
      if (detail?.id === updated.id) setDetail(updated);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDischargeTarget(null);
    },
  });

  const rows = query.data?.data ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(searchInput || status);

  const openAdmit = () => {
    setPresetPatientId(null);
    setPresetCabinId(null);
    setAdmitOpen(true);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'patientName' || field === 'cabinNumber' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const statusTab = status === 'admitted' ? 1 : status === 'discharged' ? 2 : 0;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Inpatient stays"
        title="Admissions"
        subtitle="Admit patients into available cabins and discharge them safely. Each workflow runs in a database transaction with row locks to prevent double allocation."
        actions={
          <Button variant="contained" startIcon={<ClipboardPlus size={16} />} onClick={openAdmit}>
            Admit patient
          </Button>
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 1.75, mb: 2.25 }}>
        <Card sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.25, py: 1.75 }}>
          <Box sx={{ width: 38, height: 38, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: '#EFF6FF', color: '#1D4ED8' }}>
            <BedDouble size={18} />
          </Box>
          <Box>
            <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.4rem', lineHeight: 1.15 }}>
              {summary.admitted}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Patients currently admitted
            </Typography>
          </Box>
        </Card>
        <Card sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.25, py: 1.75 }}>
          <Box sx={{ width: 38, height: 38, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F6F4', color: '#0B7C72' }}>
            <LogOut size={18} />
          </Box>
          <Box>
            <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.4rem', lineHeight: 1.15 }}>
              {summary.discharged}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Completed discharges on record
            </Typography>
          </Box>
        </Card>
      </Box>

      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap', px: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
          <Tabs
            value={statusTab}
            onChange={(_event, next: number) => {
              setStatus(next === 1 ? 'admitted' : next === 2 ? 'discharged' : '');
              setPage(0);
            }}
            aria-label="Filter admissions by status"
            sx={{ minHeight: 50 }}
          >
            <Tab label={`All stays (${summary.admitted + summary.discharged})`} sx={{ minHeight: 50 }} />
            <Tab label={`Currently admitted (${summary.admitted})`} sx={{ minHeight: 50 }} />
            <Tab label={`Discharged (${summary.discharged})`} sx={{ minHeight: 50 }} />
          </Tabs>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1 }}>
            <TextField
              placeholder="Search patient, code, cabin or doctor"
              value={searchInput}
              onChange={(event) => {
                setSearchInput(event.target.value);
                setPage(0);
              }}
              sx={{ width: { xs: 240, sm: 300 } }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={15} style={{ color: '#64748B' }} />
                  </InputAdornment>
                ),
                endAdornment: searchInput ? (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label="Clear search" onClick={() => { setSearchInput(''); setPage(0); }}>
                      <X size={14} />
                    </IconButton>
                  </InputAdornment>
                ) : undefined,
              }}
            />
            {hasFilters && (
              <Tooltip title="Reset filters" arrow>
                <IconButton
                  size="small"
                  aria-label="Reset filters"
                  onClick={() => {
                    setSearchInput('');
                    setStatus('');
                    setPage(0);
                    setSearchParams({}, { replace: true });
                  }}
                >
                  <RotateCcw size={15} />
                </IconButton>
              </Tooltip>
            )}
          </Box>
        </Box>

        {query.isError ? (
          <ErrorState title="Admissions could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 1080 }} aria-label="Admissions records">
                <TableHead>
                  <TableRow>
                    <TableCell>Admission</TableCell>
                    <TableCell sortDirection={sortBy === 'patientName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleSort('patientName')}>
                        Patient
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'cabinNumber' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'cabinNumber'} direction={sortBy === 'cabinNumber' ? sortOrder : 'asc'} onClick={() => handleSort('cabinNumber')}>
                        Cabin
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Attending doctor</TableCell>
                    <TableCell sortDirection={sortBy === 'admittedAt' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'admittedAt'} direction={sortBy === 'admittedAt' ? sortOrder : 'asc'} onClick={() => handleSort('admittedAt')}>
                        Admitted
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Discharge</TableCell>
                    <TableCell>Invoice</TableCell>
                    <TableCell sortDirection={sortBy === 'status' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'status'} direction={sortBy === 'status' ? sortOrder : 'asc'} onClick={() => handleSort('status')}>
                        Status
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.isLoading ? (
                    <TableSkeletonRows rows={7} columns={9} />
                  ) : rows.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={9} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={ClipboardPlus}
                          title={hasFilters ? 'No admissions match these filters' : 'No admissions recorded yet'}
                          description={hasFilters ? 'Try another status or clear the search to see all stays.' : 'Admit a patient into an available cabin to create the first inpatient stay.'}
                          action={
                            hasFilters ? (
                              <Button variant="outlined" onClick={() => { setSearchInput(''); setStatus(''); setPage(0); }}>Clear filters</Button>
                            ) : (
                              <Button variant="contained" startIcon={<ClipboardPlus size={15} />} onClick={openAdmit}>Admit patient</Button>
                            )
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((admission) => (
                      <TableRow key={admission.id} hover>
                        <TableCell>
                          <Typography variant="body2" className="mono" sx={{ fontWeight: 700 }}>{admission.admissionCode}</Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {admission.admissionReason}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1 }}>
                            <Avatar sx={{ width: 32, height: 32, fontSize: 11, backgroundColor: '#EEF3F8', color: '#16324F' }}>{initials(admission.patientName)}</Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography component={RouterLink} to={`/patients/${admission.patientId}`} variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, '&:hover': { color: 'info.main' } }} noWrap>
                                {admission.patientName}
                              </Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{admission.patientCode}</Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" className="mono" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{admission.cabinNumber}</Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>{cabinTypeLabel(admission.cabinType)} · Floor {admission.floor}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" noWrap>{doctorName(admission.doctorName)}</Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>{admission.doctorSpecialization}</Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{formatDate(admission.admittedAt, 'd MMM yyyy')}</Typography>
                          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{formatDateTime(admission.admittedAt, 'HH:mm')}</Typography>
                        </TableCell>
                        <TableCell>
                          {admission.status === 'discharged' ? (
                            <>
                              <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{formatDate(admission.dischargedAt, 'd MMM yyyy')}</Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>
                                {formatDateTime(admission.dischargedAt, 'HH:mm')} · {billableStayDays(admission.admittedAt, admission.dischargedAt)} days
                              </Typography>
                            </>
                          ) : (
                            <>
                              <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                                Expected {admission.expectedDischargeDate ? formatDate(admission.expectedDischargeDate, 'd MMM') : 'not set'}
                              </Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>
                                {billableStayDays(admission.admittedAt, null)} day{billableStayDays(admission.admittedAt, null) === 1 ? '' : 's'} so far
                              </Typography>
                            </>
                          )}
                        </TableCell>
                        <TableCell>
                          {admission.invoiceId ? (
                            <Button component={RouterLink} to={`/billing?invoice=${admission.invoiceId}`} size="small" variant="text" sx={{ minHeight: 26, fontSize: '0.73rem', px: 0.75 }}>
                              {admission.invoiceNumber}
                            </Button>
                          ) : (
                            <Typography variant="caption" sx={{ color: 'text.disabled' }}>Not invoiced</Typography>
                          )}
                        </TableCell>
                        <TableCell><StatusChip status={admission.status} /></TableCell>
                        <TableCell align="right">
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                            <Tooltip title="View admission details" arrow>
                              <IconButton size="small" aria-label={`View ${admission.admissionCode}`} onClick={() => setDetail(admission)}>
                                <Eye size={16} />
                              </IconButton>
                            </Tooltip>
                            {admission.status === 'admitted' && (
                              <Button size="small" variant="outlined" onClick={() => setDischargeTarget(admission)} sx={{ minHeight: 29, fontSize: '0.73rem', ml: 0.5 }}>
                                Discharge
                              </Button>
                            )}
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            {meta && meta.total > 0 && (
              <TablePagination
                component="div"
                count={meta.total}
                page={page}
                rowsPerPage={limit}
                onPageChange={(_event, nextPage) => setPage(nextPage)}
                onRowsPerPageChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(0);
                }}
                rowsPerPageOptions={[10, 20, 50]}
              />
            )}
          </>
        )}
      </Card>

      <AdmitPatientDrawer
        open={admitOpen}
        presetPatientId={presetPatientId}
        presetCabinId={presetCabinId}
        onClose={closeAdmit}
        onSaved={() => {
          clearEntryParams();
          setStatus('admitted');
          setPage(0);
        }}
      />

      <AdmissionDetailDrawer
        admission={detail}
        onClose={() => setDetail(null)}
        onDischarge={(admission) => {
          setDetail(null);
          setDischargeTarget(admission);
        }}
      />

      <DischargeDialog
        admission={dischargeTarget}
        loading={dischargeMutation.isPending}
        onClose={() => setDischargeTarget(null)}
        onConfirm={(notes) => dischargeTarget && dischargeMutation.mutate({ id: dischargeTarget.id, notes })}
      />
    </Box>
  );
}
