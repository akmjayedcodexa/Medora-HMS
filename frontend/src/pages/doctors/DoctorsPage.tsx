import { useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  Switch,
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
import { Archive, ArchiveRestore, CalendarDays, CheckCircle2, Pencil, Plus, RotateCcw, Search, Stethoscope, UserRound, X } from 'lucide-react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { DoctorFormDrawer } from '../../features/doctors/DoctorFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { departmentsApi, doctorsApi } from '../../services/clinical';
import type { Doctor, DoctorAvailability } from '../../types';
import { doctorName, formatDate, initials } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

type SortField = 'fullName' | 'departmentName' | 'joinedDate';

const availabilityOptions: { value: DoctorAvailability; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'unavailable', label: 'Unavailable' },
];

export default function DoctorsPage() {
  useDocumentTitle('Doctors');
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [departmentId, setDepartmentId] = useState('');
  const [availability, setAvailability] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [sortBy, setSortBy] = useState<SortField>('joinedDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Doctor | null>(null);

  const departmentsQuery = useQuery({ queryKey: ['departments'], queryFn: () => departmentsApi.list(), staleTime: 60_000 });

  const params = {
    search: search || undefined,
    departmentId: departmentId || undefined,
    availability: availability || undefined,
    includeArchived,
    page: page + 1,
    limit,
    sortBy,
    sortOrder,
  };

  const query = useQuery({
    queryKey: ['doctors', params],
    queryFn: () => doctorsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const availabilityMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: DoctorAvailability }) => doctorsApi.changeAvailability(id, status),
    onSuccess: async (doctor) => {
      await queryClient.invalidateQueries();
      toast.success(`${doctorName(doctor.fullName)} is now marked ${statusLabel(doctor.availabilityStatus).toLowerCase()}.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: number) => doctorsApi.archive(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(`${doctorName(archiveTarget?.fullName ?? 'Doctor')} was archived. Historical records are preserved.`);
      setArchiveTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setArchiveTarget(null);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: number) => doctorsApi.restore(id),
    onSuccess: async (doctor) => {
      await queryClient.invalidateQueries();
      toast.success(`${doctorName(doctor.fullName)} was restored to active staff.`);
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const doctors = query.data?.data ?? [];
  const meta = query.data?.meta;
  const summary = meta?.summary;
  const hasFilters = Boolean(searchInput || departmentId || availability || includeArchived);

  const resetFilters = () => {
    setSearchInput('');
    setDepartmentId('');
    setAvailability('');
    setIncludeArchived(false);
    setPage(0);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(0);
  };

  const openCreate = () => {
    setEditingDoctor(null);
    setDrawerOpen(true);
  };

  const openEdit = (doctor: Doctor) => {
    setEditingDoctor(doctor);
    setDrawerOpen(true);
  };

  const statCards = [
    { label: 'Active doctors', value: (summary?.total ?? 0) - (summary?.archived ?? 0), icon: Stethoscope, tone: 'navy' },
    { label: 'Available now', value: summary?.available ?? 0, icon: CheckCircle2, tone: 'teal' },
    { label: 'On leave', value: summary?.onLeave ?? 0, icon: CalendarDays, tone: 'amber' },
    { label: 'Archived', value: summary?.archived ?? 0, icon: Archive, tone: 'slate' },
  ];

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Medical staff"
        title="Doctors"
        subtitle="Manage clinician credentials, department assignments and scheduling availability. Archive records instead of deleting them to preserve clinical history."
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
            Add doctor
          </Button>
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 1.75, mb: 2.25 }}>
        {statCards.map(({ label, value, icon: Icon, tone }) => {
          const palette =
            tone === 'teal'
              ? { bg: '#E6F6F4', color: '#0B7C72' }
              : tone === 'amber'
                ? { bg: '#FFF7E6', color: '#B45309' }
                : tone === 'slate'
                  ? { bg: '#F1F5F9', color: '#475569' }
                  : { bg: '#EEF3F8', color: '#16324F' };
          return (
            <Card key={label} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1.65 }}>
              <Box sx={{ width: 36, height: 36, borderRadius: '10px', display: 'grid', placeItems: 'center', backgroundColor: palette.bg, color: palette.color, flexShrink: 0 }}>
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
          );
        })}
      </Box>

      <Card sx={{ p: 1.75, mb: 2, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search name, license or specialization"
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
          value={departmentId}
          onChange={(event) => {
            setDepartmentId(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 185 } }}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by department' }}
        >
          <MenuItem value="">All departments</MenuItem>
          {(departmentsQuery.data ?? []).map((department) => (
            <MenuItem key={department.id} value={String(department.id)}>
              {department.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          value={availability}
          onChange={(event) => {
            setAvailability(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 160 } }}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by availability' }}
        >
          <MenuItem value="">Any availability</MenuItem>
          {availabilityOptions.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={includeArchived}
              onChange={(event) => {
                setIncludeArchived(event.target.checked);
                setPage(0);
              }}
            />
          }
          label="Include archived"
          sx={{ ml: 0.25 }}
        />
        {hasFilters && (
          <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
            Reset filters
          </Button>
        )}
      </Card>

      <Card sx={{ overflow: 'hidden' }}>
        {query.isError ? (
          <ErrorState title="Doctors could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 1020 }} aria-label="Doctors directory">
                <TableHead>
                  <TableRow>
                    <TableCell sortDirection={sortBy === 'fullName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'fullName'} direction={sortBy === 'fullName' ? sortOrder : 'asc'} onClick={() => handleSort('fullName')}>
                        Doctor
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sortDirection={sortBy === 'departmentName' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'departmentName'} direction={sortBy === 'departmentName' ? sortOrder : 'asc'} onClick={() => handleSort('departmentName')}>
                        Department
                      </TableSortLabel>
                    </TableCell>
                    <TableCell>Specialization</TableCell>
                    <TableCell>License</TableCell>
                    <TableCell>Availability</TableCell>
                    <TableCell sortDirection={sortBy === 'joinedDate' ? sortOrder : false}>
                      <TableSortLabel active={sortBy === 'joinedDate'} direction={sortBy === 'joinedDate' ? sortOrder : 'asc'} onClick={() => handleSort('joinedDate')}>
                        Joined
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.isLoading ? (
                    <TableSkeletonRows rows={6} columns={7} />
                  ) : doctors.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={7} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={Stethoscope}
                          title={hasFilters ? 'No doctors match these filters' : 'No doctors registered yet'}
                          description={hasFilters ? 'Try a different department, availability or search term.' : 'Add your first clinician to start booking appointments and scheduling operations.'}
                          action={
                            hasFilters ? (
                              <Button variant="outlined" onClick={resetFilters}>
                                Clear filters
                              </Button>
                            ) : (
                              <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate}>
                                Add doctor
                              </Button>
                            )
                          }
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    doctors.map((doctor) => {
                      const tone = TONE_COLORS[statusTone(doctor.availabilityStatus)];
                      const isChanging = availabilityMutation.isPending && availabilityMutation.variables?.id === doctor.id;
                      return (
                        <TableRow key={doctor.id} hover>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.35 }}>
                              <Avatar sx={{ width: 36, height: 36, fontSize: 12, backgroundColor: doctor.isArchived ? '#F1F5F9' : '#EEF3F8', color: doctor.isArchived ? '#64748B' : '#16324F' }}>
                                {initials(doctor.fullName)}
                              </Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" sx={{ fontWeight: 600, color: doctor.isArchived ? 'text.secondary' : 'text.primary', lineHeight: 1.35 }} noWrap>
                                  {doctorName(doctor.fullName)}
                                </Typography>
                                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.71rem' }}>
                                  {doctor.doctorCode}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ fontWeight: 500 }}>
                              {doctor.departmentName}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                              {doctor.departmentCode}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" noWrap sx={{ maxWidth: 190 }}>
                              {doctor.specialization}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                              {doctor.licenseNumber}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {doctor.isArchived ? (
                              <StatusChip status="archived" />
                            ) : (
                              <Select
                                size="small"
                                value={doctor.availabilityStatus}
                                disabled={isChanging}
                                onChange={(event) => availabilityMutation.mutate({ id: doctor.id, status: event.target.value as DoctorAvailability })}
                                aria-label={`Availability for ${doctorName(doctor.fullName)}`}
                                renderValue={(value) => (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
                                    {isChanging ? <CircularProgress size={10} /> : <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot }} />}
                                    {statusLabel(String(value))}
                                  </Box>
                                )}
                                sx={{
                                  minWidth: 126,
                                  height: 30,
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  color: tone.color,
                                  backgroundColor: tone.bg,
                                  borderRadius: '7px',
                                  border: `1px solid ${tone.border}`,
                                  '& .MuiSelect-select': { py: '3px', pl: '9px', pr: '28px !important' },
                                  '& .MuiSelect-icon': { fontSize: 17, right: 6, color: tone.dot },
                                  '& fieldset': { display: 'none' },
                                }}
                              >
                                {availabilityOptions.map((option) => (
                                  <MenuItem key={option.value} value={option.value}>
                                    {option.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            )}
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                              {formatDate(doctor.joinedDate, 'd MMM yyyy')}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                              <Tooltip title="View profile" arrow>
                                <IconButton component={RouterLink} to={`/doctors/${doctor.id}`} size="small" aria-label={`View ${doctor.fullName}`}>
                                  <UserRound size={16} />
                                </IconButton>
                              </Tooltip>
                              {!doctor.isArchived && (
                                <Tooltip title="Edit doctor" arrow>
                                  <IconButton size="small" onClick={() => openEdit(doctor)} aria-label={`Edit ${doctor.fullName}`}>
                                    <Pencil size={15.5} />
                                  </IconButton>
                                </Tooltip>
                              )}
                              {doctor.isArchived ? (
                                <Tooltip title="Restore to active staff" arrow>
                                  <span>
                                    <IconButton
                                      size="small"
                                      aria-label={`Restore ${doctor.fullName}`}
                                      disabled={restoreMutation.isPending && restoreMutation.variables === doctor.id}
                                      onClick={() => restoreMutation.mutate(doctor.id)}
                                    >
                                      <ArchiveRestore size={16} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                              ) : (
                                <Tooltip title="Archive doctor" arrow>
                                  <IconButton size="small" onClick={() => setArchiveTarget(doctor)} aria-label={`Archive ${doctor.fullName}`}>
                                    <Archive size={15.5} />
                                  </IconButton>
                                </Tooltip>
                              )}
                            </Box>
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
                sx={{ '& .MuiTablePagination-toolbar': { flexWrap: { xs: 'wrap', sm: 'nowrap' } } }}
              />
            )}
          </>
        )}
      </Card>

      <DoctorFormDrawer
        open={drawerOpen}
        doctor={editingDoctor}
        onClose={() => setDrawerOpen(false)}
        onSaved={(saved) => {
          if (!editingDoctor) navigate(`/doctors/${saved.id}`);
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`Archive ${archiveTarget ? doctorName(archiveTarget.fullName) : 'doctor'}?`}
        description={
          <>
            Archiving removes this doctor from active scheduling while keeping all historical appointments, operations and admissions intact. Doctors with upcoming appointments, scheduled operations or active admissions cannot be archived until those are reassigned or cancelled.
          </>
        }
        confirmLabel="Archive doctor"
        destructive
        loading={archiveMutation.isPending}
        onConfirm={() => archiveTarget && archiveMutation.mutate(archiveTarget.id)}
        onClose={() => setArchiveTarget(null)}
      />
    </Box>
  );
}
