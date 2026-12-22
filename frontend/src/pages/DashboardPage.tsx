import { ReactNode, useState } from 'react';
import {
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
  Activity,
  ArrowRight,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  ClipboardPlus,
  Clock3,
  ReceiptText,
  Stethoscope,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { PageHeader } from '../components/common/PageHeader';
import { MetricStrip } from '../components/common/MetricStrip';
import { StatusChip } from '../components/common/StatusChip';
import { EmptyState, ErrorState } from '../components/common/States';
import { AppointmentsChart, CabinOccupancyChart, RegistrationChart, RevenueChart } from '../features/dashboard/Charts';
import { useDocumentTitle } from '../hooks';
import { dashboardApi } from '../services/dashboard';
import { useToast } from '../contexts/ToastContext';
import type { DashboardData } from '../types';
import { getErrorMessage } from '../utils/errors';
import {
  addDaysISO,
  cabinTypeLabel,
  calendarDaysBetween,
  formatDate,
  formatRelative,
  formatTime,
  initials,
  todayISO,
} from '../utils/format';
import { formatMoney } from '../utils/money';
import { statusTone, TONE_COLORS } from '../utils/status';

type PresetRange = '7d' | '30d' | '90d';
type RangeMode = PresetRange | 'custom';

function OperationalBand({ data }: { data: DashboardData }) {
  const { metrics } = data;
  const items = [
    { label: "Today's appointments", value: metrics.todaysAppointments, note: 'Scheduled or completed' },
    { label: 'Currently admitted', value: metrics.admittedPatients, note: 'Inpatients across all cabins' },
    { label: 'Cabins available', value: metrics.availableCabins, note: `of ${metrics.totalCabins} · ${metrics.occupiedCabins} occupied` },
    { label: 'Upcoming operations', value: metrics.upcomingOperations, note: 'Scheduled from now onward' },
  ];
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', lg: '236px minmax(0, 1fr)' },
        gap: { xs: 1.75, lg: 2.5 },
        alignItems: 'center',
        backgroundColor: '#122E4A',
        borderLeft: '3px solid #0D9488',
        borderRadius: '8px',
        color: '#FFFFFF',
        px: { xs: 2, md: 2.35 },
        py: { xs: 2, md: 1.85 },
      }}
    >
      <Box>
        <Typography
          component="div"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.7,
            color: '#5EEAD4',
            fontFamily: '"Manrope Variable", Manrope, sans-serif',
            fontSize: '0.6094rem',
            fontWeight: 700,
            letterSpacing: '0.125em',
            textTransform: 'uppercase',
            mb: 0.55,
          }}
        >
          <Box component="span" sx={{ width: 5, height: 5, backgroundColor: '#2DD4BF', display: 'inline-block' }} />
          Today · {format(new Date(), 'EEE, d MMM')}
        </Typography>
        <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.08rem', letterSpacing: '-0.02em', lineHeight: 1.3 }}>
          Today&apos;s operational position
        </Typography>
        <Typography sx={{ color: 'rgba(203,213,225,0.56)', fontSize: '0.7rem', mt: 0.4, lineHeight: 1.5 }}>
          Clinic load and inpatient capacity right now.
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: '14px 16px', md: 0 },
        }}
      >
        {items.map(({ label, value, note }, index) => (
          <Box
            key={label}
            sx={{
              pl: { xs: 0, md: index === 0 ? 0 : 1.85 },
              pr: { md: 1.25 },
              borderLeft: { xs: 'none', md: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.12)' },
            }}
          >
            <Typography
              component="div"
              sx={{
                color: 'rgba(203,213,225,0.65)',
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontSize: '0.6094rem',
                fontWeight: 700,
                letterSpacing: '0.095em',
                textTransform: 'uppercase',
                lineHeight: 1.4,
              }}
            >
              {label}
            </Typography>
            <Typography
              className="mono"
              sx={{
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontWeight: 800,
                fontSize: { xs: '1.65rem', md: '1.75rem' },
                letterSpacing: '-0.035em',
                lineHeight: 1.15,
                mt: 0.55,
                color: '#FFFFFF',
              }}
            >
              {value}
            </Typography>
            <Typography sx={{ fontSize: '0.67rem', color: 'rgba(203,213,225,0.48)', mt: 0.3 }}>{note}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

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

function WatchEmpty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 2.25, color: 'text.secondary' }}>
      <Icon size={15} />
      <Typography variant="caption">{text}</Typography>
    </Box>
  );
}

function DashboardSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={130} height={16} />
      <Skeleton variant="text" width={280} height={34} sx={{ mt: 0.4 }} />
      <Skeleton variant="text" width={430} height={18} />
      <Skeleton variant="rounded" height={102} sx={{ mt: 2.25, borderRadius: '8px' }} />
      <Skeleton variant="rounded" height={94} sx={{ mt: 1.5, borderRadius: '8px' }} />
      <Skeleton variant="rounded" height={440} sx={{ mt: 1.5, borderRadius: '6px' }} />
    </Box>
  );
}

export default function DashboardPage() {
  useDocumentTitle('Operations overview');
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
    if (calendarDaysBetween(draftFrom, draftTo) + 1 > 366) {
      toast.error('Choose a date range of 366 days or fewer.');
      return;
    }
    setAppliedCustom({ from: draftFrom, to: draftTo });
    setRangeMode('custom');
    setCustomAnchor(null);
  };

  const quickActions = (
    <>
      <Button component={RouterLink} to="/appointments?new=1" variant="outlined" size="small" startIcon={<CalendarPlus size={14} />}>
        Book appointment
      </Button>
      <Button component={RouterLink} to="/admissions?new=1" variant="outlined" size="small" startIcon={<ClipboardPlus size={14} />}>
        Admit patient
      </Button>
      <Button component={RouterLink} to="/billing?new=1" variant="contained" size="small" startIcon={<ReceiptText size={14} />}>
        Create invoice
      </Button>
    </>
  );

  if (query.isLoading && !query.data) {
    return (
      <Box className="page-enter">
        <DashboardSkeleton />
      </Box>
    );
  }

  if (query.isError && !query.data) {
    return (
      <Box className="page-enter">
        <PageHeader eyebrow="Hospital operations" title="Operations overview" actions={quickActions} />
        <Card>
          <ErrorState title="The dashboard could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      </Box>
    );
  }

  const data = query.data as DashboardData;
  const { metrics, charts } = data;
  const rangeLabel = `${formatDate(data.range.from)} – ${formatDate(data.range.to)}`;
  const updatedAt = query.dataUpdatedAt ? format(new Date(query.dataUpdatedAt), 'HH:mm') : null;
  const occupancyRate = metrics.totalCabins === 0 ? 0 : Math.round((metrics.occupiedCabins / metrics.totalCabins) * 100);
  const floors = Array.from(new Set(data.cabins.map((cabin) => cabin.floor))).sort((a, b) => a - b);

  const registerItems = [
    { label: 'Total patients', value: metrics.totalPatients, note: 'Registered & non-archived', icon: Users, to: '/patients' },
    { label: 'Total doctors', value: metrics.totalDoctors, note: 'Active medical staff', icon: Stethoscope, to: '/doctors' },
    {
      label: 'Occupied cabins',
      value: `${metrics.occupiedCabins} / ${metrics.totalCabins}`,
      note: `${occupancyRate}% occupancy · ${metrics.availableCabins} available`,
      icon: BedDouble,
      to: '/cabins',
    },
    { label: 'Outstanding due', value: formatMoney(metrics.outstandingPayments), note: 'Unpaid invoice balances', icon: Wallet, tone: 'amber' as const, to: '/billing' },
    { label: 'Collected revenue', value: formatMoney(metrics.collectedRevenue), note: 'Payments received in selected period', icon: TrendingUp, tone: 'teal' as const, to: '/billing' },
  ];

  const registrationsTotal = charts.patientRegistrations.reduce((sum, point) => sum + point.count, 0);
  const appointmentsTotal = charts.appointments.reduce((sum, point) => sum + point.total, 0);

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Hospital operations"
        title="Operations overview"
        subtitle="Live operational and financial position across Medora General Hospital."
        actions={quickActions}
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
                aria-label="Dashboard date range"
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
                startIcon={<CalendarDays size={13.5} />}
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

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <OperationalBand data={data} />

        <MetricStrip
          items={registerItems}
          columns={{ xs: 2, sm: 2, md: 3, lg: 5 }}
          lastSpan={{ xs: '1 / -1', sm: '1 / -1', md: 'span 2', lg: 'auto' }}
        />

        {/* Analytics ledger — four real charts separated by hairlines */}
        <Card sx={{ overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, px: 2.15, pt: 1.65, pb: 1.35, flexWrap: 'wrap' }}>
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

        {/* Today's clinic schedule + cabin availability */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.72fr) minmax(0, 1fr)' }, gap: 1.5, alignItems: 'start' }}>
          <Card sx={{ overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, px: 2.15, pt: 1.65, pb: 1.35 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85 }}>
                <CalendarDays size={16} style={{ color: '#0D9488' }} />
                <Box>
                  <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem', lineHeight: 1.35 }}>
                    Today&apos;s clinic schedule
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.1, fontSize: '0.7rem' }}>
                    {format(new Date(), 'EEEE, d MMMM yyyy')} · {data.todayAppointments.length} appointment{data.todayAppointments.length === 1 ? '' : 's'}
                  </Typography>
                </Box>
              </Box>
              <Button component={RouterLink} to="/appointments" size="small" endIcon={<ArrowRight size={13} />} sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                Appointments
              </Button>
            </Box>
            {data.todayAppointments.length === 0 ? (
              <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                <EmptyState icon={CalendarDays} title="No appointments scheduled today" description="Booked visits for today will appear in this schedule." compact />
              </Box>
            ) : (
              <Box sx={{ borderTop: '1px solid', borderColor: 'divider' }}>
                {data.todayAppointments.slice(0, 7).map((appointment) => (
                  <Box
                    key={appointment.id}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '62px minmax(0, 1fr) auto', md: '68px minmax(0, 1.25fr) minmax(0, 0.95fr) auto' },
                      alignItems: 'center',
                      columnGap: 1.5,
                      rowGap: 0.35,
                      px: 2.15,
                      py: 1.05,
                      borderBottom: '1px solid #EDF1F5',
                      transition: 'background-color 130ms ease',
                      '&:last-of-type': { borderBottom: 0 },
                      '&:hover': { backgroundColor: '#F8FAFC' },
                    }}
                  >
                    <Box sx={{ borderLeft: '2px solid #CBD5E1', pl: 1 }}>
                      <Typography variant="body2" className="mono" sx={{ fontWeight: 700, lineHeight: 1.25, whiteSpace: 'nowrap', fontSize: '0.75rem' }}>
                        {formatTime(appointment.startTime)}
                      </Typography>
                      <Typography variant="caption" className="mono" sx={{ color: 'text.disabled', fontSize: '0.66rem' }}>
                        {formatTime(appointment.endTime)}
                      </Typography>
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, fontSize: '0.8rem' }} noWrap>
                        {appointment.patientName}
                        <Box component="span" className="mono" sx={{ color: 'text.disabled', fontWeight: 500, ml: 0.7, fontSize: '0.68rem' }}>
                          {appointment.patientCode}
                        </Box>
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.7rem' }} noWrap>
                        {appointment.reason}
                      </Typography>
                    </Box>
                    <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500, lineHeight: 1.35, fontSize: '0.78rem' }} noWrap>
                        Dr. {appointment.doctorName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.68rem' }} noWrap>
                        {appointment.departmentName}
                      </Typography>
                    </Box>
                    <StatusChip status={appointment.status} size="small" />
                  </Box>
                ))}
              </Box>
            )}
          </Card>

          <Card sx={{ overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, px: 2.15, pt: 1.65, pb: 1.35 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85 }}>
                <BedDouble size={16} style={{ color: '#0D9488' }} />
                <Box>
                  <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem', lineHeight: 1.35 }}>
                    Cabin availability
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.1, fontSize: '0.7rem' }}>
                    {metrics.availableCabins} available · {metrics.occupiedCabins} occupied · {metrics.maintenanceCabins} maintenance
                  </Typography>
                </Box>
              </Box>
              <Button component={RouterLink} to="/cabins" size="small" endIcon={<ArrowRight size={13} />} sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                Manage
              </Button>
            </Box>
            <Box sx={{ borderTop: '1px solid', borderColor: 'divider', px: 2.15, py: 1.65 }}>
              {data.cabins.length === 0 ? (
                <EmptyState icon={BedDouble} title="No cabins configured" description="Add cabins to begin tracking inpatient capacity." compact />
              ) : (
                <>
                  <Box sx={{ display: 'flex', gap: 1.75, flexWrap: 'wrap', mb: 1.35 }}>
                    {(['available', 'occupied', 'maintenance'] as const).map((status) => {
                      const count = data.cabins.filter((cabin) => cabin.status === status).length;
                      const color = TONE_COLORS[statusTone(status)];
                      return (
                        <Box key={status} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6 }}>
                          <Box sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: color.dot }} />
                          <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize', fontSize: '0.7rem' }}>
                            {status}
                          </Typography>
                          <Typography variant="caption" className="mono" sx={{ fontWeight: 700, color: 'text.primary', ml: 0.1, fontSize: '0.72rem' }}>
                            {count}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.05 }}>
                    {floors.map((floor) => (
                      <Box key={floor} sx={{ display: 'grid', gridTemplateColumns: '46px 1fr', alignItems: 'start', gap: 0.75 }}>
                        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, pt: 0.55, fontSize: '0.69rem' }}>
                          Fl. {floor}
                        </Typography>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.55 }}>
                          {data.cabins
                            .filter((cabin) => cabin.floor === floor)
                            .map((cabin) => {
                              const color = TONE_COLORS[statusTone(cabin.status)];
                              return (
                                <Box
                                  key={cabin.id}
                                  component={RouterLink}
                                  to="/cabins"
                                  title={`${cabin.cabinNumber} · ${cabinTypeLabel(cabin.cabinType)} · ${formatMoney(cabin.dailyRate)}/day · ${cabin.status}`}
                                  sx={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.5,
                                    px: 0.65,
                                    height: 23,
                                    borderRadius: '4px',
                                    border: `1px solid ${color.border}`,
                                    backgroundColor: color.bg,
                                    color: color.color,
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                    fontSize: 10.5,
                                    fontWeight: 600,
                                    transition: 'border-color 130ms ease',
                                    '&:hover': { borderColor: color.dot },
                                  }}
                                >
                                  <Box component="span" sx={{ width: 4.5, height: 4.5, borderRadius: '50%', backgroundColor: color.dot }} />
                                  {cabin.cabinNumber.replace('CAB-', '')}
                                </Box>
                              );
                            })}
                        </Box>
                      </Box>
                    ))}
                  </Box>
                  <Box sx={{ mt: 1.6, pt: 1.25, borderTop: '1px solid', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.68rem' }}>
                      Labels omit the CAB- prefix.
                    </Typography>
                    <Button component={RouterLink} to="/admissions?new=1" size="small" variant="outlined" sx={{ minHeight: 27, fontSize: '0.7rem', px: 1 }}>
                      Admit patient
                    </Button>
                  </Box>
                </>
              )}
            </Box>
          </Card>
        </Box>

        {/* Ward, theatre and activity watch — three ledger columns in one surface */}
        <Card sx={{ overflow: 'hidden' }}>
          <Box sx={{ px: 2.15, pt: 1.65, pb: 1.35, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem' }}>
              Ward, theatre &amp; activity watch
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
              Upcoming procedures, latest admissions and recorded actions
            </Typography>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(3, minmax(0, 1fr))' }, borderTop: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ px: 2.15, py: 1.6, borderRight: { lg: '1px solid #ECF0F5' }, borderBottom: { xs: '1px solid #ECF0F5', lg: 'none' } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.1 }}>
                <Typography className="medora-label" component="div">Upcoming operations</Typography>
                <Button component={RouterLink} to="/operations" size="small" endIcon={<ArrowRight size={12} />} sx={{ color: 'text.secondary', fontSize: '0.7rem', minHeight: 24, px: 0.5 }}>
                  Schedule
                </Button>
              </Box>
              {data.upcomingOperations.length === 0 ? (
                <WatchEmpty icon={Activity} text="No operations scheduled ahead." />
              ) : (
                data.upcomingOperations.slice(0, 4).map((operation, index) => (
                  <Box key={operation.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.15, py: 0.95, borderBottom: index === Math.min(3, data.upcomingOperations.length - 1) ? 'none' : '1px solid #EDF1F5' }}>
                    <Box sx={{ width: 34, height: 36, border: '1px solid #DEE6EF', backgroundColor: '#F7F9FC', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Typography component="span" sx={{ fontSize: 8.5, fontWeight: 700, textTransform: 'uppercase', color: '#0B7A70', lineHeight: 1.1, letterSpacing: '0.05em' }}>
                        {formatDate(operation.operationDate, 'MMM')}
                      </Typography>
                      <Typography component="span" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 14, lineHeight: 1.15, color: 'text.primary' }}>
                        {formatDate(operation.operationDate, 'd')}
                      </Typography>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, fontSize: '0.78rem' }} noWrap title={operation.operationName}>
                        {operation.operationName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.68rem' }} noWrap>
                        {operation.patientName} · Dr. {operation.doctorName}
                      </Typography>
                    </Box>
                    <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                      <Typography className="mono" sx={{ fontWeight: 600, color: 'text.primary', display: 'block', fontSize: '0.7rem' }}>
                        {formatTime(operation.startTime)}
                      </Typography>
                      <Typography className="mono" sx={{ color: 'text.secondary', fontSize: '0.66rem' }}>
                        {formatMoney(operation.cost, { compact: true })}
                      </Typography>
                    </Box>
                  </Box>
                ))
              )}
            </Box>

            <Box sx={{ px: 2.15, py: 1.6, borderRight: { lg: '1px solid #ECF0F5' }, borderBottom: { xs: '1px solid #ECF0F5', lg: 'none' } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.1 }}>
                <Typography className="medora-label" component="div">Recent admissions</Typography>
                <Button component={RouterLink} to="/admissions" size="small" endIcon={<ArrowRight size={12} />} sx={{ color: 'text.secondary', fontSize: '0.7rem', minHeight: 24, px: 0.5 }}>
                  All stays
                </Button>
              </Box>
              {data.recentAdmissions.length === 0 ? (
                <WatchEmpty icon={ClipboardPlus} text="No inpatient admissions yet." />
              ) : (
                data.recentAdmissions.slice(0, 4).map((admission, index) => (
                  <Box key={admission.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.1, py: 0.95, borderBottom: index === Math.min(3, data.recentAdmissions.length - 1) ? 'none' : '1px solid #EDF1F5' }}>
                    <Box sx={{ width: 30, height: 30, display: 'grid', placeItems: 'center', border: '1px solid #DEE6EF', backgroundColor: '#F7F9FC', color: '#16324F', fontSize: 10.5, fontWeight: 700, fontFamily: '"Manrope Variable", Manrope, sans-serif', flexShrink: 0 }}>
                      {initials(admission.patientName)}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, fontSize: '0.78rem' }} noWrap>
                        {admission.patientName}
                      </Typography>
                      <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.67rem' }} noWrap>
                        {admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · {formatDate(admission.admittedAt, 'd MMM')}
                      </Typography>
                    </Box>
                    <StatusChip status={admission.status} size="small" />
                  </Box>
                ))
              )}
            </Box>

            <Box sx={{ px: 2.15, py: 1.6 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.1 }}>
                <Typography className="medora-label" component="div">Recent hospital activity</Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: '0.67rem' }}>
                  Latest {Math.min(5, data.recentActivity.length)}
                </Typography>
              </Box>
              {data.recentActivity.length === 0 ? (
                <WatchEmpty icon={Clock3} text="No recorded activity yet." />
              ) : (
                <Box>
                  {data.recentActivity.slice(0, 4).map((item, index) => (
                    <Box key={item.id} sx={{ display: 'flex', gap: 1.1, pb: index === Math.min(3, data.recentActivity.length - 1) ? 0 : 0.95, position: 'relative' }}>
                      {index < Math.min(3, data.recentActivity.length - 1) && (
                        <Box sx={{ position: 'absolute', left: 3.5, top: 10, bottom: -2, width: '1px', backgroundColor: '#DEE6EF' }} />
                      )}
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: index === 0 ? '#0D9488' : '#FFFFFF', border: `2px solid ${index === 0 ? '#0D9488' : '#94A3B8'}`, mt: 0.65, flexShrink: 0, zIndex: 1 }} />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: '0.765rem', lineHeight: 1.45, color: 'text.primary' }} className="line-clamp-2">
                          {item.description}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15, fontSize: '0.67rem' }}>
                          {item.userName ?? 'System'} · {formatRelative(item.createdAt)}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
