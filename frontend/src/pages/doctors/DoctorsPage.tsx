import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  Skeleton,
  Switch,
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
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Stethoscope,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { DoctorFormDrawer } from '../../features/doctors/DoctorFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { departmentsApi, doctorsApi } from '../../services/clinical';
import type { Doctor, DoctorAvailability } from '../../types';
import { doctorName } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

type SortField = 'fullName' | 'departmentName' | 'availabilityStatus';

const availabilityOptions: { value: DoctorAvailability; label: string }[] = [
  { value: 'available', label: 'Available' },
  { value: 'on_leave', label: 'On leave' },
  { value: 'unavailable', label: 'Unavailable' },
];

/* ------------------------------------------------------------------ */
/* Doctors directory design tokens — shared with the redesigned        */
/* Dashboard, Analytics and Appointments pages (navy + medical teal,   */
/* soft 14px cards, Manrope headings).                                 */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';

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
    height: 42,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.84rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '12px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 40, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '13px !important', pr: '36px !important', display: 'flex', alignItems: 'center', height: 40 },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '4px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const headerCellSx = {
  fontFamily: FONT,
  fontSize: '0.68rem',
  fontWeight: 700,
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
  color: '#5E6E82',
  lineHeight: 1.4,
  py: '11px',
  px: { xs: '12px', lg: '16px' },
  borderBottom: '1px solid #E2EAF1',
  backgroundColor: '#F8FAFC',
  whiteSpace: 'nowrap',
} as const;

