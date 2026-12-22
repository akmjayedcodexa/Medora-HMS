import { ReactNode, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  Menu,
  MenuItem,
  Popover,
  Skeleton,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import {
  BedDouble,
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronDown,
  Coins,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErrorState } from '../components/common/States';
import { AppointmentsChart, CabinOccupancyChart, RegistrationChart, RevenueChart } from '../features/dashboard/Charts';
import { useDocumentTitle } from '../hooks';
import { dashboardApi } from '../services/dashboard';
import { useToast } from '../contexts/ToastContext';
import type { DashboardData } from '../types';
import { getErrorMessage } from '../utils/errors';
import { addDaysISO, calendarDaysBetween, formatDate, todayISO } from '../utils/format';
import { formatMoney } from '../utils/money';

type PresetRange = '7d' | '30d' | '90d';
type RangeMode = PresetRange | 'custom';
type AnalyticsTab = 'overview' | 'patients' | 'appointments' | 'cabins' | 'revenue';

/* ------------------------------------------------------------------ */
/* Design tokens shared with the redesigned dashboard                  */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const NAVY_SOFT = '#1D3853';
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

const panelTitleSx = {
  fontFamily: FONT,
  fontWeight: 700,
  fontSize: { xs: '1.04rem', sm: '1.14rem' },
  letterSpacing: '-0.015em',
  color: NAVY,
  lineHeight: 1.3,
} as const;

const panelSx = {
  ...cardSx,
  minWidth: 0,
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  p: { xs: '16px', sm: '18px 22px 10px' },
} as const;

const PRESET_LABELS: Record<PresetRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};

const ANALYTICS_TABS: { value: AnalyticsTab; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'patients', label: 'Patients' },
  { value: 'appointments', label: 'Appointments' },
  { value: 'cabins', label: 'Cabin occupancy' },
  { value: 'revenue', label: 'Revenue' },
];

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

interface KpiCardProps {
  label: string;
  icon: LucideIcon;
  tone: 'teal' | 'blue';
  value: ReactNode;
  valueColor?: string;
}

function KpiCard({ label, icon: Icon, tone, value, valueColor = NAVY }: KpiCardProps) {
  const mint = tone === 'teal';
  return (
    <Box
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        minHeight: 108,
        px: '18px',
        py: '20px',
        minWidth: 0,
        [compactDesktop]: { gap: 1.25, minHeight: 94, px: '13px', py: '16px' },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 56,
          height: 56,
          borderRadius: '14px',
          backgroundColor: mint ? '#E4F6F2' : '#E9F1FE',
          color: mint ? TEAL : '#2F78D0',
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          [compactDesktop]: { width: 46, height: 46, borderRadius: '12px' },
        }}
      >
        <Icon size={27} strokeWidth={1.85} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontWeight: 600,
            fontSize: '0.9rem',
            color: NAVY_SOFT,
            lineHeight: 1.35,
            whiteSpace: 'nowrap',
            [compactDesktop]: { fontSize: '0.78rem' },
          }}
        >
          {label}
        </Typography>
        <Box
          component="div"
          sx={{
            mt: 0.55,
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 'clamp(1.45rem, 1.95vw, 1.95rem)',
            lineHeight: 1.12,
            letterSpacing: '-0.03em',
            color: valueColor,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            display: 'flex',
            alignItems: 'baseline',
            gap: 0.85,
            [compactDesktop]: { mt: 0.35, fontSize: '1.42rem', gap: 0.6 },
          }}
        >
          {value}
        </Box>
      </Box>
    </Box>
  );
}

function ChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card sx={panelSx}>
      <Typography component="h2" sx={{ ...panelTitleSx, mb: '10px', flexShrink: 0 }}>
        {title}
      </Typography>
      <Box sx={{ flex: 1, minHeight: 180 }}>{children}</Box>
    </Card>
  );
}

interface SummaryRow {
  label: string;
  value: string | number;
  color?: string;
  valueColor?: string;
}

