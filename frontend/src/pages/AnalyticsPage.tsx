import { ReactNode, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Popover,
  Skeleton,
  SxProps,
  TextField,
  Theme,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  ArrowLeft,
  BedDouble,
  CalendarDays,
  CalendarRange,
  Clock3,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PageHeader } from '../components/common/PageHeader';
import { MetricStrip } from '../components/common/MetricStrip';
import { ErrorState } from '../components/common/States';
import { AppointmentsChart, CabinOccupancyChart, RegistrationChart, RevenueChart } from '../features/dashboard/Charts';
import { useDocumentTitle } from '../hooks';
import { dashboardApi } from '../services/dashboard';
import { useToast } from '../contexts/ToastContext';
import { getErrorMessage } from '../utils/errors';
import { addDaysISO, calendarDaysBetween, formatDate, todayISO } from '../utils/format';
import { formatMoney } from '../utils/money';

type PresetRange = '7d' | '30d' | '90d';
type RangeMode = PresetRange | 'custom';

function ChartBlock({
  title,
  meta,
  children,
  sx,
}: {
  title: string;
  meta: string;
  children: ReactNode;
  sx?: SxProps<Theme>;
}) {
  return (
    <Box sx={[{ px: { xs: 1.85, md: 2.15 }, pt: '15px', pb: '13px', minWidth: 0 }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1.25, mb: 1.1 }}>
        <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 700, fontSize: '0.84375rem', color: 'text.primary', letterSpacing: '-0.008em' }}>
          {title}
        </Typography>
        <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, whiteSpace: 'nowrap', fontSize: '0.69rem' }}>
          {meta}
        </Typography>
      </Box>
      {children}
    </Box>
  );
}

function AnalyticsSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={130} height={16} />
      <Skeleton variant="text" width={240} height={34} sx={{ mt: 0.4 }} />
      <Skeleton variant="text" width={430} height={18} />
      <Skeleton variant="rounded" height={86} sx={{ mt: 2.1, borderRadius: '8px' }} />
      <Skeleton variant="rounded" height={520} sx={{ mt: 1.5, borderRadius: '8px' }} />
    </Box>
  );
}

