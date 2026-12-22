import { useEffect, useState } from 'react';
import {
  Avatar,
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Archive,
  ArchiveRestore,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Stethoscope,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { PatientFormDrawer } from '../../features/patients/PatientFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { patientsApi } from '../../services/clinical';
import type { Patient } from '../../types';
import { calculateAge, genderLabel, initials } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

type SortField = 'fullName' | 'dateOfBirth' | 'status' | 'createdAt';

const PAGE_SIZE = 6;
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';

/* ------------------------------------------------------------------ */
/* Patients directory design tokens — shared with the redesigned       */
/* Dashboard, Analytics, Appointments and Doctors pages (navy +        */
/* medical teal, soft 14px cards, Manrope headings).                   */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

const solidButtonSx = {
  height: 44,
  px: '20px',
  borderRadius: '9px',
  backgroundColor: '#0E9187',
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  boxShadow: '0 6px 16px rgba(14, 145, 135, 0.24)',
  '& .MuiButton-startIcon': { mr: 0.9 },
  '&:hover': { backgroundColor: '#0B7A70', boxShadow: '0 8px 20px rgba(14, 145, 135, 0.3)' },
} as const;

const filterFieldSx = {
  '& .MuiOutlinedInput-root': {
    height: 44,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.845rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '12px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 42, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '14px !important', pr: '38px !important', display: 'flex', alignItems: 'center', height: 42 },
  '& .MuiSelect-icon': { right: 10, color: '#475569' },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '5px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const headerCellSx = {
  fontFamily: FONT,
  fontSize: '0.685rem',
  fontWeight: 700,
  letterSpacing: '0.085em',
  textTransform: 'uppercase',
  color: '#4E6379',
  lineHeight: 1.4,
  py: '11px',
  px: '14px',
  borderBottom: 'none',
  backgroundColor: '#F1F5F9',
  whiteSpace: 'nowrap',
} as const;

const bodyCellSx = {
  py: '12px',
  px: '14px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
} as const;

const sortLabelSx = {
  fontFamily: FONT,
  fontSize: 'inherit',
  fontWeight: 700,
  letterSpacing: 'inherit',
  textTransform: 'uppercase',
  color: 'inherit',
  '&:hover': { color: NAVY },
  '&.Mui-active': { color: NAVY },
  '& .MuiTableSortLabel-icon': { fontSize: 15, opacity: 0, color: '#64748B', transition: 'opacity 120ms ease' },
  '&:hover .MuiTableSortLabel-icon': { opacity: 0.45 },
  '&.Mui-active .MuiTableSortLabel-icon': { opacity: 1, color: TEAL },
} as const;

const iconActionSx = {
  width: 32,
  height: 32,
  borderRadius: '8px',
  color: '#51657B',
  '&:hover': { backgroundColor: '#EEF5F8', color: NAVY },
  '& svg': { width: 16, height: 16 },
} as const;

const pageButtonSx = {
  width: 32,
  height: 32,
  borderRadius: '8px',
  border: '1px solid #DCE5ED',
  backgroundColor: '#FFFFFF',
  color: NAVY,
  '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' },
  '&.Mui-disabled': { color: '#B6C2CF', borderColor: '#E8EEF4', backgroundColor: '#FAFCFD' },
} as const;

function getPageItems(current: number, total: number): (number | 'start-ellipsis' | 'end-ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index);
  const items: (number | 'start-ellipsis' | 'end-ellipsis')[] = [0];
  const windowStart = Math.max(1, current - 1);
  const windowEnd = Math.min(total - 2, current + 1);
  if (windowStart > 2) {
    items.push('start-ellipsis');
  } else {
    for (let page = 1; page < windowStart; page += 1) items.push(page);
  }
  for (let page = windowStart; page <= windowEnd; page += 1) items.push(page);
  if (windowEnd < total - 3) {
    items.push('end-ellipsis');
  } else {
    for (let page = windowEnd + 1; page < total - 1; page += 1) items.push(page);
  }
  items.push(total - 1);
  return items;
}

interface PatientKpiProps {
  label: string;
  value: number;
  icon: LucideIcon;
  color: string;
}

function PatientKpi({ label, value, icon: Icon, color }: PatientKpiProps) {
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '9px', sm: '14px', lg: '16px' },
        px: { xs: '12px', sm: '17px', lg: '20px' },
        py: { xs: '13px', sm: '17px', lg: '19px' },
        minWidth: 0,
        minHeight: { xs: 82, lg: 100 },
        [compactDesktop]: { gap: '12px', px: '15px', py: '16px', minHeight: 94 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          color,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          '& svg': { width: { xs: 28, sm: 34, lg: 38 }, height: { xs: 28, sm: 34, lg: 38 } },
          [compactDesktop]: { '& svg': { width: 34, height: 34 } },
        }}
      >
        <Icon strokeWidth={1.75} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontSize: { xs: '0.565rem', sm: '0.63rem', lg: '0.665rem' },
            fontWeight: 700,
            letterSpacing: { xs: '0.055em', lg: '0.08em' },
            textTransform: 'uppercase',
            color: '#4E6379',
            lineHeight: 1.35,
            whiteSpace: 'normal',
            [compactDesktop]: { fontSize: '0.625rem', letterSpacing: '0.06em' },
          }}
        >
          {label}
        </Typography>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: { xs: '1.62rem', sm: '1.85rem', lg: '2rem' },
            lineHeight: 1.1,
            letterSpacing: '-0.03em',
            color: NAVY,
            mt: { xs: '4px', lg: '5px' },
            fontVariantNumeric: 'tabular-nums',
            [compactDesktop]: { fontSize: '1.82rem', mt: '3px' },
          }}
        >
          {value}
        </Typography>
      </Box>
    </Card>
  );
}

