import { useEffect, useMemo, useState } from 'react';
import {
  Box,
  Button,
  Card,
  Divider,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Skeleton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  BedDouble,
  BedSingle,
  CheckCircle2,
  Eye,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserRound,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState } from '../../components/common/States';
import { CabinFormDrawer } from '../../features/cabins/CabinFormDrawer';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { cabinsApi } from '../../services/clinical';
import type { Cabin, CabinStatus } from '../../types';
import { cabinTypeLabel } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { getErrorMessage } from '../../utils/errors';
import { statusLabel, TONE_COLORS } from '../../utils/status';

/* ------------------------------------------------------------------ */
/* Cabins & beds design tokens — shared with the redesigned Dashboard, */
/* Analytics, Appointments, Doctors and Patients pages.                */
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

const outlineButtonSx = {
  height: 44,
  px: '18px',
  borderRadius: '9px',
  borderColor: '#0F9388',
  borderWidth: '1px',
  color: '#0B746C',
  backgroundColor: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  '& .MuiButton-startIcon': { mr: 0.9 },
  '&:hover': { borderColor: '#0B7A70', borderWidth: '1px', backgroundColor: '#F1FAF8' },
} as const;

/** Green (available), blue (occupied) and amber (maintenance) status tokens. */
const CABIN_TONES: Record<CabinStatus, { color: string; bg: string; border: string; dot: string }> = {
  available: TONE_COLORS.success,
  occupied: TONE_COLORS.info,
  maintenance: TONE_COLORS.warning,
};

const CABIN_ICON_COLOR: Record<CabinStatus, string> = {
  available: '#0E9388',
  occupied: '#2563EB',
  maintenance: '#D97706',
};

const CABIN_ICON_BG: Record<CabinStatus, string> = {
  available: '#E7F6F0',
  occupied: '#EAF2FF',
  maintenance: '#FFF4E1',
};

const toolbarFieldSx = {
  '& .MuiOutlinedInput-root': {
    height: 40,
    borderRadius: '9px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.82rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '11px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 38, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '12px !important', pr: '34px !important', display: 'flex', alignItems: 'center', height: 38 },
  '& .MuiSelect-icon': { right: 8, color: '#475569' },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '3px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const cardActionSx = {
  flex: 1,
  minWidth: 0,
  height: 36,
  px: '10px',
  borderRadius: '8px',
  borderColor: '#0F9388',
  color: '#0B746C',
  backgroundColor: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.79rem',
  boxShadow: 'none',
  whiteSpace: 'nowrap',
  '& .MuiButton-startIcon': { mr: '6px' },
  '&:hover': { borderColor: '#0B7A70', backgroundColor: '#F1FAF8' },
} as const;

const cardIconBtnSx = {
  width: 36,
  height: 36,
  borderRadius: '8px',
  border: '1px solid #D6E1EA',
  backgroundColor: '#FFFFFF',
  color: '#51657B',
  flexShrink: 0,
  '&:hover': { borderColor: '#0F9388', backgroundColor: '#F4FBFA', color: TEAL_DARK },
  '& svg': { width: 15.5, height: 15.5 },
} as const;

const menuItemSx = {
  fontSize: '0.8rem',
  fontWeight: 600,
  color: '#334155',
  gap: '9px',
  '& svg': { flexShrink: 0, color: '#64748B' },
  '&.Mui-disabled': { opacity: 0.5 },
} as const;

function formatDailyRate(value: string): string {
  return `${formatMoney(value).replace(/\.00$/, '')}/day`;
}

interface CabinKpiProps {
  label: string;
  value: number;
  icon: LucideIcon;
  color: string;
}

