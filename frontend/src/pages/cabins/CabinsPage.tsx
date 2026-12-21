import { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Skeleton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  ArrowRight,
  BedDouble,
  CheckCircle2,
  ClipboardPlus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState } from '../../components/common/States';
import { CabinFormDrawer } from '../../features/cabins/CabinFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { cabinsApi } from '../../services/clinical';
import type { Cabin } from '../../types';
import { cabinTypeLabel, formatDate } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';
import { statusTone, TONE_COLORS } from '../../utils/status';

const statusSummaryMeta = [
  { key: 'available' as const, label: 'Available', icon: CheckCircle2 },
  { key: 'occupied' as const, label: 'Occupied', icon: BedDouble },
  { key: 'maintenance' as const, label: 'Maintenance', icon: Wrench },
];

export default function CabinsPage() {
  useDocumentTitle('Cabins & beds');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') ?? '');
  const search = useDebouncedValue(searchInput, 300);
  const [floor, setFloor] = useState('');
  const [cabinType, setCabinType] = useState('');
  const [status, setStatus] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCabin, setEditingCabin] = useState<Cabin | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ cabin: Cabin; nextStatus: 'available' | 'maintenance' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Cabin | null>(null);

  const params = {
    search: search || undefined,
    floor: floor || undefined,
    cabinType: cabinType || undefined,
    status: status || undefined,
    page: 1,
    limit: 200,
    sortBy: 'cabinNumber',
    sortOrder: 'asc',
  };

  const query = useQuery({
    queryKey: ['cabins', params],
    queryFn: () => cabinsApi.list(params),
    placeholderData: keepPreviousData,
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: 'available' | 'maintenance' }) => cabinsApi.changeStatus(id, nextStatus),
    onSuccess: async (cabin) => {
      await queryClient.invalidateQueries();
      toast.success(
        cabin.status === 'available'
          ? `Cabin ${cabin.cabinNumber} is available for admission again.`
          : `Cabin ${cabin.cabinNumber} was marked for maintenance.`,
      );
      setStatusTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setStatusTarget(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => cabinsApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(`Cabin ${deleteTarget?.cabinNumber ?? ''} was removed.`);
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  // The summary is unfiltered hospital-wide occupancy, so keep the last known summary when filters change.
  const fallbackQuery = useQuery({
    queryKey: ['cabins', 'summary'],
    queryFn: () => cabinsApi.list({ page: 1, limit: 200, sortBy: 'cabinNumber', sortOrder: 'asc' }),
    staleTime: 30_000,
  });
  const summary = fallbackQuery.data?.meta.summary ?? query.data?.meta.summary;

  const cabins = query.data?.data ?? [];
  const floorGroups = useMemo(() => {
    const map = new Map<number, Cabin[]>();
    for (const cabin of cabins) {
      const list = map.get(cabin.floor) ?? [];
      list.push(cabin);
      map.set(cabin.floor, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a - b);
  }, [cabins]);

  const hasFilters = Boolean(searchInput || floor || cabinType || status);

  const resetFilters = () => {
    setSearchInput('');
    setFloor('');
    setCabinType('');
    setStatus('');
  };

  const openCreate = () => {
    setEditingCabin(null);
    setDrawerOpen(true);
  };

  const occupancyRate = summary?.occupancyRate ?? 0;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Inpatient capacity"
        title="Cabins & beds"
        subtitle="A live floor-by-floor view of every cabin. Admit patients into available rooms, take rooms out of service for maintenance and protect cabins with admission history."
        actions={
          <>
            <Button component={RouterLink} to="/admissions?new=1" variant="outlined" startIcon={<ClipboardPlus size={15} />}>
              Admit patient
            </Button>
            <Button variant="contained" startIcon={<Plus size={16} />} onClick={openCreate}>
              Add cabin
            </Button>
          </>
        }
      />

      {/* Occupancy overview */}
      <Card sx={{ p: { xs: 2.25, md: 2.75 }, mb: 2.25 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '300px minmax(0, 1fr)' }, gap: { xs: 2.5, lg: 3.5 }, alignItems: 'center' }}>
          <Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.65rem', display: 'block', mb: 0.75 }}>
              Current occupancy
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
              <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '2.25rem', lineHeight: 1, letterSpacing: '-0.03em' }}>
                {occupancyRate}%
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {summary?.occupied ?? 0} of {summary?.total ?? 0} cabins occupied
              </Typography>
            </Box>
            <LinearProgress variant="determinate" value={Math.min(100, occupancyRate)} sx={{ mt: 1.35, '& .MuiLinearProgress-bar': { backgroundColor: '#16324F' } }} />
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.9 }}>
              {summary?.maintenance ?? 0} cabin{(summary?.maintenance ?? 0) === 1 ? '' : 's'} temporarily out of service for maintenance.
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            {statusSummaryMeta.map(({ key, label, icon: Icon }, index) => {
              const tone = TONE_COLORS[statusTone(key)];
              return (
                <Box key={key} sx={{ px: { xs: 1.25, sm: 2.25 }, pl: { xs: index === 0 ? 0 : 1.25, sm: index === 0 ? 0 : 2.25 }, borderLeft: index === 0 ? 'none' : '1px solid', borderColor: 'divider' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.7, color: 'text.secondary', mb: 0.9 }}>
                    <Icon size={14} style={{ color: tone.dot }} />
                    <Typography variant="caption" sx={{ fontWeight: 600, fontSize: '0.74rem' }}>
                      {label}
                    </Typography>
                  </Box>
                  <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.65rem', lineHeight: 1.1, letterSpacing: '-0.02em', color: 'text.primary' }}>
                    {summary?.[key] ?? 0}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.35 }}>
                    {key === 'available' ? 'Ready for admission' : key === 'occupied' ? 'Patients in residence' : 'Out of service'}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        </Box>
        {summary && summary.byType.length > 0 && summary.total > 0 && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', mt: 2.25, pt: 1.75, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              By cabin type
            </Typography>
            {summary.byType.map((row) => (
              <Box key={row.cabinType} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, px: 1.1, py: 0.55, borderRadius: '8px', backgroundColor: '#F8FAFC', border: '1px solid', borderColor: 'divider' }}>
                <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', fontSize: '0.75rem' }}>
                  {cabinTypeLabel(row.cabinType)}
                </Typography>
                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', fontSize: '0.73rem' }}>
                  {row.available} of {row.total} available · {row.occupied} occupied
                </Typography>
              </Box>
            ))}
          </Box>
        )}
      </Card>

      <Card sx={{ p: 1.75, mb: 2.25, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search cabin number or notes"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          sx={{ width: { xs: '100%', sm: 270 } }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={15} style={{ color: '#64748B' }} />
              </InputAdornment>
            ),
            endAdornment: searchInput ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Clear search" onClick={() => setSearchInput('')}>
                  <X size={14} />
                </IconButton>
              </InputAdornment>
            ) : undefined,
          }}
        />
        <TextField select value={floor} onChange={(event) => setFloor(event.target.value)} sx={{ width: { xs: 'calc(50% - 8px)', sm: 140 } }} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Filter by floor' }}>
          <MenuItem value="">All floors</MenuItem>
          {(summary?.floors ?? []).map((floorNumber) => (
            <MenuItem key={floorNumber} value={String(floorNumber)}>
              Floor {floorNumber}
            </MenuItem>
          ))}
        </TextField>
        <TextField select value={cabinType} onChange={(event) => setCabinType(event.target.value)} sx={{ width: { xs: 'calc(50% - 8px)', sm: 150 } }} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Filter by cabin type' }}>
          <MenuItem value="">All types</MenuItem>
          <MenuItem value="general">General</MenuItem>
          <MenuItem value="vip">VIP</MenuItem>
          <MenuItem value="icu">ICU</MenuItem>
        </TextField>
        <TextField select value={status} onChange={(event) => setStatus(event.target.value)} sx={{ width: { xs: 'calc(50% - 8px)', sm: 155 } }} SelectProps={{ displayEmpty: true }} inputProps={{ 'aria-label': 'Filter by cabin status' }}>
          <MenuItem value="">Any status</MenuItem>
          <MenuItem value="available">Available</MenuItem>
          <MenuItem value="occupied">Occupied</MenuItem>
          <MenuItem value="maintenance">Maintenance</MenuItem>
        </TextField>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, ml: { sm: 'auto' } }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500, whiteSpace: 'nowrap' }}>
            {query.data ? `${cabins.length} shown` : 'Loading…'}
          </Typography>
          {hasFilters && (
            <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ color: 'text.secondary' }}>
              Reset
            </Button>
          )}
        </Box>
      </Card>

      {query.isError ? (
        <Card>
          <ErrorState title="Cabins could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      ) : query.isLoading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
          {[1, 2].map((group) => (
            <Box key={group}>
              <Skeleton variant="text" width={140} height={24} sx={{ mb: 1 }} />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }, gap: 2 }}>
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={index} variant="rounded" height={188} />
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      ) : cabins.length === 0 ? (
        <Card>
          <EmptyState
            icon={BedDouble}
            title={hasFilters ? 'No cabins match these filters' : 'No cabins configured yet'}
            description={hasFilters ? 'Try clearing the search or selecting a different floor, type or status.' : 'Add your first cabin so patients can be admitted and cabin charges calculated.'}
            action={
              hasFilters ? (
                <Button variant="outlined" onClick={resetFilters}>Clear filters</Button>
              ) : (
                <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate}>Add cabin</Button>
              )
            }
          />
        </Card>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.75 }}>
          {floorGroups.map(([floorNumber, floorCabins]) => {
            const availableOnFloor = floorCabins.filter((cabin) => cabin.status === 'available').length;
            return (
              <Box component="section" key={floorNumber} aria-label={`Floor ${floorNumber} cabins`}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 1.4 }}>
                  <Typography variant="h6" component="h2" sx={{ fontSize: '0.9375rem', whiteSpace: 'nowrap' }}>
                    Floor {floorNumber}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                    {floorCabins.length} cabin{floorCabins.length === 1 ? '' : 's'} · {availableOnFloor} available
                  </Typography>
                  <Box sx={{ flex: 1, height: '1px', backgroundColor: 'divider' }} />
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
                  {floorCabins.map((cabin) => {
                    const tone = TONE_COLORS[statusTone(cabin.status)];
                    const isOccupied = cabin.status === 'occupied';
                    const canDelete = !isOccupied && cabin.admissionCount === 0;
                    return (
                      <Card
                        key={cabin.id}
                        sx={{
                          position: 'relative',
                          display: 'flex',
                          flexDirection: 'column',
                          p: 2.2,
                          pl: 2.4,
                          borderLeft: `4px solid ${tone.dot}`,
                          transition: 'border-color 160ms ease, box-shadow 160ms ease',
                          '&:hover': { boxShadow: '0 8px 20px rgba(16, 24, 40, 0.07)' },
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                          <Box>
                            <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.1rem', letterSpacing: '-0.015em', lineHeight: 1.2 }}>
                              {cabin.cabinNumber}
                            </Typography>
                            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.35, fontWeight: 600 }}>
                              {cabinTypeLabel(cabin.cabinType)} · <span className="mono">{formatMoney(cabin.dailyRate)}</span> / day
                            </Typography>
                          </Box>
                          <StatusChip status={cabin.status} size="small" />
                        </Box>

                        <Box sx={{ flex: 1, py: 1.5, minHeight: 58 }}>
                          {isOccupied ? (
                            <>
                              <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.4 }}>
                                {cabin.occupantName ?? 'Patient admitted'}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
                                <span className="mono">{cabin.activeAdmissionCode ?? 'Active stay'}</span>
                                {cabin.occupiedSince ? ` · since ${formatDate(cabin.occupiedSince, 'd MMM yyyy')}` : ''}
                              </Typography>
                            </>
                          ) : cabin.status === 'maintenance' ? (
                            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.5 }}>
                              {cabin.notes || 'Temporarily out of service for maintenance.'}
                            </Typography>
                          ) : (
                            <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.5 }}>
                              {cabin.notes || 'Ready for patient allocation.'}
                            </Typography>
                          )}
                        </Box>

                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, pt: 1.4, borderTop: '1px solid', borderColor: 'divider' }}>
                          {isOccupied ? (
                            <Button
                              component={RouterLink}
                              to={`/admissions?status=admitted&search=${encodeURIComponent(cabin.activeAdmissionCode ?? '')}`}
                              size="small"
                              variant="outlined"
                              endIcon={<ArrowRight size={13} />}
                              sx={{ minHeight: 30, fontSize: '0.75rem' }}
                            >
                              View stay
                            </Button>
                          ) : cabin.status === 'available' ? (
                            <Button
                              component={RouterLink}
                              to={`/admissions?new=1&cabinId=${cabin.id}`}
                              size="small"
                              variant="outlined"
                              startIcon={<ClipboardPlus size={13} />}
                              sx={{ minHeight: 30, fontSize: '0.75rem' }}
                            >
                              Admit patient
                            </Button>
                          ) : (
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<CheckCircle2 size={13} />}
                              onClick={() => setStatusTarget({ cabin, nextStatus: 'available' })}
                              sx={{ minHeight: 30, fontSize: '0.75rem' }}
                            >
                              Mark available
                            </Button>
                          )}

                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.1 }}>
                            <Tooltip title={isOccupied ? 'Discharge the patient before editing this cabin' : 'Edit cabin'} arrow>
                              <span>
                                <IconButton
                                  size="small"
                                  aria-label={`Edit cabin ${cabin.cabinNumber}`}
                                  disabled={isOccupied}
                                  onClick={() => {
                                    setEditingCabin(cabin);
                                    setDrawerOpen(true);
                                  }}
                                >
                                  <Pencil size={15} />
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title={isOccupied ? 'Occupied cabins cannot change status' : cabin.status === 'maintenance' ? 'Mark available' : 'Mark for maintenance'} arrow>
                              <span>
                                <IconButton
                                  size="small"
                                  aria-label={`${cabin.status === 'maintenance' ? 'Mark available' : 'Mark for maintenance'}: ${cabin.cabinNumber}`}
                                  disabled={isOccupied}
                                  onClick={() => setStatusTarget({ cabin, nextStatus: cabin.status === 'maintenance' ? 'available' : 'maintenance' })}
                                >
                                  {cabin.status === 'maintenance' ? <CheckCircle2 size={15.5} /> : <Wrench size={15} />}
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip
                              title={
                                isOccupied
                                  ? 'Occupied cabins cannot be deleted'
                                  : cabin.admissionCount > 0
                                    ? `Preserved for ${cabin.admissionCount} admission record${cabin.admissionCount === 1 ? '' : 's'} — use maintenance instead`
                                    : 'Delete cabin'
                              }
                              arrow
                            >
                              <span>
                                <IconButton size="small" aria-label={`Delete cabin ${cabin.cabinNumber}`} disabled={!canDelete} onClick={() => setDeleteTarget(cabin)}>
                                  <Trash2 size={15} />
                                </IconButton>
                              </span>
                            </Tooltip>
                          </Box>
                        </Box>
                      </Card>
                    );
                  })}
                </Box>
              </Box>
            );
          })}
        </Box>
      )}

      <CabinFormDrawer
        open={drawerOpen}
        cabin={editingCabin}
        defaultFloor={floor ? Number(floor) : undefined}
        onClose={() => setDrawerOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget?.nextStatus === 'maintenance'
            ? `Mark ${statusTarget?.cabin.cabinNumber} for maintenance?`
            : `Make ${statusTarget?.cabin.cabinNumber} available?`
        }
        description={
          statusTarget?.nextStatus === 'maintenance'
            ? 'Maintenance cabins cannot be allocated to new admissions. Existing admission history and billing records are unaffected.'
            : 'The cabin will immediately become available for new admissions.'
        }
        confirmLabel={statusTarget?.nextStatus === 'maintenance' ? 'Mark maintenance' : 'Mark available'}
        destructive={statusTarget?.nextStatus === 'maintenance'}
        loading={statusMutation.isPending}
        onConfirm={() => statusTarget && statusMutation.mutate({ id: statusTarget.cabin.id, nextStatus: statusTarget.nextStatus })}
        onClose={() => setStatusTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete cabin ${deleteTarget?.cabinNumber ?? ''}?`}
        description="This permanently removes a cabin that has never had an admission. Cabins with admission history are protected from deletion to preserve clinical and billing records."
        confirmLabel="Delete cabin"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
