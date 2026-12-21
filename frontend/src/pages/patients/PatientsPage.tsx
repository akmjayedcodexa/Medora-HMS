import { useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Archive, ArchiveRestore, ClipboardPlus, Pencil, Plus, RotateCcw, Search, UserCheck, UserRound, Users, X } from 'lucide-react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { PatientFormDrawer } from '../../features/patients/PatientFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { patientsApi } from '../../services/clinical';
import type { Patient } from '../../types';
import { calculateAge, formatDate, genderLabel, initials } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';

type SortField = 'fullName' | 'patientCode' | 'dateOfBirth' | 'createdAt';

export default function PatientsPage() {
  useDocumentTitle('Patients');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [status, setStatus] = useState('');
  const [gender, setGender] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<SortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Patient | null>(null);

  const params = {
    search: search || undefined,
    status: status || undefined,
    gender: gender || undefined,
    page: page + 1,
    limit,
    sortBy,
    sortOrder,
  };

  const query = useQuery({
    queryKey: ['patients', params],
    queryFn: () => patientsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const baseResult = query.data;
  const patients = baseResult?.data ?? [];
  const meta = baseResult?.meta;
  const summary = meta?.summary;

  const archiveMutation = useMutation({
    mutationFn: (id: number) => patientsApi.archive(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(`${archiveTarget?.fullName ?? 'Patient'} was archived. Medical and billing history is preserved.`);
      setArchiveTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setArchiveTarget(null);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) => patientsApi.restore(id),
    onSuccess: async (patient) => {
      await queryClient.invalidateQueries();
      toast.success(`${patient.fullName} was restored as an active patient record.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const hasFilters = Boolean(searchInput || status || gender);

  const resetFilters = () => {
    setSearchInput('');
    setStatus('');
    setGender('');
    setPage(0);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder(field === 'fullName' || field === 'patientCode' ? 'asc' : 'desc');
    }
    setPage(0);
  };

  const statCards = [
    { label: 'Registered patients', value: summary?.totalRegistered ?? 0, icon: Users, bg: '#EEF3F8', color: '#16324F' },
    { label: 'Active / outpatient', value: summary?.active ?? 0, icon: UserCheck, bg: '#E6F6F4', color: '#0B7C72' },
    { label: 'Currently admitted', value: summary?.admitted ?? 0, icon: ClipboardPlus, bg: '#EFF6FF', color: '#1D4ED8' },
    { label: 'Discharged', value: summary?.discharged ?? 0, icon: UserRound, bg: '#F1F5F9', color: '#475569' },
  ];

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Patient records"
        title="Patients"
        subtitle="Register patients, maintain demographics and open complete longitudinal records covering appointments, admissions, operations and billing."
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => { setEditingPatient(null); setDrawerOpen(true); }}>
            Register patient
          </Button>
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 1.75, mb: 2.25 }}>
        {statCards.map(({ label, value, icon: Icon, bg, color }) => (
          <Card key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.65 }}>
            <Box sx={{ width: 36, height: 36, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: bg, color, flexShrink: 0 }}>
              <Icon size={17} />
            </Box>
            <Box>
              <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.3rem', lineHeight: 1.15, letterSpacing: '-0.02em' }}>
                {value}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.73rem' }}>
                {label}
              </Typography>
            </Box>
          </Card>
        ))}
      </Box>

      <Card sx={{ p: 1.75, mb: 2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search name, patient ID or phone"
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
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 180 } }}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by patient status' }}
        >
          <MenuItem value="">All statuses</MenuItem>
          <MenuItem value="active">Active / outpatient</MenuItem>
          <MenuItem value="admitted">Admitted</MenuItem>
          <MenuItem value="discharged">Discharged</MenuItem>
          <MenuItem value="archived">Archived</MenuItem>
        </TextField>
        <TextField
          select
          value={gender}
          onChange={(event) => {
            setGender(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 150 } }}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by gender' }}
        >
          <MenuItem value="">Any gender</MenuItem>
          <MenuItem value="female">Female</MenuItem>
          <MenuItem value="male">Male</MenuItem>
          <MenuItem value="other">Other</MenuItem>
        </TextField>
        {hasFilters && (
          <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
            Reset filters
          </Button>
        )}
      </Card>

      <Card sx={{ overflow: 'hidden' }}>
        {query.isError ? (
          <ErrorState title="Patient records could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 980 }} aria-label="Patient records">
                <TableHead>
                  <TableRow>
                    <TableCell sortDirection={sortBy === 'fullName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'fullName'} direction={sortBy === 'fullName' ? sortOrder : 'asc'} onClick={() => handleSort('fullName')}>
                        Patient
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'dateOfBirth' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'dateOfBirth'} direction={sortBy === 'dateOfBirth' ? sortOrder : 'asc'} onClick={() => handleSort('dateOfBirth')}>
                        Date of birth
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Contact</TableCell>
                    <TableCell>Blood group</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell sortDirection={sortBy === 'createdAt' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'createdAt'} direction={sortBy === 'createdAt' ? sortOrder : 'asc'} onClick={() => handleSort('createdAt')}>
                        Registered
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.isLoading ? (
                    <TableSkeletonRows rows={7} columns={7} />
                  ) : patients.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={7} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={Users}
                          title={hasFilters ? 'No patients match these filters' : 'No patient records yet'}
                          description={hasFilters ? 'Adjust the search or filters to find the patient you are looking for.' : 'Register your first patient to begin booking appointments and admissions.'}
                          action={
                            hasFilters ? (
                              <Button variant="outlined" onClick={resetFilters}>
                                Clear filters
                              </Button>
                            ) : (
                              <Button variant="contained" startIcon={<Plus size={15} />} onClick={() => { setEditingPatient(null); setDrawerOpen(true); }}>
                                Register patient
                              </Button>
                            )
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    patients.map((patient) => (
                      <TableRow key={patient.id} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.35 }}>
                            <Avatar sx={{ width: 36, height: 36, fontSize: 12, backgroundColor: patient.status === 'archived' ? '#F1F5F9' : '#EEF3F8', color: patient.status === 'archived' ? '#64748B' : '#16324F' }}>
                              {initials(patient.fullName)}
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" sx={{ fontWeight: 600, color: patient.status === 'archived' ? 'text.secondary' : 'text.primary', lineHeight: 1.35 }} noWrap>
                                {patient.fullName}
                              </Typography>
                              <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.71rem' }}>
                                {patient.patientCode}
                              </Typography>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                            {formatDate(patient.dateOfBirth, 'd MMM yyyy')}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {calculateAge(patient.dateOfBirth)} yrs · {genderLabel(patient.gender)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>
                            {patient.phone}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', maxWidth: 190 }} noWrap>
                            {patient.email || 'No email recorded'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Box component="span" sx={{ display: 'inline-grid', placeItems: 'center', minWidth: 34, height: 24, px: 0.8, borderRadius: '7px', backgroundColor: '#F8FAFC', border: '1px solid', borderColor: 'divider', fontSize: 11.5, fontWeight: 700, color: 'text.secondary' }}>
                            {patient.bloodGroup === 'unknown' ? '—' : patient.bloodGroup}
                          </Box>
                        </TableCell>
                        <TableCell>
                          <StatusChip status={patient.status} />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                            {formatDate(patient.createdAt, 'd MMM yyyy')}
                          </Typography>
                        </TableCell>
                        <TableCell align="right">
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                            <Tooltip title="Open patient profile" arrow>
                              <IconButton component={RouterLink} to={`/patients/${patient.id}`} size="small" aria-label={`Open ${patient.fullName}`}>
                                <UserRound size={16} />
                              </IconButton>
                            </Tooltip>
                            {patient.status !== 'archived' && (
                              <Tooltip title="Edit patient" arrow>
                                <IconButton size="small" onClick={() => { setEditingPatient(patient); setDrawerOpen(true); }} aria-label={`Edit ${patient.fullName}`}>
                                  <Pencil size={15.5} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {patient.status === 'archived' ? (
                              <Tooltip title="Restore patient" arrow>
                                <span>
                                  <IconButton size="small" aria-label={`Restore ${patient.fullName}`} disabled={restoreMutation.isPending && restoreMutation.variables === patient.id} onClick={() => restoreMutation.mutate(patient.id)}>
                                    <ArchiveRestore size={16} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            ) : (
                              <Tooltip title="Archive patient" arrow>
                                <IconButton size="small" onClick={() => setArchiveTarget(patient)} aria-label={`Archive ${patient.fullName}`}>
                                  <Archive size={15.5} />
                                </IconButton>
                              </Tooltip>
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

      <PatientFormDrawer
        open={drawerOpen}
        patient={editingPatient}
        onClose={() => setDrawerOpen(false)}
        onSaved={(saved) => {
          if (!editingPatient) navigate(`/patients/${saved.id}`);
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive ${archiveTarget?.fullName ?? 'patient'}?`}
        description="Archiving hides the patient from active lists but preserves all clinical and billing history. Patients with an active admission, upcoming appointments, scheduled operations or unpaid invoices cannot be archived until those items are resolved."
        confirmLabel="Archive patient"
        destructive
        loading={archiveMutation.isPending}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget.id)}
        onClose={() => setArchiveTarget(null)}
      />
    </Box>
  );
}