/** Colour-coded status pill using the shared Medora status tone tokens. */
function PatientStatusPill({ status }: { status: string }) {
  const tone = TONE_COLORS[statusTone(status)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: 28,
        px: '10px',
        borderRadius: '6px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.765rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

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
    limit: PAGE_SIZE,
    sortBy,
    sortOrder,
  };

  const query = useQuery({
    queryKey: ['patients', params],
    queryFn: () => patientsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const patients = query.data?.data ?? [];
  const meta = query.data?.meta;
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
  const totalPages = Math.max(1, meta?.totalPages ?? 1);
  const pageNumbers = getPageItems(page, totalPages);
  // Keep the footer range aligned with the page currently rendered during transitions.
  const displayedPage = meta?.page ? meta.page - 1 : page;
  const rangeStart = meta && meta.total > 0 ? displayedPage * PAGE_SIZE + 1 : 0;
  const rangeEnd = meta ? Math.min((displayedPage + 1) * PAGE_SIZE, meta.total) : 0;

  useEffect(() => {
    if (meta && meta.totalPages > 0 && page > meta.totalPages - 1) setPage(meta.totalPages - 1);
  }, [meta, page]);

  const resetFilters = () => {
    setSearchInput('');
    setStatus('');
    setGender('');
    setPage(0);
  };

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder((current) => (current === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(0);
  };

  const openCreate = () => {
    setEditingPatient(null);
    setDrawerOpen(true);
  };

  const openEdit = (patient: Patient) => {
    setEditingPatient(patient);
    setDrawerOpen(true);
  };

  const renderActions = (patient: Patient) => (
    <>
      <Tooltip title="Open patient profile" arrow>
        <IconButton component={RouterLink} to={`/patients/${patient.id}`} size="small" aria-label={`Open ${patient.fullName}`} sx={iconActionSx}>
          <Eye size={16} />
        </IconButton>
      </Tooltip>
      {patient.status !== 'archived' && (
        <Tooltip title="Edit patient" arrow>
          <IconButton size="small" onClick={() => openEdit(patient)} aria-label={`Edit ${patient.fullName}`} sx={iconActionSx}>
            <Pencil size={15.5} />
          </IconButton>
        </Tooltip>
      )}
      {patient.status === 'archived' ? (
        <Tooltip title="Restore patient" arrow>
          <span>
            <IconButton
              size="small"
              aria-label={`Restore ${patient.fullName}`}
              disabled={restoreMutation.isPending && restoreMutation.variables === patient.id}
              onClick={() => restoreMutation.mutate(patient.id)}
              sx={iconActionSx}
            >
              <ArchiveRestore size={16} />
            </IconButton>
          </span>
        </Tooltip>
      ) : (
        <Tooltip title="Archive patient" arrow>
          <IconButton size="small" onClick={() => setArchiveTarget(patient)} aria-label={`Archive ${patient.fullName}`} sx={iconActionSx}>
            <Archive size={15.5} />
          </IconButton>
        </Tooltip>
      )}
    </>
  );

  const ageGender = (patient: Patient) => `${calculateAge(patient.dateOfBirth)} yrs · ${genderLabel(patient.gender)}`;

  const emptyState = (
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
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate} sx={{ ...solidButtonSx, height: 38 }}>
            Register patient
          </Button>
        )
      }
    />
  );

  return (
    <Box className="page-enter">
      {/* Page heading */}
      <Box
        component="header"
        sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px 24px', flexWrap: 'wrap', mb: { xs: '18px', sm: '24px' } }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.9rem', md: '2.3rem' },
              lineHeight: 1.08,
              letterSpacing: '-0.032em',
              color: NAVY,
            }}
          >
            Patients
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Manage patient records and admissions.
          </Typography>
        </Box>
        <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openCreate} sx={solidButtonSx}>
          Register patient
        </Button>
      </Box>

      {/* KPI cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '16px', sm: '20px' },
        }}
      >
        <PatientKpi label="Registered patients" value={summary?.totalRegistered ?? 0} icon={Users} color={TEAL} />
        <PatientKpi label="Active / outpatient" value={summary?.active ?? 0} icon={Stethoscope} color="#0C9A8D" />
        <PatientKpi label="Currently admitted" value={summary?.admitted ?? 0} icon={BedDouble} color="#2563EB" />
        <PatientKpi label="Discharged" value={summary?.discharged ?? 0} icon={ClipboardCheck} color="#5A57D6" />
      </Box>

      {/* Patient directory card */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        {/* Filter bar */}
        <Box
          sx={{
            px: { xs: '16px', sm: '22px' },
            pt: { xs: '16px', sm: '19px' },
            pb: { xs: '14px', sm: '16px' },
            display: 'flex',
            alignItems: 'center',
            gap: { xs: '10px', sm: '12px' },
            flexWrap: 'wrap',
          }}
        >
          <TextField
            placeholder="Search name, ID or phone"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
            sx={[filterFieldSx, { width: { xs: '100%', sm: 290, lg: 340 } }]}
            inputProps={{ 'aria-label': 'Search patients' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={17} />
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
            sx={[filterFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 170, lg: 190 } }]}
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
            sx={[filterFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 156, lg: 178 } }]}
            SelectProps={{ displayEmpty: true }}
            inputProps={{ 'aria-label': 'Filter by gender' }}
          >
            <MenuItem value="">Any gender</MenuItem>
            <MenuItem value="female">Female</MenuItem>
            <MenuItem value="male">Male</MenuItem>
            <MenuItem value="other">Other</MenuItem>
          </TextField>
          <Box
            sx={{
              ml: { sm: 'auto' },
              width: { xs: '100%', sm: 'auto' },
              display: 'flex',
              alignItems: 'center',
              justifyContent: { xs: 'space-between', sm: 'flex-end' },
              gap: 1,
            }}
          >
            {hasFilters && (
              <Button
                size="small"
                color="inherit"
                startIcon={<RotateCcw size={14} />}
                onClick={resetFilters}
                sx={{ color: '#51657B', fontWeight: 600, fontSize: '0.78rem', whiteSpace: 'nowrap' }}
              >
                Reset filters
              </Button>
            )}
            {meta && (
              <Typography sx={{ color: MUTED, fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                {meta.total} record{meta.total === 1 ? '' : 's'}
              </Typography>
            )}
          </Box>
        </Box>

        {query.isError ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>
            <ErrorState title="Patient records could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
          </Box>
        ) : query.isLoading ? (
          <>
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <Table aria-label="Patient records loading">
                <TableBody>
                  <TableSkeletonRows rows={6} columns={5} />
                </TableBody>
              </Table>
            </Box>
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              {Array.from({ length: 5 }).map((_, index) => (
                <Box key={index} sx={{ px: { xs: '16px', md: '20px' }, py: '15px', borderBottom: index === 4 ? 0 : '1px solid #EDF2F7', display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Skeleton variant="circular" width={42} height={42} />
                  <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="55%" height={20} />
                    <Skeleton variant="text" width="35%" height={16} />
                  </Box>
                  <Skeleton variant="rounded" width={78} height={28} />
                </Box>
              ))}
            </Box>
          </>
        ) : patients.length === 0 ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>{emptyState}</Box>
        ) : (
          <>
            {/* Desktop table */}
            <Box sx={{ display: { xs: 'none', lg: 'block' }, px: '10px' }}>
              <TableContainer>
                <Table sx={{ tableLayout: 'fixed', width: '100%', borderCollapse: 'separate', borderSpacing: 0 }} aria-label="Patient records">
                  <TableHead>
                    <TableRow>
                      <TableCell
                        sortDirection={sortBy === 'fullName' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '27%', pl: '16px', borderRadius: '8px 0 0 8px' }}
                      >
                        <TableSortLabel
                          active={sortBy === 'fullName'}
                          direction={sortBy === 'fullName' ? sortOrder : 'asc'}
                          onClick={() => handleSort('fullName')}
                          sx={sortLabelSx}
                        >
                          Patient
                        </TableSortLabel>
                      </TableCell>
                      <TableCell
                        sortDirection={sortBy === 'dateOfBirth' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '18%' }}
                      >
                        <TableSortLabel
                          active={sortBy === 'dateOfBirth'}
                          direction={sortBy === 'dateOfBirth' ? sortOrder : 'asc'}
                          onClick={() => handleSort('dateOfBirth')}
                          sx={sortLabelSx}
                        >
                          Age &amp; gender
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '21%' }}>Phone</TableCell>
                      <TableCell
                        sortDirection={sortBy === 'status' ? sortOrder : false}
                        sx={{ ...headerCellSx, width: '16%' }}
                      >
                        <TableSortLabel
                          active={sortBy === 'status'}
                          direction={sortBy === 'status' ? sortOrder : 'asc'}
                          onClick={() => handleSort('status')}
                          sx={sortLabelSx}
                        >
                          Status
                        </TableSortLabel>
                      </TableCell>
                      <TableCell align="right" sx={{ ...headerCellSx, width: '18%', pr: '14px', borderRadius: '0 8px 8px 0' }}>
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {patients.map((patient) => {
                      const archived = patient.status === 'archived';
                      return (
                        <TableRow
                          key={patient.id}
                          hover
                          sx={{
                            '&:last-of-type td': { borderBottom: 0 },
                            '&:hover': { backgroundColor: '#F8FBFC' },
                            transition: 'background-color 120ms ease',
                          }}
                        >
                          <TableCell sx={{ ...bodyCellSx, pl: '16px' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                              <Avatar
                                sx={{
                                  width: 42,
                                  height: 42,
                                  flexShrink: 0,
                                  fontFamily: FONT,
                                  fontWeight: 700,
                                  fontSize: '0.79rem',
                                  letterSpacing: '-0.01em',
                                  backgroundColor: archived ? '#F1F5F9' : '#E8EEF5',
                                  color: archived ? '#64748B' : '#27405B',
                                  border: '1px solid #DCE5EE',
                                }}
                              >
                                {initials(patient.fullName)}
                              </Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography
                                  component={RouterLink}
                                  to={`/patients/${patient.id}`}
                                  sx={{
                                    display: 'block',
                                    fontFamily: FONT,
                                    fontWeight: 700,
                                    fontSize: '0.87rem',
                                    color: archived ? '#64748B' : NAVY,
                                    lineHeight: 1.35,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    '&:hover': { color: TEAL_DARK },
                                  }}
                                >
                                  {patient.fullName}
                                </Typography>
                                <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.705rem', lineHeight: 1.45 }}>
                                  {patient.patientCode}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography sx={{ fontSize: '0.81rem', color: '#334155', whiteSpace: 'nowrap' }}>{ageGender(patient)}</Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography sx={{ fontSize: '0.81rem', color: '#334155', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                              {patient.phone}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <PatientStatusPill status={patient.status} />
                          </TableCell>
                          <TableCell align="right" sx={{ ...bodyCellSx, pr: '12px', whiteSpace: 'nowrap' }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>{renderActions(patient)}</Box>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Tablet / mobile card grid */}
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
                {patients.map((patient, index) => {
                  const archived = patient.status === 'archived';
                  return (
                    <Box
                      key={patient.id}
                      sx={{
                        px: { xs: '16px', md: '20px' },
                        py: '14px',
                        borderBottom: '1px solid #EDF2F7',
                        borderRight: { md: index % 2 === 0 ? '1px solid #EDF2F7' : 'none' },
                        '&:last-of-type': { borderBottom: 0 },
                        minWidth: 0,
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                        <Avatar
                          sx={{
                            width: 42,
                            height: 42,
                            flexShrink: 0,
                            fontFamily: FONT,
                            fontWeight: 700,
                            fontSize: '0.79rem',
                            backgroundColor: archived ? '#F1F5F9' : '#E8EEF5',
                            color: archived ? '#64748B' : '#27405B',
                            border: '1px solid #DCE5EE',
                          }}
                        >
                          {initials(patient.fullName)}
                        </Avatar>
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography
                            component={RouterLink}
                            to={`/patients/${patient.id}`}
                            sx={{
                              display: 'block',
                              fontFamily: FONT,
                              fontWeight: 700,
                              fontSize: '0.885rem',
                              color: archived ? '#64748B' : NAVY,
                              lineHeight: 1.35,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              '&:hover': { color: TEAL_DARK },
                            }}
                          >
                            {patient.fullName}
                          </Typography>
                          <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.695rem', lineHeight: 1.45 }}>
                            {patient.patientCode}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0, flexShrink: 0 }}>{renderActions(patient)}</Box>
                      </Box>
                      <Box sx={{ mt: '10px', pl: '53px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography sx={{ fontFamily: FONT, fontWeight: 600, fontSize: '0.8rem', color: '#334155', lineHeight: 1.4 }}>{ageGender(patient)}</Typography>
                          <Typography sx={{ fontSize: '0.775rem', color: MUTED, mt: '2px', lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>{patient.phone}</Typography>
                        </Box>
                        <PatientStatusPill status={patient.status} />
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {/* Footer pagination */}
            {meta && meta.total > 0 && (
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px 16px',
                  flexWrap: 'wrap',
                  px: { xs: '16px', sm: '22px' },
                  py: '13px',
                  borderTop: '1px solid #EDF2F7',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <Typography sx={{ color: MUTED, fontSize: '0.785rem' }}>
                  Showing{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {rangeStart}–{rangeEnd}
                  </Box>{' '}
                  of{' '}
                  <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                    {meta.total}
                  </Box>{' '}
                  patient{meta.total === 1 ? '' : 's'}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px', ml: { sm: 'auto' } }} role="navigation" aria-label="Patients pagination">
                  <IconButton
                    size="small"
                    aria-label="Previous page"
                    disabled={page === 0}
                    onClick={() => setPage((current) => Math.max(0, current - 1))}
                    sx={pageButtonSx}
                  >
                    <ChevronLeft size={16} />
                  </IconButton>
                  {pageNumbers.map((item) =>
                    typeof item === 'number' ? (
                      <Button
                        key={item}
                        size="small"
                        aria-label={`Page ${item + 1}`}
                        aria-current={item === page ? 'page' : undefined}
                        onClick={() => setPage(item)}
                        sx={{
                          minWidth: 32,
                          width: 32,
                          height: 32,
                          p: 0,
                          borderRadius: '8px',
                          border: '1px solid',
                          borderColor: item === page ? TEAL : '#DCE5ED',
                          backgroundColor: item === page ? '#0E9187' : '#FFFFFF',
                          color: item === page ? '#FFFFFF' : '#334155',
                          fontFamily: FONT,
                          fontWeight: 700,
                          fontSize: '0.78rem',
                          boxShadow: item === page ? '0 4px 10px rgba(14, 145, 135, 0.24)' : 'none',
                          '&:hover': {
                            backgroundColor: item === page ? TEAL_DARK : '#F4F8FB',
                            borderColor: item === page ? TEAL_DARK : '#C4D3E0',
                          },
                        }}
                      >
                        {item + 1}
                      </Button>
                    ) : (
                      <Typography key={item} component="span" sx={{ color: '#8A99AC', px: '2px', fontSize: '0.78rem', userSelect: 'none' }}>
                        …
                      </Typography>
                    ),
                  )}
                  <IconButton
                    size="small"
                    aria-label="Next page"
                    disabled={page >= totalPages - 1}
                    onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))}
                    sx={pageButtonSx}
                  >
                    <ChevronRight size={16} />
                  </IconButton>
                </Box>
              </Box>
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
