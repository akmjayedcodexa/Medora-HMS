import { useEffect, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
  MenuItem,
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
import { Activity, CalendarClock, CheckCircle2, Clock3, Pencil, Plus, RotateCcw, Search, Stethoscope, Wallet, X, XCircle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { OperationFormDrawer } from '../../features/operations/OperationFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { doctorsApi, operationsApi } from '../../services/clinical';
import type { Operation } from '../../types';
import { doctorName, formatDate, formatDateTime, formatDuration, formatTime, initials, todayISO } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';

type OperationTab = 'upcoming' | 'completed' | 'cancelled' | 'all';
type SortField = 'operationDate' | 'operationName' | 'patientName' | 'doctorName' | 'cost' | 'status';
type StatusAction = 'completed' | 'cancelled';

const ACTION_COPY: Record<StatusAction, { title: string; description: string; confirmLabel: string }> = {
  completed: {
    title: 'Mark operation completed?',
    description: 'The procedure is recorded as completed. Completed operations are final and can be added to inpatient invoices as operation charges when they fall within the stay dates.',
    confirmLabel: 'Mark completed',
  },
  cancelled: {
    title: 'Cancel this operation?',
    description: 'The theatre slot is released from active scheduling and the operation becomes read-only. The hospital team will be notified. The record is preserved in the cancelled list.',
    confirmLabel: 'Cancel operation',
  },
};

export default function OperationsPage() {
  useDocumentTitle('Surgical operations');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<OperationTab>('upcoming');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [doctorId, setDoctorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<SortField>('operationDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Operation | null>(null);
  const [presetPatientId, setPresetPatientId] = useState<number | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ operation: Operation; nextStatus: StatusAction } | null>(null);

  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'filter-list'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'fullName', sortOrder: 'asc', includeArchived: true }),
    staleTime: 60_000,
  });

  // Deep link support: /operations?new=1&patientId=…
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      const patientParam = Number(searchParams.get('patientId'));
      setEditing(null);
      setPresetPatientId(Number.isInteger(patientParam) && patientParam > 0 ? patientParam : null);
      setFormOpen(true);
    }
  }, [searchParams]);

  const effectiveFrom = from || (tab === 'upcoming' ? todayISO() : '');
  const statusParam = tab === 'upcoming' ? 'scheduled' : tab === 'all' ? '' : tab;

  const params = {
    search: search || undefined,
    status: statusParam || undefined,
    doctorId: doctorId || undefined,
    from: effectiveFrom || undefined,
    to: to || undefined,
    page: page + 1,
    limit,
    sortBy,
    sortOrder,
  };

  const query = useQuery({
    queryKey: ['operations', params],
    queryFn: () => operationsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const summaryQuery = useQuery({
    queryKey: ['operations', 'summary-counts'],
    queryFn: () => operationsApi.list({ page: 1, limit: 1 }),
    staleTime: 15_000,
  });
  const summary = summaryQuery.data?.meta.summary ?? query.data?.meta.summary;

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: StatusAction }) => operationsApi.changeStatus(id, nextStatus),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries();
      toast.success(`Operation ${updated.operationCode} marked ${updated.status}.`);
      setStatusTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setStatusTarget(null);
    },
  });

  const rows = query.data?.data ?? [];
  const meta = query.data?.meta;
  const hasFilters = Boolean(searchInput || doctorId || from || to);

  const resetFilters = () => {
    setSearchInput('');
    setDoctorId('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const switchTab = (next: OperationTab) => {
    setTab(next);
    setPage(0);
    if (next === 'upcoming') {
      setSortBy('operationDate');
      setSortOrder('asc');
    } else {
      setSortBy('operationDate');
      setSortOrder('desc');
    }
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'cost' || field === 'operationDate' ? 'desc' : 'asc');
    }
    setPage(0);
  };

  const openCreate = () => {
    setEditing(null);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const openEdit = (operation: Operation) => {
    setEditing(operation);
    setPresetPatientId(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
    setPresetPatientId(null);
    if (searchParams.has('new') || searchParams.has('patientId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('patientId');
      setSearchParams(next, { replace: true });
    }
  };

  const nextOperation = tab === 'upcoming' && rows.length > 0 ? rows[0] : null;
  const copy = statusTarget ? ACTION_COPY[statusTarget.nextStatus] : null;

  const summaryCards = [
    { label: 'Scheduled ahead', value: summary?.scheduled ?? 0, icon: CalendarClock, bg: '#EFF6FF', color: '#1D4ED8' },
    { label: 'Completed operations', value: summary?.completed ?? 0, icon: CheckCircle2, bg: '#E6F6F4', color: '#0B7C72' },
    { label: 'Completed procedure value', value: formatMoney(summary?.completedValue ?? '0.00'), icon: Wallet, bg: '#EEF3F8', color: '#16324F', isMoney: true },
    { label: 'Cancelled operations', value: summary?.cancelled ?? 0, icon: XCircle, bg: '#F1F5F9', color: '#475569' },
  ];

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Theatre scheduling"
        title="Surgical operations"
        subtitle="Schedule procedures, assign surgeons and keep theatre slots free of conflicts with clinic appointments and other operations."
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Schedule operation
          </Button>
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1.75, mb: 2.25 }}>
        {summaryCards.map(({ label, value, icon: Icon, bg, color, isMoney }) => (
          <Card key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.65, minWidth: 0 }}>
            <Box sx={{ width: 36, height: 36, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: bg, color, flexShrink: 0 }}>
              <Icon size={17} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: isMoney ? '1.15rem' : '1.3rem', lineHeight: 1.2, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>
                {value}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.73rem' }}>
                {label}
              </Typography>
            </Box>
          </Card>
        ))}
      </Box>

      <Card sx={{ p: 1.75, mb: 2.25, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search operation, patient, surgeon or code"
          value={searchInput}
          onChange={(event) => {
            setSearchInput(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: '100%', sm: 290 } }}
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
        <TextField
          select
          value={doctorId}
          onChange={(event) => {
            setDoctorId(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 190 } }}
          SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
          inputProps={{ 'aria-label': 'Filter by surgeon' }}
        >
          <MenuItem value="">All surgeons</MenuItem>
          {(doctorsQuery.data?.data ?? []).map((doctor) => (
            <MenuItem key={doctor.id} value={String(doctor.id)}>
              {doctorName(doctor.fullName)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="From date"
          type="date"
          value={from}
          onChange={(event) => {
            setFrom(event.target.value);
            setPage(0);
          }}
          InputLabelProps={{ shrink: true }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 150 } }}
        />
        <TextField
          label="To date"
          type="date"
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            setPage(0);
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: from || undefined }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 150 } }}
        />
        {hasFilters && (
          <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
            Reset filters
          </Button>
        )}
      </Card>

      {nextOperation && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: { xs: 1.75, md: 2.5 },
            flexWrap: 'wrap',
            mb: 2.25,
            px: 2.5,
            py: 1.85,
            borderRadius: '14px',
            border: '1px solid #CDEAE6',
            backgroundColor: '#F1FAF9',
          }}
        >
          <Box sx={{ width: 46, py: 0.9, borderRadius: '11px', backgroundColor: '#0D9488', color: '#FFFFFF', textAlign: 'center', flexShrink: 0 }}>
            <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', lineHeight: 1.15 }}>
              {formatDate(nextOperation.operationDate, 'MMM')}
            </Typography>
            <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 18, lineHeight: 1.2 }}>
              {formatDate(nextOperation.operationDate, 'd')}
            </Typography>
          </Box>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="overline" sx={{ color: '#0B7C72', fontSize: '0.62rem', display: 'block', mb: 0.25 }}>
              Next scheduled procedure
            </Typography>
            <Typography variant="body1" sx={{ fontWeight: 700, lineHeight: 1.35 }}>
              {nextOperation.operationName}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
              {nextOperation.patientName} · {doctorName(nextOperation.doctorName)} · {formatDate(nextOperation.operationDate, 'EEE, d MMM')} at {formatTime(nextOperation.startTime)} – {formatTime(nextOperation.endTime)}
            </Typography>
          </Box>
          <Box sx={{ textAlign: 'right' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>Procedure cost</Typography>
            <Typography className="mono" sx={{ fontWeight: 700, fontSize: '0.9375rem' }}>{formatMoney(nextOperation.cost)}</Typography>
          </Box>
          <Button size="small" variant="outlined" startIcon={<Pencil size={13} />} onClick={() => openEdit(nextOperation)} sx={{ backgroundColor: '#FFFFFF' }}>
            Edit
          </Button>
        </Box>
      )}

      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', px: 1.5 }}>
          <Tabs value={tab} onChange={(_event, next: OperationTab) => switchTab(next)} aria-label="Filter operations by status">
            <Tab value="upcoming" label={`Upcoming (${summary?.scheduled ?? 0})`} />
            <Tab value="completed" label={`Completed (${summary?.completed ?? 0})`} />
            <Tab value="cancelled" label={`Cancelled (${summary?.cancelled ?? 0})`} />
            <Tab value="all" label="All operations" />
          </Tabs>
        </Box>

        {query.isError ? (
          <ErrorState title="Operations could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 1040 }} aria-label="Surgical operations">
                <TableHead>
                  <TableRow>
                    <TableCell sortDirection={sortBy === 'operationName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'operationName'} direction={sortBy === 'operationName' ? sortOrder : 'asc'} onClick={() => handleSort('operationName')}>
                        Procedure
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'patientName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'patientName'} direction={sortBy === 'patientName' ? sortOrder : 'asc'} onClick={() => handleSort('patientName')}>
                        Patient
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'doctorName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'doctorName'} direction={sortBy === 'doctorName' ? sortOrder : 'asc'} onClick={() => handleSort('doctorName')}>
                        Surgeon
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'operationDate' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'operationDate'} direction={sortBy === 'operationDate' ? sortOrder : 'asc'} onClick={() => handleSort('operationDate')}>
                        Date & time
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'cost' ? sortOrder : false} align="right">
                      <TableSortLabel active={sortBy === 'cost'} direction={sortBy === 'cost' ? sortOrder : 'asc'} onClick={() => handleSort('cost')}>
                        Cost
                      </TableSortLabel>
                    </TableCell>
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
                    <TableSkeletonRows rows={7} columns={7} />
                  ) : rows.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={7} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={Activity}
                          title={hasFilters || tab !== 'all' ? 'No operations match this view' : 'No operations scheduled yet'}
                          description={
                            hasFilters
                              ? 'Try a different tab, date range, surgeon or search term.'
                              : 'Schedule a surgical procedure with an available surgeon and a conflict-free theatre slot.'
                          }
                          action={
                            hasFilters ? (
                              <Button variant="outlined" onClick={() => { resetFilters(); switchTab('all'); }}>Clear filters</Button>
                            ) : (
                              <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate}>Schedule operation</Button>
                            )
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((operation) => {
                      const scheduled = operation.status === 'scheduled';
                      return (
                        <TableRow key={operation.id} hover>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>{operation.operationName}</Typography>
                            <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'block', mt: 0.15 }}>
                              {operation.operationCode}
                            </Typography>
                            {operation.notes && (
                              <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.25, maxWidth: 230 }} className="truncate" title={operation.notes}>
                                {operation.notes}
                              </Typography>
                            )}
                          </TableCell>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1 }}>
                              <Avatar sx={{ width: 32, height: 32, fontSize: 11, backgroundColor: '#EEF3F8', color: '#16324F' }}>{initials(operation.patientName)}</Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>{operation.patientName}</Typography>
                                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>{operation.patientCode}</Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{doctorName(operation.doctorName)}</Typography>
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>{operation.doctorSpecialization}</Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatDate(operation.operationDate, 'd MMM yyyy')}</Typography>
                            <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'inline-flex', alignItems: 'center', gap: 0.45 }}>
                              <Clock3 size={11.5} /> {formatTime(operation.startTime)} – {formatTime(operation.endTime)}
                            </Typography>
                            <Typography variant="caption" className="mono" sx={{ color: 'text.disabled', display: 'block', fontSize: '0.67rem' }}>
                              {formatDuration(Math.max(0, parseDuration(operation.startTime, operation.endTime)))}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2" className="mono" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{formatMoney(operation.cost)}</Typography>
                          </TableCell>
                          <TableCell><StatusChip status={operation.status} /></TableCell>
                          <TableCell align="right">
                            {scheduled ? (
                              <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                                <Tooltip title="Edit operation" arrow>
                                  <IconButton size="small" aria-label={`Edit ${operation.operationCode}`} onClick={() => openEdit(operation)}>
                                    <Pencil size={15.5} />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Mark completed" arrow>
                                  <IconButton size="small" aria-label={`Mark ${operation.operationCode} completed`} onClick={() => setStatusTarget({ operation, nextStatus: 'completed' })} sx={{ color: 'success.dark' }}>
                                    <CheckCircle2 size={16.5} />
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Cancel operation" arrow>
                                  <IconButton size="small" aria-label={`Cancel ${operation.operationCode}`} onClick={() => setStatusTarget({ operation, nextStatus: 'cancelled' })} sx={{ color: 'error.main' }}>
                                    <XCircle size={16.5} />
                                  </IconButton>
                                </Tooltip>
                              </Box>
                            ) : (
                              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                                Final record
                              </Typography>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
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

      <OperationFormDrawer
        open={formOpen}
        operation={editing}
        presetPatientId={presetPatientId}
        onClose={closeForm}
        onSaved={(saved) => {
          if (saved.status === 'scheduled') switchTab('upcoming');
        }}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={copy?.title ?? ''}
        description={
          statusTarget ? (
            <>
              <strong>{statusTarget.operation.operationCode}</strong> — {statusTarget.operation.operationName} for {statusTarget.operation.patientName} with {doctorName(statusTarget.operation.doctorName)} on {formatDateTime(`${statusTarget.operation.operationDate} ${statusTarget.operation.startTime}`)}. {copy?.description}
            </>
          ) : (
            ''
          )
        }
        confirmLabel={copy?.confirmLabel}
        destructive={statusTarget?.nextStatus === 'cancelled'}
        loading={statusMutation.isPending}
        onConfirm={() => statusTarget && statusMutation.mutate({ id: statusTarget.operation.id, nextStatus: statusTarget.nextStatus })}
        onClose={() => setStatusTarget(null)}
      />
    </Box>
  );
}

function parseDuration(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}