function CabinKpi({ label, value, icon: Icon, color }: CabinKpiProps) {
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

function CabinStatusPill({ status }: { status: CabinStatus }) {
  const tone = CABIN_TONES[status];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '5px',
        height: 26,
        px: '9px',
        borderRadius: '6px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.75rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        flexShrink: 0,
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 5.5, height: 5.5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

export default function CabinsPage() {
  useDocumentTitle('Cabins & beds');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const paramSearch = searchParams.get('search') ?? '';

  const [searchInput, setSearchInput] = useState(paramSearch);
  const [floor, setFloor] = useState('');
  const [floorInitialized, setFloorInitialized] = useState(false);
  const [cabinType, setCabinType] = useState('');
  const [status, setStatus] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCabin, setEditingCabin] = useState<Cabin | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ cabin: Cabin; nextStatus: 'available' | 'maintenance' } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Cabin | null>(null);
  const [menuState, setMenuState] = useState<{ anchorEl: HTMLElement; cabin: Cabin } | null>(null);

  // Global search navigates to /cabins?search=… even while this page is mounted.
  // Searching shows all floors so the matching cabin is never hidden behind a floor tab.
  useEffect(() => {
    setSearchInput(paramSearch);
    if (paramSearch) {
      setFloor('');
      setFloorInitialized(true);
    }
  }, [paramSearch]);

  const search = useDebouncedValue(searchInput, 300);

  // Lightweight unfiltered query for the hospital-wide KPI summary and dynamic floor list.
  const fallbackQuery = useQuery({
    queryKey: ['cabins', 'summary'],
    queryFn: () => cabinsApi.list({ page: 1, limit: 1, sortBy: 'cabinNumber', sortOrder: 'asc' }),
    staleTime: 30_000,
  });

  // Default to the first floor present in the database (one floor at a time), unless a deep-link search is active.
  useEffect(() => {
    if (floorInitialized) return;
    if (paramSearch) {
      setFloor('');
      setFloorInitialized(true);
      return;
    }
    if (fallbackQuery.isSuccess) {
      const firstFloor = fallbackQuery.data?.meta.summary.floors?.[0];
      setFloor(firstFloor !== undefined ? String(firstFloor) : '');
      setFloorInitialized(true);
    } else if (fallbackQuery.isError) {
      setFloorInitialized(true);
    }
  }, [floorInitialized, paramSearch, fallbackQuery.isSuccess, fallbackQuery.isError, fallbackQuery.data]);

  const effectiveFloor = floorInitialized ? floor : '';

  const params = {
    search: search || undefined,
    floor: effectiveFloor || undefined,
    cabinType: cabinType || undefined,
    status: status || undefined,
    page: 1,
    limit: 500,
    sortBy: 'cabinNumber',
    sortOrder: 'asc',
  };

  const query = useQuery({
    queryKey: ['cabins', params],
    queryFn: () => cabinsApi.list(params),
    enabled: floorInitialized || Boolean(paramSearch) || fallbackQuery.isError,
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
    mutationFn: (cabin: Cabin) => cabinsApi.remove(cabin.id),
    onSuccess: async (_data, cabin) => {
      // If the deleted cabin was the last one on the selected floor, return to All floors
      // so the now-empty floor tab disappears with it.
      if (effectiveFloor === String(cabin.floor) && cabins.filter((item) => item.floor === cabin.floor).length <= 1) {
        setFloor('');
      }
      await queryClient.invalidateQueries();
      toast.success(`Cabin ${cabin.cabinNumber} was removed.`);
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  const summary = fallbackQuery.data?.meta.summary ?? query.data?.meta.summary;
  const cabins = query.data?.data ?? [];
  const floors = useMemo(() => {
    const set = new Set<number>(summary?.floors ?? []);
    if (effectiveFloor !== '') set.add(Number(effectiveFloor));
    return Array.from(set).sort((a, b) => a - b);
  }, [summary?.floors, effectiveFloor]);

  const waitingForFloor = !floorInitialized && !paramSearch && !fallbackQuery.isError;
  const boardLoading = query.isPending || waitingForFloor;
  const hasFilters = Boolean(searchInput || cabinType || status);
  const availableShown = cabins.filter((cabin) => cabin.status === 'available').length;
  const floorLabel = effectiveFloor ? `Floor ${effectiveFloor}` : 'All floors';
  const boardSummary = query.data
    ? `${floorLabel}: ${cabins.length} cabin${cabins.length === 1 ? '' : 's'} · ${availableShown} available`
    : floorLabel;

  const tabs = [{ value: '', label: 'All floors' }, ...floors.map((floorNumber) => ({ value: String(floorNumber), label: `Floor ${floorNumber}` }))];

  const resetFilters = () => {
    setSearchInput('');
    setCabinType('');
    setStatus('');
  };

  const selectFloor = (value: string) => {
    setFloor(value);
    setFloorInitialized(true);
  };

  const openCreate = () => {
    setEditingCabin(null);
    setDrawerOpen(true);
  };

  const openEdit = (cabin: Cabin) => {
    setEditingCabin(cabin);
    setDrawerOpen(true);
  };

  const closeMenu = () => setMenuState(null);
  const menuCabin = menuState?.cabin ?? null;

  const renderCabinCard = (cabin: Cabin) => {
    const tone = CABIN_TONES[cabin.status];
    const isOccupied = cabin.status === 'occupied';
    const menuOpen = menuState?.cabin.id === cabin.id;
    return (
      <Card
        key={cabin.id}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          p: { xs: '14px 14px 13px', sm: '16px 16px 14px' },
          borderRadius: '12px',
          border: '1px solid #E2EAF1',
          backgroundColor: '#FFFFFF',
          boxShadow: '0 1px 2px rgba(16, 38, 60, 0.025), 0 6px 16px rgba(16, 38, 60, 0.035)',
          transition: 'box-shadow 150ms ease, border-color 150ms ease',
          '&:hover': { borderColor: '#CBDCE8', boxShadow: '0 2px 4px rgba(16, 38, 60, 0.04), 0 10px 24px rgba(16, 38, 60, 0.06)' },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: '11px' }}>
          <Box
            aria-hidden
            sx={{
              width: 42,
              height: 42,
              borderRadius: '10px',
              backgroundColor: CABIN_ICON_BG[cabin.status],
              color: CABIN_ICON_COLOR[cabin.status],
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              '& svg': { width: 21, height: 21 },
            }}
          >
            <BedSingle strokeWidth={2} />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              component="h3"
              sx={{
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: '1.02rem',
                letterSpacing: '-0.02em',
                color: NAVY,
                lineHeight: 1.25,
              }}
            >
              {cabin.cabinNumber}
            </Typography>
            <Typography sx={{ fontSize: '0.805rem', color: '#475569', lineHeight: 1.4, mt: '2px' }}>
              {cabinTypeLabel(cabin.cabinType)}
            </Typography>
            {cabin.dailyRate && (
              <Typography sx={{ fontSize: '0.805rem', color: '#475569', lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
                {formatDailyRate(cabin.dailyRate)}
              </Typography>
            )}
          </Box>
          <CabinStatusPill status={cabin.status} />
        </Box>

        <Box sx={{ flex: 1, minHeight: 46, pt: '12px', display: 'flex', alignItems: 'center', gap: '7px' }}>
          {isOccupied && (
            <>
              <UserRound size={15} strokeWidth={2} style={{ color: '#475569', flexShrink: 0 }} />
              <Typography
                sx={{
                  fontFamily: FONT,
                  fontWeight: 600,
                  fontSize: '0.835rem',
                  color: '#1E293B',
                  lineHeight: 1.35,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {cabin.occupantName ?? 'Patient admitted'}
              </Typography>
            </>
          )}
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', pt: '4px' }}>
          {cabin.status === 'occupied' ? (
            <Button
              component={RouterLink}
              to={`/admissions?status=admitted&search=${encodeURIComponent(cabin.activeAdmissionCode ?? '')}`}
              size="small"
              variant="outlined"
              startIcon={<Eye size={15} />}
              sx={cardActionSx}
            >
              View stay
            </Button>
          ) : cabin.status === 'available' ? (
            <Button
              component={RouterLink}
              to={`/admissions?new=1&cabinId=${cabin.id}`}
              size="small"
              variant="outlined"
              startIcon={<BedDouble size={15} />}
              sx={cardActionSx}
            >
              Admit patient
            </Button>
          ) : (
            <Button
              size="small"
              variant="outlined"
              startIcon={<CheckCircle2 size={15} />}
              onClick={() => setStatusTarget({ cabin, nextStatus: 'available' })}
              sx={cardActionSx}
            >
              Mark available
            </Button>
          )}

          {cabin.status === 'available' && (
            <Tooltip title="Edit cabin" arrow>
              <IconButton
                size="small"
                aria-label={`Edit cabin ${cabin.cabinNumber}`}
                onClick={() => openEdit(cabin)}
                sx={cardIconBtnSx}
              >
                <Pencil size={15} />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title="More actions" arrow>
            <IconButton
              size="small"
              aria-label={`More actions for cabin ${cabin.cabinNumber}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={(event) => setMenuState({ anchorEl: event.currentTarget, cabin })}
              sx={cardIconBtnSx}
            >
              <MoreVertical size={16} />
            </IconButton>
          </Tooltip>
        </Box>
      </Card>
    );
  };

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
            Cabins &amp; beds
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.94rem' }, mt: '8px', lineHeight: 1.5 }}>
            Manage room availability and patient stays.
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <Button component={RouterLink} to="/admissions?new=1" variant="outlined" startIcon={<BedDouble size={17} />} sx={outlineButtonSx}>
            Admit patient
          </Button>
          <Button variant="contained" disableElevation startIcon={<Plus size={17} />} onClick={openCreate} sx={solidButtonSx}>
            Add cabin
          </Button>
        </Box>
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
        <CabinKpi label="Total cabins" value={summary?.total ?? 0} icon={BedDouble} color={TEAL} />
        <CabinKpi label="Available" value={summary?.available ?? 0} icon={BedSingle} color="#0C9A8D" />
        <CabinKpi label="Occupied" value={summary?.occupied ?? 0} icon={BedDouble} color="#2563EB" />
        <CabinKpi label="Maintenance" value={summary?.maintenance ?? 0} icon={Wrench} color="#D97706" />
      </Box>

      {/* Cabin board */}
      <Card sx={{ ...cardSx, p: { xs: '16px', sm: '20px 22px 22px' } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px 18px', flexWrap: 'wrap', mb: { xs: '12px', sm: '14px' } }}>
          <Typography
            component="h2"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.16rem', sm: '1.32rem' },
              letterSpacing: '-0.025em',
              color: NAVY,
              lineHeight: 1.25,
            }}
          >
            Cabin board
          </Typography>
          <Typography sx={{ color: '#475569', fontSize: { xs: '0.77rem', sm: '0.805rem' }, fontWeight: 500 }} aria-live="polite">
            {boardSummary}
          </Typography>
        </Box>

        {/* Floor tabs + board filters */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', mb: { xs: '14px', sm: '16px' } }}>
          <Box
            role="tablist"
            aria-label="Select floor"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              p: '3px',
              border: '1px solid #D6E1EA',
              borderRadius: '10px',
              backgroundColor: '#FFFFFF',
              maxWidth: '100%',
              overflowX: 'auto',
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' },
            }}
          >
            {tabs.map((tab, index) => {
              const active = effectiveFloor === tab.value;
              const previousActive = index > 0 && effectiveFloor === tabs[index - 1].value;
              return (
                <Box key={tab.value || 'all'} component="span" sx={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
                  {index > 0 && !active && !previousActive && (
                    <Box component="span" aria-hidden sx={{ width: '1px', height: 18, backgroundColor: '#E2EAF1', mx: '2px' }} />
                  )}
                  <Button
                    role="tab"
                    aria-selected={active}
                    disableElevation
                    onClick={() => selectFloor(tab.value)}
                    sx={{
                      minWidth: 0,
                      height: 34,
                      px: { xs: '11px', sm: '13px' },
                      borderRadius: '7px',
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.79rem',
                      color: active ? '#FFFFFF' : '#475569',
                      backgroundColor: active ? '#0E9187' : 'transparent',
                      boxShadow: active ? '0 2px 6px rgba(14, 145, 135, 0.28)' : 'none',
                      whiteSpace: 'nowrap',
                      '&:hover': { backgroundColor: active ? '#0B7A70' : '#F1F5F9' },
                      [compactDesktop]: { height: 32, px: '10px', fontSize: '0.75rem' },
                    }}
                  >
                    {tab.label}
                  </Button>
                </Box>
              );
            })}
          </Box>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              flexWrap: 'wrap',
              ml: { sm: 'auto' },
              width: { xs: '100%', sm: 'auto' },
              flex: { xs: '1 1 100%', sm: '1 1 auto' },
              justifyContent: { sm: 'flex-end' },
            }}
          >
            <TextField
              placeholder="Search cabin or notes"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              sx={[
                toolbarFieldSx,
                { width: { xs: '100%', sm: 220, lg: 232 }, [compactDesktop]: { width: 196 } },
              ]}
              inputProps={{ 'aria-label': 'Search cabins' }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search size={16} />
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
            <TextField
              select
              value={cabinType}
              onChange={(event) => setCabinType(event.target.value)}
              sx={[
                toolbarFieldSx,
                { width: { xs: 'calc(50% - 5px)', sm: 136, lg: 142 }, [compactDesktop]: { width: 128 } },
              ]}
              SelectProps={{ displayEmpty: true }}
              inputProps={{ 'aria-label': 'Filter by cabin type' }}
            >
              <MenuItem value="">All types</MenuItem>
              <MenuItem value="general">General</MenuItem>
              <MenuItem value="vip">VIP</MenuItem>
              <MenuItem value="icu">ICU</MenuItem>
            </TextField>
            <TextField
              select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              sx={[
                toolbarFieldSx,
                { width: { xs: 'calc(50% - 5px)', sm: 136, lg: 142 }, [compactDesktop]: { width: 128 } },
              ]}
              SelectProps={{ displayEmpty: true }}
              inputProps={{ 'aria-label': 'Filter by cabin status' }}
            >
              <MenuItem value="">Any status</MenuItem>
              <MenuItem value="available">Available</MenuItem>
              <MenuItem value="occupied">Occupied</MenuItem>
              <MenuItem value="maintenance">Maintenance</MenuItem>
            </TextField>
            {hasFilters && (
              <Button
                size="small"
                color="inherit"
                startIcon={<RotateCcw size={14} />}
                onClick={resetFilters}
                sx={{ color: '#51657B', fontWeight: 600, fontSize: '0.78rem', whiteSpace: 'nowrap', px: '8px' }}
              >
                Reset
              </Button>
            )}
          </Box>
        </Box>

        {query.isError ? (
          <ErrorState title="Cabins could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : boardLoading ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: '14px' }}>
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} variant="rounded" height={178} sx={{ borderRadius: '12px' }} />
            ))}
          </Box>
        ) : cabins.length === 0 ? (
          <EmptyState
            icon={BedDouble}
            title={hasFilters ? 'No cabins match these filters' : 'No cabins configured yet'}
            description={
              hasFilters
                ? 'Try clearing the search or selecting a different floor, type or status.'
                : 'Add your first cabin so patients can be admitted and cabin charges calculated.'
            }
            action={
              hasFilters ? (
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Button variant="outlined" onClick={resetFilters}>
                    Clear filters
                  </Button>
                  {effectiveFloor !== '' && (
                    <Button variant="outlined" onClick={() => selectFloor('')}>
                      View all floors
                    </Button>
                  )}
                </Box>
              ) : effectiveFloor !== '' ? (
                <Button variant="outlined" onClick={() => selectFloor('')}>
                  View all floors
                </Button>
              ) : (
                <Button variant="contained" startIcon={<Plus size={15} />} onClick={openCreate} sx={{ ...solidButtonSx, height: 38 }}>
                  Add cabin
                </Button>
              )
            }
          />
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' },
              gap: { xs: '12px', sm: '14px' },
            }}
          >
            {cabins.map(renderCabinCard)}
          </Box>
        )}
      </Card>

      {/* Contextual overflow menu for each cabin card */}
      <Menu
        anchorEl={menuState?.anchorEl ?? null}
        open={Boolean(menuState)}
        onClose={closeMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': menuCabin ? `Actions for cabin ${menuCabin.cabinNumber}` : 'Cabin actions' }}
        PaperProps={{
          sx: {
            mt: '4px',
            minWidth: 206,
            maxWidth: 262,
            borderRadius: '10px',
            border: `1px solid ${BORDER}`,
            boxShadow: '0 10px 30px rgba(16, 38, 60, 0.14)',
          },
        }}
      >
        {menuCabin && [
          ...(menuCabin.status === 'occupied'
            ? [
                <Box key="occupied-note" sx={{ px: '14px', pt: '10px', pb: '6px' }}>
                  <Typography sx={{ fontSize: '0.69rem', color: MUTED, lineHeight: 1.45 }}>
                    Discharge the patient before editing, marking maintenance or deleting this cabin.
                  </Typography>
                </Box>,
              ]
            : []),
          ...(menuCabin.status === 'available'
            ? [
                <MenuItem
                  key="maintenance"
                  aria-label={`Mark for maintenance: ${menuCabin.cabinNumber}`}
                  onClick={() => {
                    const target = menuCabin;
                    closeMenu();
                    setStatusTarget({ cabin: target, nextStatus: 'maintenance' });
                  }}
                  sx={menuItemSx}
                >
                  <Wrench size={15} /> Mark for maintenance
                </MenuItem>,
              ]
            : []),
          ...(menuCabin.status === 'maintenance'
            ? [
                <MenuItem
                  key="edit"
                  aria-label={`Edit cabin ${menuCabin.cabinNumber}`}
                  onClick={() => {
                    const target = menuCabin;
                    closeMenu();
                    openEdit(target);
                  }}
                  sx={menuItemSx}
                >
                  <Pencil size={15} /> Edit cabin
                </MenuItem>,
              ]
            : []),
          ...(menuCabin.status === 'occupied'
            ? [
                <MenuItem key="edit" disabled aria-label={`Edit cabin ${menuCabin.cabinNumber}`} sx={menuItemSx}>
                  <Pencil size={15} /> Edit cabin
                </MenuItem>,
                <MenuItem key="maintenance" disabled aria-label={`Mark for maintenance: ${menuCabin.cabinNumber}`} sx={menuItemSx}>
                  <Wrench size={15} /> Mark for maintenance
                </MenuItem>,
              ]
            : []),
          <Divider key="divider" sx={{ my: '4px' }} />,
          <MenuItem
            key="delete"
            aria-label={`Delete cabin ${menuCabin.cabinNumber}`}
            disabled={menuCabin.status === 'occupied' || menuCabin.admissionCount > 0}
            onClick={() => {
              const target = menuCabin;
              closeMenu();
              setDeleteTarget(target);
            }}
            sx={{ ...menuItemSx, color: '#991B1B', '& svg': { color: '#B91C1C' } }}
          >
            <Trash2 size={15} /> Delete cabin
          </MenuItem>,
          ...(menuCabin.status !== 'occupied' && menuCabin.admissionCount > 0
            ? [
                <Box key="delete-note" sx={{ px: '14px', pt: '2px', pb: '8px' }}>
                  <Typography sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.45 }}>
                    Preserved for {menuCabin.admissionCount} admission record{menuCabin.admissionCount === 1 ? '' : 's'} — use maintenance instead.
                  </Typography>
                </Box>,
              ]
            : []),
        ]}
      </Menu>

      <CabinFormDrawer
        open={drawerOpen}
        cabin={editingCabin}
        defaultFloor={effectiveFloor !== '' ? Number(effectiveFloor) : undefined}
        onClose={() => setDrawerOpen(false)}
        onSaved={(saved) => {
          // Follow the cabin to its floor so the saved result is immediately visible.
          setFloor(String(saved.floor));
          setFloorInitialized(true);
        }}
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
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