function SummaryPanel({ title, rows }: { title: string; rows: SummaryRow[] }) {
  return (
    <Card sx={panelSx}>
      <Typography component="h2" sx={{ ...panelTitleSx, mb: '4px', flexShrink: 0 }}>
        {title}
      </Typography>
      <Box component="dl" sx={{ m: 0, flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {rows.map((row, index) => (
          <Box
            key={row.label}
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 2,
              py: '10px',
              minHeight: 42,
              borderBottom: index === rows.length - 1 ? 0 : '1px solid #EDF2F7',
            }}
          >
            <Box
              component="dt"
              sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, m: 0, fontSize: '0.83rem', color: '#5E7186', fontWeight: 500, minWidth: 0 }}
            >
              {row.color && (
                <Box component="span" aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: row.color, flexShrink: 0 }} />
              )}
              {row.label}
            </Box>
            <Typography
              component="dd"
              sx={{
                m: 0,
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: '0.91rem',
                color: row.valueColor ?? NAVY,
                textAlign: 'right',
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {row.value}
            </Typography>
          </Box>
        ))}
      </Box>
    </Card>
  );
}

function AnalyticsSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={200} height={46} />
      <Skeleton variant="text" width={440} height={22} sx={{ mt: 0.8 }} />
      <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap', mt: 2.6, mb: 2.25 }}>
        <Skeleton variant="rounded" width={158} height={44} sx={{ borderRadius: '9px' }} />
        <Skeleton variant="rounded" width={156} height={44} sx={{ borderRadius: '9px' }} />
        <Skeleton variant="rounded" width={290} height={44} sx={{ borderRadius: '9px', ml: { md: 1.5 } }} />
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: '20px', mb: '20px' }}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} variant="rounded" height={108} sx={{ borderRadius: '14px' }} />
        ))}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, 1fr)' }, gap: '18px' }}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} variant="rounded" height={248} sx={{ borderRadius: '14px' }} />
        ))}
      </Box>
    </Box>
  );
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function AnalyticsPage() {
  useDocumentTitle('Analytics');
  const toast = useToast();
  const [tab, setTab] = useState<AnalyticsTab>('overview');
  const [rangeMode, setRangeMode] = useState<RangeMode>('30d');
  const [appliedCustom, setAppliedCustom] = useState<{ from: string; to: string } | null>(null);
  const [presetAnchor, setPresetAnchor] = useState<HTMLElement | null>(null);
  const [customAnchor, setCustomAnchor] = useState<HTMLElement | null>(null);
  const [draftFrom, setDraftFrom] = useState(addDaysISO(todayISO(), -13));
  const [draftTo, setDraftTo] = useState(todayISO());

  const params =
    rangeMode === 'custom' && appliedCustom
      ? { from: appliedCustom.from, to: appliedCustom.to }
      : { range: rangeMode === 'custom' ? '30d' : rangeMode };

  const query = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => dashboardApi.get(params),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const openCustom = (event: React.MouseEvent<HTMLElement>) => {
    setDraftFrom(appliedCustom?.from ?? addDaysISO(todayISO(), -13));
    setDraftTo(appliedCustom?.to ?? todayISO());
    setPresetAnchor(null);
    setCustomAnchor(event.currentTarget);
  };

  const applyCustom = () => {
    if (!draftFrom || !draftTo) {
      toast.error('Choose both a start date and an end date.');
      return;
    }
    if (draftFrom > draftTo) {
      toast.error('The start date must be on or before the end date.');
      return;
    }
    if (draftTo > todayISO()) {
      toast.error('The end date cannot be after today.');
      return;
    }
    if (calendarDaysBetween(draftFrom, draftTo) + 1 > 366) {
      toast.error('Choose a date range of 366 days or fewer.');
      return;
    }
    setAppliedCustom({ from: draftFrom, to: draftTo });
    setRangeMode('custom');
    setCustomAnchor(null);
  };

  const heading = (
    <Box sx={{ mb: 2.1 }}>
      <Typography
        component="h1"
        sx={{
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: { xs: '2rem', md: '2.3rem' },
          lineHeight: 1.08,
          letterSpacing: '-0.032em',
          color: NAVY,
        }}
      >
        Analytics
      </Typography>
      <Typography sx={{ color: MUTED, fontSize: '0.94rem', mt: 0.95, lineHeight: 1.5 }}>
        Operational insights on registrations, appointments, revenue and cabin occupancy.
      </Typography>
    </Box>
  );

  const toolbar = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1.25, md: 1.75 }, flexWrap: 'wrap', mb: { xs: 2, md: 2.35 } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, flexWrap: 'wrap' }}>
        <Button
          type="button"
          onClick={(event) => setPresetAnchor(event.currentTarget)}
          startIcon={<CalendarDays size={17} />}
          endIcon={<ChevronDown size={15} />}
          aria-haspopup="menu"
          aria-expanded={Boolean(presetAnchor)}
          sx={{
            height: 44,
            px: '18px',
            borderRadius: '9px',
            backgroundColor: '#152C44',
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: '0.85rem',
            boxShadow: '0 4px 12px rgba(16, 38, 60, 0.16)',
            '& .MuiButton-startIcon': { mr: 1 },
            '& .MuiButton-endIcon': { ml: 0.75, mr: 0 },
            '&:hover': { backgroundColor: '#0F2337' },
          }}
        >
          {rangeMode === 'custom' ? 'Date presets' : PRESET_LABELS[rangeMode]}
        </Button>
        <Menu
          anchorEl={presetAnchor}
          open={Boolean(presetAnchor)}
          onClose={() => setPresetAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
          slotProps={{
            paper: {
              sx: {
                mt: 0.9,
                minWidth: 200,
                borderRadius: '10px',
                border: `1px solid ${BORDER}`,
                boxShadow: '0 12px 30px rgba(16, 38, 60, 0.13)',
              },
            },
            list: { 'aria-label': 'Preset date ranges' },
          }}
        >
          {(['7d', '30d', '90d'] as PresetRange[]).map((value) => (
            <MenuItem
              key={value}
              selected={rangeMode === value}
              onClick={() => {
                setRangeMode(value);
                setPresetAnchor(null);
              }}
              sx={{
                fontSize: '0.84rem',
                fontWeight: 600,
                py: 1.05,
                color: rangeMode === value ? TEAL_DARK : NAVY,
                '&.Mui-selected': { backgroundColor: '#EFF9F7' },
                '&.Mui-selected:hover': { backgroundColor: '#E6F6F3' },
              }}
            >
              {PRESET_LABELS[value]}
              {rangeMode === value && <Check size={15} style={{ marginLeft: 'auto', color: TEAL }} />}
            </MenuItem>
          ))}
        </Menu>

        <Button
          type="button"
          variant="outlined"
          onClick={openCustom}
          startIcon={<CalendarDays size={17} />}
          aria-haspopup="dialog"
          aria-expanded={Boolean(customAnchor)}
          sx={{
            height: 44,
            px: '18px',
            borderRadius: '9px',
            borderColor: rangeMode === 'custom' ? TEAL : '#DCE5ED',
            color: rangeMode === 'custom' ? TEAL_DARK : NAVY,
            backgroundColor: rangeMode === 'custom' ? '#F1FAF8' : '#FFFFFF',
            fontWeight: 700,
            fontSize: '0.85rem',
            '& .MuiButton-startIcon': { mr: 1 },
            '&:hover': { borderColor: TEAL, backgroundColor: '#F7FBFA' },
          }}
        >
          {rangeMode === 'custom' && appliedCustom
            ? `${formatDate(appliedCustom.from, 'd MMM')} – ${formatDate(appliedCustom.to, 'd MMM')}`
            : 'Custom range'}
        </Button>
      </Box>

      <Box sx={{ flex: 1, minWidth: { xs: '100%', md: 300 }, borderBottom: `1px solid ${BORDER}`, display: 'flex' }}>
        <Tabs
          value={tab}
          onChange={(_event, value: AnalyticsTab) => setTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          allowScrollButtonsMobile
          aria-label="Analytics views"
          sx={{
            minHeight: 44,
            '& .MuiTabs-indicator': { height: 3, borderRadius: '3px 3px 0 0', backgroundColor: TEAL, transition: 'left 160ms ease, width 160ms ease' },
            '& .MuiTab-root': {
              minHeight: 44,
              minWidth: 0,
              px: { xs: 1.5, md: 2 },
              py: 0,
              textTransform: 'none',
              fontFamily: FONT,
              fontSize: '0.86rem',
              fontWeight: 600,
              color: '#51657B',
              transition: 'color 140ms ease',
              '&:hover': { color: NAVY },
              '&.Mui-selected': { color: NAVY, fontWeight: 700 },
            },
          }}
        >
          {ANALYTICS_TABS.map((item) => (
            <Tab key={item.value} value={item.value} label={item.label} />
          ))}
        </Tabs>
      </Box>
    </Box>
  );

  const customPopover = (
    <Popover
      open={Boolean(customAnchor)}
      anchorEl={customAnchor}
      onClose={() => setCustomAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { sx: { mt: 0.9, p: 2.1, width: 316, borderRadius: '12px', border: `1px solid ${BORDER}` } } }}
    >
      <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.92rem', color: NAVY, mb: 1.25 }}>
        Custom date range
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.1 }}>
        <TextField
          label="From"
          type="date"
          size="small"
          value={draftFrom}
          onChange={(event) => setDraftFrom(event.target.value)}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: draftTo || todayISO() }}
        />
        <TextField
          label="To"
          type="date"
          size="small"
          value={draftTo}
          onChange={(event) => setDraftTo(event.target.value)}
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: draftFrom, max: todayISO() }}
        />
      </Box>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.9 }}>
        Up to 366 days, ending no later than today.
      </Typography>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.75, mt: 1.75 }}>
        <Button size="small" color="inherit" onClick={() => setCustomAnchor(null)}>
          Cancel
        </Button>
        <Button size="small" variant="contained" disableElevation onClick={applyCustom} sx={{ borderRadius: '6px', fontWeight: 600 }}>
          Apply range
        </Button>
      </Box>
    </Popover>
  );

  if (query.isLoading && !query.data) {
    return (
      <Box className="page-enter">
        <AnalyticsSkeleton />
      </Box>
    );
  }

  if (query.isError && !query.data) {
    return (
      <Box className="page-enter">
        {heading}
        <Card sx={cardSx}>
          <ErrorState title="Analytics could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      </Box>
    );
  }

  const data = query.data as DashboardData;
  const { metrics, charts } = data;

  const registrationsTotal = charts.patientRegistrations.reduce((sum, point) => sum + point.count, 0);
  const appointmentsTotal = charts.appointments.reduce((sum, point) => sum + point.total, 0);
  const completedTotal = charts.appointments.reduce((sum, point) => sum + point.completed, 0);
  const cancelledTotal = charts.appointments.reduce((sum, point) => sum + point.cancelled, 0);
  const otherTotal = Math.max(0, appointmentsTotal - completedTotal - cancelledTotal);
  const revenueTotal = charts.revenue.reduce((sum, point) => sum + Number(point.collected), 0);
  const occupancyRate = pct(metrics.occupiedCabins, metrics.totalCabins);

  const registrationActive = charts.patientRegistrations.filter((point) => point.count > 0);
  const busiestRegistration = registrationActive.reduce<DashboardData['charts']['patientRegistrations'][number] | null>(
    (best, point) => (!best || point.count > best.count ? point : best),
    null,
  );
  const revenueActive = charts.revenue.filter((point) => Number(point.collected) > 0);
  const bestRevenue = revenueActive.reduce<DashboardData['charts']['revenue'][number] | null>(
    (best, point) => (!best || Number(point.collected) > Number(best.collected) ? point : best),
    null,
  );

  const kpiCards = [
    <KpiCard key="registrations" label="New registrations" icon={UserPlus} tone="teal" value={registrationsTotal} />,
    <KpiCard key="appointments" label="Appointments booked" icon={CalendarCheck} tone="blue" value={appointmentsTotal} />,
    <KpiCard
      key="revenue"
      label="Collected revenue"
      icon={Coins}
      tone="teal"
      value={formatMoney(metrics.collectedRevenue)}
      valueColor="#0E9388"
    />,
    <KpiCard
      key="occupancy"
      label="Cabin occupancy"
      icon={BedDouble}
      tone="blue"
      value={
        <>
          <Box component="span">{occupancyRate}%</Box>
          <Box
            component="span"
            sx={{
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: '1.05rem',
              letterSpacing: '-0.015em',
              color: NAVY_SOFT,
              [compactDesktop]: { fontSize: '0.8rem' },
            }}
          >
            ({metrics.occupiedCabins} of {metrics.totalCabins})
          </Box>
        </>
      }
    />,
  ];

  const chartsGridSx = {
    display: 'grid',
    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
    gap: { xs: 1.5, sm: '18px' },
    alignItems: 'stretch',
  } as const;

  const registrationSummary: SummaryRow[] = [
    { label: 'New registrations', value: registrationsTotal, color: '#12A594' },
    { label: 'Average per day', value: (registrationsTotal / data.range.days).toFixed(1) },
    { label: 'Days with registrations', value: `${registrationActive.length} of ${data.range.days}` },
    {
      label: 'Busiest day',
      value: busiestRegistration ? `${formatDate(busiestRegistration.date, 'd MMM')} · ${busiestRegistration.count}` : 'None',
    },
  ];

  const appointmentSummary: SummaryRow[] = [
    { label: 'Total booked', value: appointmentsTotal },
    { label: 'Completed', value: completedTotal, color: '#12A594' },
    { label: 'Scheduled / other', value: otherTotal, color: '#2F6FED' },
    { label: 'Cancelled', value: cancelledTotal, color: '#E06565' },
    { label: 'Completion rate', value: `${pct(completedTotal, appointmentsTotal)}%` },
  ];

  const cabinSummary: SummaryRow[] = [
    { label: 'Available', value: metrics.availableCabins, color: '#12A594' },
    { label: 'Occupied', value: metrics.occupiedCabins, color: '#16324F' },
    { label: 'Maintenance', value: metrics.maintenanceCabins, color: '#D98218' },
    { label: 'Total cabins', value: metrics.totalCabins },
    { label: 'Current occupancy', value: `${occupancyRate}%` },
  ];

  const revenueSummary: SummaryRow[] = [
    { label: 'Collected revenue', value: formatMoney(metrics.collectedRevenue), valueColor: '#0E9388' },
    { label: 'Days with payments', value: `${revenueActive.length} of ${data.range.days}` },
    {
      label: 'Average per collection day',
      value: revenueActive.length > 0 ? formatMoney((revenueTotal / revenueActive.length).toFixed(2)) : '—',
    },
    {
      label: 'Best collection day',
      value: bestRevenue ? `${formatDate(bestRevenue.date, 'd MMM')} · ${formatMoney(bestRevenue.collected)}` : '—',
    },
  ];

  return (
    <Box className="page-enter">
      {heading}
      {toolbar}
      {customPopover}

      {query.isError && query.data && (
        <Alert
          severity="error"
          sx={{ mb: 1.75, borderRadius: '10px' }}
          action={
            <Button size="small" color="inherit" onClick={() => query.refetch()}>
              Retry
            </Button>
          }
        >
          Could not refresh analytics for this range. Showing the last successfully loaded period.
        </Alert>
      )}

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: 1.5, sm: '20px' },
          mb: { xs: 2, sm: '20px' },
        }}
      >
        {kpiCards}
      </Box>

      {tab === 'overview' && (
        <Box sx={chartsGridSx}>
          <ChartPanel title="Patient registrations">
            <RegistrationChart data={charts.patientRegistrations} days={data.range.days} />
          </ChartPanel>
          <ChartPanel title="Appointment activity">
            <AppointmentsChart data={charts.appointments} days={data.range.days} />
          </ChartPanel>
          <ChartPanel title="Revenue collected">
            <RevenueChart data={charts.revenue} days={data.range.days} />
          </ChartPanel>
          <ChartPanel title="Cabin occupancy by type">
            <CabinOccupancyChart data={charts.cabinOccupancy} />
          </ChartPanel>
        </Box>
      )}

      {tab === 'patients' && (
        <Box sx={chartsGridSx}>
          <ChartPanel title="Patient registrations">
            <RegistrationChart data={charts.patientRegistrations} days={data.range.days} />
          </ChartPanel>
          <SummaryPanel title="Registration summary" rows={registrationSummary} />
        </Box>
      )}

      {tab === 'appointments' && (
        <Box sx={chartsGridSx}>
          <ChartPanel title="Appointment activity">
            <AppointmentsChart data={charts.appointments} days={data.range.days} />
          </ChartPanel>
          <SummaryPanel title="Appointment summary" rows={appointmentSummary} />
        </Box>
      )}

      {tab === 'cabins' && (
        <Box sx={chartsGridSx}>
          <ChartPanel title="Cabin occupancy by type">
            <CabinOccupancyChart data={charts.cabinOccupancy} />
          </ChartPanel>
          <SummaryPanel title="Occupancy summary" rows={cabinSummary} />
        </Box>
      )}

      {tab === 'revenue' && (
        <Box sx={chartsGridSx}>
          <ChartPanel title="Revenue collected">
            <RevenueChart data={charts.revenue} days={data.range.days} />
          </ChartPanel>
          <SummaryPanel title="Revenue summary" rows={revenueSummary} />
        </Box>
      )}
    </Box>
  );
}