const bodyCellSx = {
  py: '11px',
  px: { xs: '12px', lg: '16px' },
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

interface KpiCardProps {
  label: string;
  value: number;
  note: string;
  icon: LucideIcon;
  iconColor: string;
  iconBg: string;
  valueColor: string;
}

function DirectoryKpi({ label, value, note, icon: Icon, iconColor, iconBg, valueColor }: KpiCardProps) {
  return (
    <Card sx={{ ...cardSx, px: { xs: '14px', sm: '18px' }, py: { xs: '14px', sm: '16px' }, minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 30,
            height: 30,
            borderRadius: '9px',
            backgroundColor: iconBg,
            color: iconColor,
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
            [compactDesktop]: { width: 27, height: 27, borderRadius: '8px' },
          }}
        >
          <Icon size={16} strokeWidth={2} />
        </Box>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontSize: { xs: '0.61rem', sm: '0.665rem' },
            fontWeight: 700,
            letterSpacing: '0.09em',
            textTransform: 'uppercase',
            color: '#51657B',
            lineHeight: 1.35,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            [compactDesktop]: { fontSize: '0.6rem', letterSpacing: '0.075em' },
          }}
        >
          {label}
        </Typography>
      </Box>
      <Typography
        component="div"
        sx={{
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: { xs: '1.72rem', sm: '2rem' },
          lineHeight: 1.1,
          letterSpacing: '-0.03em',
          color: valueColor,
          mt: { xs: '9px', sm: '11px' },
          fontVariantNumeric: 'tabular-nums',
          [compactDesktop]: { fontSize: '1.8rem' },
        }}
      >
        {value}
      </Typography>
      <Typography
        sx={{
          color: MUTED,
          fontSize: { xs: '0.71rem', sm: '0.775rem' },
          mt: '3px',
          lineHeight: 1.4,
        }}
      >
        {note}
      </Typography>
    </Card>
  );
}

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
  const [limit, setLimit] = useState(6);
  const [sortBy, setSortBy] = useState<SortField>('fullName');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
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
  const totalPages = Math.max(1, meta?.totalPages ?? 1);
  const pageNumbers = getPageItems(page, totalPages);
  // Derive the footer range from the page the API actually returned so the
  // label stays in sync with the visible rows while the next page loads.
  const displayedPage = meta?.page ? meta.page - 1 : page;
  const rangeStart = meta && meta.total > 0 ? displayedPage * limit + 1 : 0;
  const rangeEnd = meta ? Math.min((displayedPage + 1) * limit, meta.total) : 0;

  // Keep the current page valid when filters, archiving or page size reduce the result set.
  useEffect(() => {
    if (meta && meta.totalPages > 0 && page > meta.totalPages - 1) setPage(meta.totalPages - 1);
  }, [meta, page]);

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

  const renderAvailabilityControl = (doctor: Doctor, compact: boolean) => {
    if (doctor.isArchived) return <StatusChip status="archived" />;
    const tone = TONE_COLORS[statusTone(doctor.availabilityStatus)];
    const isChanging = availabilityMutation.isPending && availabilityMutation.variables?.id === doctor.id;
    return (
      <Select
        size="small"
        value={doctor.availabilityStatus}
        disabled={isChanging}
        onChange={(event) => availabilityMutation.mutate({ id: doctor.id, status: event.target.value as DoctorAvailability })}
        SelectDisplayProps={{ 'aria-label': `Availability for ${doctorName(doctor.fullName)}` }}
        renderValue={(value) => (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7 }}>
            {isChanging ? <CircularProgress size={10} /> : <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />}
            {statusLabel(String(value))}
          </Box>
        )}
        sx={{
          minWidth: compact ? 118 : 128,
          height: compact ? 32 : 34,
          fontSize: '0.775rem',
          fontWeight: 700,
          color: tone.color,
          backgroundColor: tone.bg,
          borderRadius: '7px',
          border: `1px solid ${tone.border}`,
          '& .MuiSelect-select': { py: '3px', pl: '10px', pr: '30px !important' },
          '& .MuiSelect-icon': { fontSize: 18, right: 6, color: tone.dot },
          '& fieldset': { display: 'none' },
          '&.Mui-disabled': { opacity: 0.75, backgroundColor: tone.bg, color: tone.color, WebkitTextFillColor: tone.color },
        }}
      >
        {availabilityOptions.map((option) => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </Select>
    );
  };

  const renderRowActions = (doctor: Doctor) => (
    <>
      <Tooltip title="View profile" arrow>
        <IconButton component={RouterLink} to={`/doctors/${doctor.id}`} size="small" aria-label={`View ${doctor.fullName}`} sx={iconActionSx}>
          <Eye size={16} />
        </IconButton>
      </Tooltip>
      {!doctor.isArchived && (
        <Tooltip title="Edit doctor" arrow>
          <IconButton size="small" onClick={() => openEdit(doctor)} aria-label={`Edit ${doctor.fullName}`} sx={iconActionSx}>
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
              sx={iconActionSx}
            >
              <ArchiveRestore size={16} />
            </IconButton>
          </span>
        </Tooltip>
      ) : (
        <Tooltip title="Archive doctor" arrow>
          <IconButton size="small" onClick={() => setArchiveTarget(doctor)} aria-label={`Archive ${doctor.fullName}`} sx={iconActionSx}>
            <Archive size={15.5} />
          </IconButton>
        </Tooltip>
      )}
    </>
  );

  const emptyState = (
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
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate} sx={{ ...solidButtonSx, height: 38 }}>
            Add doctor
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
            component="div"
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              color: TEAL,
              fontFamily: FONT,
              fontSize: '0.68rem',
              fontWeight: 700,
              letterSpacing: '0.14em',
              textTransform: 'uppercase',
              lineHeight: 1.4,
              mb: '8px',
            }}
          >
            <Box component="span" aria-hidden sx={{ width: 22, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
            Medical staff
          </Typography>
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
            Doctors
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Manage your medical staff and their availability.
          </Typography>
        </Box>
        <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openCreate} sx={solidButtonSx}>
          Add doctor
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
        <DirectoryKpi
          label="Active doctors"
          value={(summary?.total ?? 0) - (summary?.archived ?? 0)}
          note="Current medical staff"
          icon={Stethoscope}
          iconBg="#EDF3F8"
          iconColor="#1D3853"
          valueColor={NAVY}
        />
        <DirectoryKpi
          label="Available now"
          value={summary?.available ?? 0}
          note="Schedulable immediately"
          icon={CheckCircle2}
          iconBg="#E4F6F2"
          iconColor={TEAL}
          valueColor="#0B7A70"
        />
        <DirectoryKpi
          label="On leave"
          value={summary?.onLeave ?? 0}
          note="Temporarily unavailable"
          icon={CalendarDays}
          iconBg="#FFF4E5"
          iconColor="#B45309"
          valueColor="#B45309"
        />
        <DirectoryKpi
          label="Archived"
          value={summary?.archived ?? 0}
          note="History retained"
          icon={Archive}
          iconBg="#F1F5F9"
          iconColor="#52637A"
          valueColor="#3F5368"
        />
      </Box>

      {/* Directory card */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: '16px', sm: '22px' }, pt: { xs: '16px', sm: '19px' }, pb: { xs: '12px', sm: '14px' } }}>
          <Typography
            component="h2"
            sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.06rem', sm: '1.17rem' }, letterSpacing: '-0.02em', color: NAVY, lineHeight: 1.3 }}
          >
            Doctor directory
          </Typography>
        </Box>

        {/* Filter row */}
        <Box
          sx={{
            px: { xs: '16px', sm: '22px' },
            pb: { xs: '14px', sm: '16px' },
            display: 'flex',
            alignItems: 'center',
            gap: { xs: '10px', sm: '12px' },
            flexWrap: 'wrap',
          }}
        >
          <TextField
            placeholder="Search name, license or specialty"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
            sx={[filterFieldSx, { width: { xs: '100%', sm: 300, lg: 330 } }]}
            inputProps={{ 'aria-label': 'Search doctors' }}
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
            value={departmentId}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setPage(0);
            }}
            sx={[filterFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 168, lg: 170 } }]}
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
            sx={[filterFieldSx, { width: { xs: 'calc(50% - 5px)', sm: 150, lg: 152 } }]}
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
                sx={{
                  '& .MuiSwitch-switchBase.Mui-checked': { color: TEAL },
                  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: TEAL, opacity: 0.55 },
                }}
              />
            }
            label={<Typography component="span" sx={{ fontSize: '0.82rem', fontWeight: 500, color: '#334155' }}>Include archived</Typography>}
            sx={{ ml: 0.1, mr: 0 }}
          />
          {hasFilters && (
            <Button
              size="small"
              color="inherit"
              startIcon={<RotateCcw size={14} />}
              onClick={resetFilters}
              sx={{ ml: { sm: 'auto' }, color: '#51657B', fontWeight: 600, fontSize: '0.78rem', whiteSpace: 'nowrap' }}
            >
              Reset filters
            </Button>
          )}
        </Box>

        {query.isError ? (
          <Box sx={{ borderTop: '1px solid #EDF2F7' }}>
            <ErrorState title="Doctors could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
          </Box>
        ) : (
          <>
            {/* Desktop table */}
            <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: '1px solid #EDF2F7' }}>
              <TableContainer>
                <Table sx={{ tableLayout: 'fixed', width: '100%', minWidth: 760 }} aria-label="Doctors directory">
                  <TableHead>
                    <TableRow>
                      <TableCell sortDirection={sortBy === 'fullName' ? sortOrder : false} sx={{ ...headerCellSx, width: '24%' }}>
                        <TableSortLabel active={sortBy === 'fullName'} direction={sortBy === 'fullName' ? sortOrder : 'asc'} onClick={() => handleSort('fullName')} sx={sortLabelSx}>
                          Doctor
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sortDirection={sortBy === 'departmentName' ? sortOrder : false} sx={{ ...headerCellSx, width: '28%' }}>
                        <TableSortLabel
                          active={sortBy === 'departmentName'}
                          direction={sortBy === 'departmentName' ? sortOrder : 'asc'}
                          onClick={() => handleSort('departmentName')}
                          sx={sortLabelSx}
                        >
                          Department &amp; specialization
                        </TableSortLabel>
                      </TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '15%' }}>License</TableCell>
                      <TableCell sortDirection={sortBy === 'availabilityStatus' ? sortOrder : false} sx={{ ...headerCellSx, width: '17%' }}>
                        <TableSortLabel
                          active={sortBy === 'availabilityStatus'}
                          direction={sortBy === 'availabilityStatus' ? sortOrder : 'asc'}
                          onClick={() => handleSort('availabilityStatus')}
                          sx={sortLabelSx}
                        >
                          Availability
                        </TableSortLabel>
                      </TableCell>
                      <TableCell align="right" sx={{ ...headerCellSx, width: '16%', pr: { xs: '10px', lg: '14px' } }}>
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {query.isLoading ? (
                      <TableSkeletonRows rows={6} columns={5} />
                    ) : doctors.length === 0 ? (
                      <TableRow hover={false}>
                        <TableCell colSpan={5} sx={{ p: 0, border: 0 }}>
                          {emptyState}
                        </TableCell>
                      </TableRow>
                    ) : (
                      doctors.map((doctor) => (
                        <TableRow
                          key={doctor.id}
                          hover
                          sx={{
                            '&:last-of-type td': { borderBottom: 0 },
                            '&:hover': { backgroundColor: '#F8FBFC' },
                            transition: 'background-color 120ms ease',
                          }}
                        >
                          <TableCell sx={bodyCellSx}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                              <DoctorAvatar fullName={doctor.fullName} photoPath={doctor.photoPath} size={40} />
                              <Box sx={{ minWidth: 0 }}>
                                <Typography
                                  component={RouterLink}
                                  to={`/doctors/${doctor.id}`}
                                  sx={{
                                    display: 'block',
                                    fontFamily: FONT,
                                    fontWeight: 700,
                                    fontSize: '0.845rem',
                                    color: doctor.isArchived ? '#64748B' : NAVY,
                                    lineHeight: 1.35,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    '&:hover': { color: TEAL_DARK },
                                  }}
                                >
                                  {doctorName(doctor.fullName)}
                                </Typography>
                                <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.695rem', lineHeight: 1.45 }}>
                                  {doctor.doctorCode}
                                </Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.815rem', color: NAVY, lineHeight: 1.4 }}>
                              {doctor.departmentName}
                            </Typography>
                            <Typography sx={{ fontSize: '0.755rem', color: MUTED, lineHeight: 1.45, mt: '1px' }}>
                              {doctor.specialization}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography className="mono" noWrap sx={{ color: '#475569', fontSize: '0.735rem', letterSpacing: '-0.01em' }}>
                              {doctor.licenseNumber}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>{renderAvailabilityControl(doctor, true)}</TableCell>
                          <TableCell align="right" sx={{ ...bodyCellSx, whiteSpace: 'nowrap', pr: { xs: '8px', lg: '12px' } }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>{renderRowActions(doctor)}</Box>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Tablet / mobile card grid (below desktop breakpoint) */}
            <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: '1px solid #EDF2F7' }}>
              {query.isLoading ? (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Box
                      key={index}
                      sx={{
                        px: { xs: '16px', md: '20px' },
                        py: '15px',
                        borderBottom: '1px solid #EDF2F7',
                        borderRight: { md: index % 2 === 0 ? '1px solid #EDF2F7' : 'none' },
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                      }}
                    >
                      <Skeleton variant="circular" width={42} height={42} />
                      <Box sx={{ flex: 1 }}>
                        <Skeleton variant="text" width="55%" height={20} />
                        <Skeleton variant="text" width="35%" height={16} />
                      </Box>
                      <Skeleton variant="rounded" width={110} height={32} />
                    </Box>
                  ))}
                </Box>
              ) : doctors.length === 0 ? (
                emptyState
              ) : (
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' } }}>
                  {doctors.map((doctor, index) => (
                    <Box
                      key={doctor.id}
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
                        <DoctorAvatar fullName={doctor.fullName} photoPath={doctor.photoPath} size={42} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography
                            component={RouterLink}
                            to={`/doctors/${doctor.id}`}
                            sx={{
                              display: 'block',
                              fontFamily: FONT,
                              fontWeight: 700,
                              fontSize: '0.875rem',
                              color: doctor.isArchived ? '#64748B' : NAVY,
                              lineHeight: 1.35,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              '&:hover': { color: TEAL_DARK },
                            }}
                          >
                            {doctorName(doctor.fullName)}
                          </Typography>
                          <Typography variant="caption" className="mono" sx={{ color: MUTED, display: 'block', fontSize: '0.695rem', lineHeight: 1.45 }}>
                            {doctor.doctorCode}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0, flexShrink: 0 }}>{renderRowActions(doctor)}</Box>
                      </Box>
                      <Box sx={{ mt: '10px', pl: '53px', minWidth: 0 }}>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.805rem', color: NAVY, lineHeight: 1.4 }}>
                          {doctor.departmentName}
                        </Typography>
                        <Typography sx={{ fontSize: '0.755rem', color: MUTED, lineHeight: 1.45, mt: '1px' }}>{doctor.specialization}</Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', mt: '10px' }}>
                          <Typography className="mono" noWrap sx={{ color: '#475569', fontSize: '0.73rem', letterSpacing: '-0.01em' }}>
                            {doctor.licenseNumber}
                          </Typography>
                          <Box sx={{ flexShrink: 0 }}>{renderAvailabilityControl(doctor, true)}</Box>
                        </Box>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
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
                  py: '12px',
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
                  doctor{meta.total === 1 ? '' : 's'}
                </Typography>

                <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '10px', sm: '18px' }, flexWrap: 'wrap', ml: { sm: 'auto' } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                    <Typography component="label" htmlFor="doctors-rows-per-page" sx={{ color: MUTED, fontSize: '0.765rem', whiteSpace: 'nowrap' }}>
                      Rows per page
                    </Typography>
                    <TextField
                      id="doctors-rows-per-page"
                      select
                      size="small"
                      value={limit}
                      onChange={(event) => {
                        setLimit(Number(event.target.value));
                        setPage(0);
                      }}
                      inputProps={{ 'aria-label': 'Rows per page' }}
                      sx={{
                        width: 64,
                        '& .MuiOutlinedInput-root': {
                          height: 32,
                          borderRadius: '7px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: NAVY,
                          '& fieldset': { borderColor: '#DCE5ED' },
                          '&:hover fieldset': { borderColor: '#B7C9D8' },
                          '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
                        },
                        '& .MuiSelect-select': { py: '0 !important', pl: '9px !important', pr: '24px !important', height: 30, display: 'flex', alignItems: 'center' },
                        '& .MuiSelect-icon': { right: 4, fontSize: 17, color: '#64748B' },
                      }}
                    >
                      {[6, 10, 20, 50].map((option) => (
                        <MenuItem key={option} value={option} sx={{ fontSize: '0.8rem' }}>
                          {option}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }} role="navigation" aria-label="Doctors pagination">
                    <IconButton
                      size="small"
                      aria-label="Previous page"
                      disabled={page === 0}
                      onClick={() => setPage((current) => Math.max(0, current - 1))}
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '8px',
                        border: '1px solid #DCE5ED',
                        backgroundColor: '#FFFFFF',
                        color: NAVY,
                        '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' },
                        '&.Mui-disabled': { color: '#B6C2CF', borderColor: '#E8EEF4', backgroundColor: '#FAFCFD' },
                      }}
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
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: '8px',
                        border: '1px solid #DCE5ED',
                        backgroundColor: '#FFFFFF',
                        color: NAVY,
                        '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' },
                        '&.Mui-disabled': { color: '#B6C2CF', borderColor: '#E8EEF4', backgroundColor: '#FAFCFD' },
                      }}
                    >
                      <ChevronRight size={16} />
                    </IconButton>
                  </Box>
                </Box>
              </Box>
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