export default function AnalyticsPage() {
  useDocumentTitle('Analytics');
  const toast = useToast();
  const [rangeMode, setRangeMode] = useState<RangeMode>('30d');
  const [appliedCustom, setAppliedCustom] = useState<{ from: string; to: string } | null>(null);
  const [customAnchor, setCustomAnchor] = useState<HTMLElement | null>(null);
  const [draftFrom, setDraftFrom] = useState(addDaysISO(todayISO(), -13));
  const [draftTo, setDraftTo] = useState(todayISO());

  const params = rangeMode === 'custom' && appliedCustom ? { from: appliedCustom.from, to: appliedCustom.to } : { range: rangeMode === 'custom' ? '30d' : rangeMode };
  const query = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => dashboardApi.get(params),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const openCustom = (event: React.MouseEvent<HTMLElement>) => {
    setDraftFrom(appliedCustom?.from ?? addDaysISO(todayISO(), -13));
    setDraftTo(appliedCustom?.to ?? todayISO());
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

  const backButton = (
    <Button component={RouterLink} to="/" variant="outlined" size="small" startIcon={<ArrowLeft size={14} />}>
      Back to overview
    </Button>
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
        <PageHeader eyebrow="Reports" title="Analytics" actions={backButton} />
        <Card>
          <ErrorState title="Analytics could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      </Box>
    );
  }

  const data = query.data!;
  const { metrics, charts } = data;
  const rangeLabel = `${formatDate(data.range.from)} – ${formatDate(data.range.to)}`;
  const updatedAt = query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }) : null;
  const occupancyRate = metrics.totalCabins === 0 ? 0 : Math.round((metrics.occupiedCabins / metrics.totalCabins) * 100);
  const registrationsTotal = charts.patientRegistrations.reduce((sum, point) => sum + point.count, 0);
  const appointmentsTotal = charts.appointments.reduce((sum, point) => sum + point.total, 0);

  const metricItems = [
    { label: 'New registrations', value: registrationsTotal, note: 'Patients registered in selected period', icon: Users, tone: 'blue' as const },
    { label: 'Appointments booked', value: appointmentsTotal, note: 'All statuses in selected period', icon: CalendarDays },
    { label: 'Collected revenue', value: formatMoney(metrics.collectedRevenue), note: 'Payments received in selected period', icon: TrendingUp, tone: 'teal' as const },
    {
      label: 'Occupied cabins',
      value: `${metrics.occupiedCabins} / ${metrics.totalCabins}`,
      note: `${occupancyRate}% current occupancy`,
      icon: BedDouble,
      to: '/cabins',
    },
  ];

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Reports"
        title="Analytics"
        subtitle="Registration, appointment, revenue and occupancy trends over a selected period."
        actions={backButton}
        bottom={
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.72rem' }}>
                Date range
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={rangeMode === 'custom' ? null : rangeMode}
                onChange={(_event, value: PresetRange | null) => {
                  if (value) setRangeMode(value);
                }}
                aria-label="Analytics date range"
                sx={{ '& .MuiToggleButton-root': { px: 1.25, py: 0.45, fontSize: '0.72rem', borderColor: 'divider' } }}
              >
                <ToggleButton value="7d">7 days</ToggleButton>
                <ToggleButton value="30d">30 days</ToggleButton>
                <ToggleButton value="90d">90 days</ToggleButton>
              </ToggleButtonGroup>
              <Button
                size="small"
                variant="outlined"
                onClick={openCustom}
                startIcon={<CalendarRange size={13.5} />}
                sx={{
                  minHeight: 30,
                  fontSize: '0.72rem',
                  ...(rangeMode === 'custom' ? { backgroundColor: '#16324F', color: '#fff', borderColor: '#16324F', '&:hover': { backgroundColor: '#0D2237', borderColor: '#0D2237' } } : {}),
                }}
              >
                {rangeMode === 'custom' && appliedCustom ? `${formatDate(appliedCustom.from, 'd MMM')} – ${formatDate(appliedCustom.to, 'd MMM')}` : 'Custom range'}
              </Button>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
                Showing {rangeLabel}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, color: 'text.secondary', minHeight: 22 }}>
              {query.isFetching ? (
                <>
                  <CircularProgress size={11} sx={{ color: 'text.secondary' }} />
                  <Typography variant="caption" sx={{ fontSize: '0.7rem' }}>Refreshing…</Typography>
                </>
              ) : (
                <>
                  <Clock3 size={12} />
                  <Typography variant="caption" sx={{ fontSize: '0.7rem' }}>{updatedAt ? `Updated ${updatedAt}` : 'Live data'}</Typography>
                </>
              )}
            </Box>
          </Box>
        }
      />

      <Popover
        open={Boolean(customAnchor)}
        anchorEl={customAnchor}
        onClose={() => setCustomAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { mt: 0.75, p: 2, width: 308 } } }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.25 }}>
          Custom date range
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.1 }}>
          <TextField label="From" type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: draftTo || todayISO() }} />
          <TextField label="To" type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: draftFrom, max: todayISO() }} />
        </Box>
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.9 }}>
          Up to 366 days, ending no later than today.
        </Typography>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.75, mt: 1.75 }}>
          <Button size="small" color="inherit" onClick={() => setCustomAnchor(null)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" onClick={applyCustom}>
            Apply range
          </Button>
        </Box>
      </Popover>

      {query.isError && query.data && (
        <Alert
          severity="error"
          sx={{ mb: 1.5 }}
          action={
            <Button size="small" color="inherit" onClick={() => query.refetch()}>
              Retry
            </Button>
          }
        >
          Could not refresh analytics for this range. Showing the last successfully loaded period.
        </Alert>
      )}

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <MetricStrip items={metricItems} columns={{ xs: 2, sm: 2, md: 4, lg: 4 }} />

        <Card sx={{ overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1.5, px: 2.15, pt: 1.65, pb: 1.35, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1.1, flexWrap: 'wrap' }}>
              <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem' }}>
                Operational analytics
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                Activity, revenue and occupancy over {rangeLabel}
              </Typography>
            </Box>
            <Typography className="mono" variant="caption" sx={{ color: 'text.disabled', fontSize: '0.67rem', letterSpacing: '0.04em' }}>
              CLINICAL · FINANCIAL
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, borderTop: '1px solid', borderColor: 'divider' }}>
            <ChartBlock title="Patient registration trends" meta={`${registrationsTotal} registered`} sx={{ borderRight: { lg: '1px solid #ECF0F5' }, borderBottom: '1px solid #ECF0F5' }}>
              <RegistrationChart data={charts.patientRegistrations} days={data.range.days} />
            </ChartBlock>
            <ChartBlock title="Appointments over time" meta={`${appointmentsTotal} appointments`} sx={{ borderBottom: '1px solid #ECF0F5' }}>
              <AppointmentsChart data={charts.appointments} days={data.range.days} />
            </ChartBlock>
            <ChartBlock title="Revenue collected" meta={formatMoney(metrics.collectedRevenue)} sx={{ borderRight: { lg: '1px solid #ECF0F5' }, borderBottom: { xs: '1px solid #ECF0F5', lg: 'none' } }}>
              <RevenueChart data={charts.revenue} days={data.range.days} />
            </ChartBlock>
            <ChartBlock title="Cabin occupancy by type" meta={`${occupancyRate}% occupied`}>
              <CabinOccupancyChart data={charts.cabinOccupancy} />
            </ChartBlock>
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
