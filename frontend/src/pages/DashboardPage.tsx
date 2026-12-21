import { useState } from 'react';
import {
  Box,
  Button,
  ButtonBase,
  Card,
  CircularProgress,
  IconButton,
  Popover,
  Skeleton,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  ClipboardPlus,
  Clock3,
  ReceiptText,
  Stethoscope,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { PageHeader } from '../components/common/PageHeader';
import { Panel } from '../components/common/Panel';
import { StatusChip } from '../components/common/StatusChip';
import { EmptyState, ErrorState, PageSkeleton } from '../components/common/States';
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

function PulseBackdrop() {
  return (
    <Box
      component="svg"
      viewBox="0 0 520 140"
      preserveAspectRatio="none"
      aria-hidden="true"
      sx={{ position: 'absolute', right: -20, bottom: 0, width: 460, height: 120, opacity: 0.42, pointerEvents: 'none' }}
    >
      <path
        d="M214 118 H286 l11 -17 16 36 15 -28 11 9 H520"
        fill="none"
        stroke="rgba(45,212,191,0.30)"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g fill="none" stroke="rgba(255,255,255,0.055)">
        <circle cx="452" cy="52" r="42" />
        <circle cx="452" cy="52" r="78" />
        <circle cx="452" cy="52" r="114" />
      </g>
    </Box>
  );
}

function SnapshotBand({ data }: { data: DashboardData }) {
  const { metrics } = data;
  const items = [
    { label: "Today's appointments", value: metrics.todaysAppointments, note: `${metrics.todaysAppointments === 0 ? 'None' : 'Scheduled or completed'} today`, icon: CalendarDays },
    { label: 'Currently admitted', value: metrics.admittedPatients, note: 'Inpatients across all cabins', icon: ClipboardPlus },
    { label: 'Cabins available', value: metrics.availableCabins, note: `of ${metrics.totalCabins} cabins · ${metrics.occupiedCabins} occupied`, icon: BedDouble },
    { label: 'Upcoming operations', value: metrics.upcomingOperations, note: 'Scheduled from now onward', icon: Activity },
  ];
  return (
    <Box
      sx={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: '16px',
        backgroundColor: '#122E4A',
        color: '#FFFFFF',
        p: { xs: 2.5, md: '22px 26px' },
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', lg: '210px 1fr' },
        gap: { xs: 2.5, lg: 3 },
        alignItems: 'center',
      }}
    >
      <PulseBackdrop />
      <Box sx={{ position: 'relative', zIndex: 1 }}>
        <Typography variant="overline" sx={{ color: '#5EEAD4', display: 'block', mb: 0.65, fontSize: '0.65rem' }}>
          Today · {format(new Date(), 'EEE, d MMM')}
        </Typography>
        <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.25rem', letterSpacing: '-0.02em', lineHeight: 1.25 }}>
          Hospital at a glance
        </Typography>
        <Typography sx={{ color: 'rgba(226,232,240,0.62)', fontSize: '0.78rem', mt: 0.55, lineHeight: 1.5 }}>
          Live operational snapshot from current records.
        </Typography>
      </Box>
      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' },
          gap: { xs: 2, md: 0 },
        }}
      >
        {items.map(({ label, value, note, icon: Icon }, index) => (
          <Box
            key={label}
            sx={{
              px: { md: index === 0 ? 0 : 2.25 },
              pl: { xs: 0, md: index === 0 ? 0 : 2.25 },
              borderLeft: { xs: 'none', md: index === 0 ? 'none' : '1px solid rgba(255,255,255,0.11)' },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'rgba(226,232,240,0.68)' }}>
              <Icon size={13.5} />
              <Typography sx={{ fontSize: '0.72rem', fontWeight: 500, letterSpacing: '0.01em' }}>{label}</Typography>
            </Box>
            <Typography
              className="mono"
              sx={{
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontWeight: 800,
                fontSize: { xs: '1.75rem', md: '1.9rem' },
                letterSpacing: '-0.03em',
                lineHeight: 1.15,
                mt: 0.85,
                color: '#FFFFFF',
              }}
            >
              {value}
            </Typography>
            <Typography sx={{ fontSize: '0.71rem', color: 'rgba(226,232,240,0.5)', mt: 0.4 }}>{note}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

interface KpiCardProps {
  label: string;
  value: string;
  caption: string;
  to: string;
  icon: LucideIcon;
  tone?: 'default' | 'warning' | 'positive';
}

function KpiCard({ label, value, caption, to, icon: Icon, tone = 'default' }: KpiCardProps) {
  const tile =
    tone === 'warning'
      ? { bg: '#FFF7E6', color: '#B45309' }
      : tone === 'positive'
        ? { bg: '#E6F6F4', color: '#0B7C72' }
        : { bg: '#EEF3F8', color: '#16324F' };
  return (
    <Card
      sx={{
        position: 'relative',
        p: '18px 18px 16px',
        transition: 'border-color 170ms ease, box-shadow 170ms ease, transform 170ms ease',
        '&:hover': { borderColor: '#CBD5E1', boxShadow: '0 6px 18px rgba(16, 24, 40, 0.07)', transform: 'translateY(-1px)' },
        '&:hover .kpi-arrow': { color: 'primary.main', transform: 'translate(1px, -1px)' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.65 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Box sx={{ width: 32, height: 32, borderRadius: '9px', display: 'grid', placeItems: 'center', backgroundColor: tile.bg, color: tile.color }}>
            <Icon size={16} />
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem' }}>
            {label}
          </Typography>
        </Box>
        <Box component={RouterLink} to={to} aria-label={`Open ${label}`} className="kpi-arrow" sx={{ color: '#94A3B8', display: 'grid', placeItems: 'center', transition: 'color 160ms ease, transform 160ms ease' }}>
          <ArrowUpRight size={16} />
        </Box>
      </Box>
      <Typography
        className="mono"
        sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.55rem', lineHeight: 1.15, letterSpacing: '-0.025em', color: 'text.primary' }}
      >
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.55, fontSize: '0.72rem' }}>
        {caption}
      </Typography>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={130} height={18} />
      <Skeleton variant="text" width={300} height={38} sx={{ mt: 0.5 }} />
      <Skeleton variant="text" width={480} height={20} />
      <Skeleton variant="rounded" height={128} sx={{ mt: 3, borderRadius: '16px' }} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(5, 1fr)' }, gap: 2, mt: 2.25 }}>
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} variant="rounded" height={124} />
        ))}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, 1fr)' }, gap: 2.25, mt: 2.25 }}>
        <Skeleton variant="rounded" height={330} sx={{ gridColumn: { lg: 'span 7' } }} />
        <Skeleton variant="rounded" height={330} sx={{ gridColumn: { lg: 'span 5' } }} />
      </Box>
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
      <Button component={RouterLink} to="/appointments?new=1" variant="outlined" size="small" startIcon={<CalendarPlus size={15} />}>
        Book appointment
      </Button>
      <Button component={RouterLink} to="/admissions?new=1" variant="outlined" size="small" startIcon={<ClipboardPlus size={15} />}>
        Admit patient
      </Button>
      <Button component={RouterLink} to="/billing?new=1" variant="contained" size="small" startIcon={<ReceiptText size={15} />}>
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
        <PageHeader eyebrow="Command center" title="Operations overview" actions={quickActions} />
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

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Command center"
        title="Operations overview"
        subtitle="A live view of patient flow, clinical capacity and financial performance across Medora General Hospital."
        actions={quickActions}
        bottom={
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                Performance range
              </Typography>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={rangeMode === 'custom' ? null : rangeMode}
                onChange={(_event, value: PresetRange | null) => {
                  if (value) setRangeMode(value);
                }}
                aria-label="Dashboard date range"
                sx={{ '& .MuiToggleButton-root': { px: 1.4, py: 0.55, fontSize: '0.75rem', '&.Mui-selected': { backgroundColor: '#16324F', color: '#fff' } } }}
              >
                <ToggleButton value="7d">7 days</ToggleButton>
                <ToggleButton value="30d">30 days</ToggleButton>
                <ToggleButton value="90d">90 days</ToggleButton>
              </ToggleButtonGroup>
              <Button
                size="small"
                variant="outlined"
                onClick={openCustom}
                startIcon={<CalendarDays size={14} />}
                sx={{
                  minHeight: 32,
                  fontSize: '0.75rem',
                  ...(rangeMode === 'custom' ? { backgroundColor: '#16324F', color: '#fff', borderColor: '#16324F', '&:hover': { backgroundColor: '#0E2439', borderColor: '#0E2439' } } : {}),
                }}
              >
                {rangeMode === 'custom' && appliedCustom ? `${formatDate(appliedCustom.from, 'd MMM')} – ${formatDate(appliedCustom.to, 'd MMM')}` : 'Custom range'}
              </Button>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Showing {rangeLabel}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'text.secondary', minHeight: 24 }}>
              {query.isFetching ? (
                <>
                  <CircularProgress size={12} sx={{ color: 'text.secondary' }} />
                  <Typography variant="caption">Refreshing…</Typography>
                </>
              ) : (
                <>
                  <Clock3 size={12.5} />
                  <Typography variant="caption">{updatedAt ? `Updated at ${updatedAt}` : 'Live data'}</Typography>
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
        slotProps={{ paper: { sx: { mt: 1, p: 2.25, width: 318 } } }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
          Custom date range
        </Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.25 }}>
          <TextField label="From" type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: draftTo || todayISO() }} />
          <TextField label="To" type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ min: draftFrom, max: todayISO() }} />
        </Box>
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>
          Up to 366 days. Future dates are capped at today for clarity.
        </Typography>
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 2 }}>
          <Button size="small" color="inherit" onClick={() => setCustomAnchor(null)}>
            Cancel
          </Button>
          <Button size="small" variant="contained" onClick={applyCustom}>
            Apply range
          </Button>
        </Box>
      </Popover>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.25 }}>
        <SnapshotBand data={data} />

        {/* Five financial / register KPIs */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(5, minmax(0, 1fr))' }, gap: 2 }}>
          <KpiCard label="Total patients" value={String(metrics.totalPatients)} caption="Registered & non-archived records" to="/patients" icon={Users} />
          <KpiCard label="Total doctors" value={String(metrics.totalDoctors)} caption="Active medical staff" to="/doctors" icon={Stethoscope} />
          <KpiCard
            label="Occupied cabins"
            value={String(metrics.occupiedCabins)}
            caption={`${occupancyRate}% of ${metrics.totalCabins} cabins · ${metrics.availableCabins} free`}
            to="/cabins"
            icon={BedDouble}
          />
          <KpiCard label="Outstanding due" value={formatMoney(metrics.outstandingPayments)} caption="Unpaid balances across all invoices" to="/billing" icon={Wallet} tone="warning" />
          <KpiCard label="Collected revenue" value={formatMoney(metrics.collectedRevenue)} caption="Payments received in selected period" to="/billing" icon={TrendingUp} tone="positive" />
        </Box>

        {/* Charts */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, minmax(0, 1fr))' }, gap: 2.25 }}>
          <Panel
            title="Patient registration trends"
            subtitle="New patient records created per day"
            sx={{ gridColumn: { lg: 'span 7' } }}
            action={
              <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                {charts.patientRegistrations.reduce((sum, point) => sum + point.count, 0)} registered
              </Typography>
            }
          >
            <RegistrationChart data={charts.patientRegistrations} days={data.range.days} />
          </Panel>
          <Panel
            title="Appointments over time"
            subtitle="Completed, scheduled and cancelled visits"
            sx={{ gridColumn: { lg: 'span 5' } }}
            action={
              <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                {charts.appointments.reduce((sum, point) => sum + point.total, 0)} total
              </Typography>
            }
          >
            <AppointmentsChart data={charts.appointments} days={data.range.days} />
          </Panel>
          <Panel
            title="Revenue collected"
            subtitle="Invoice payments received during the selected period"
            sx={{ gridColumn: { lg: 'span 7' } }}
            action={
              <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                {formatMoney(metrics.collectedRevenue)}
              </Typography>
            }
          >
            <RevenueChart data={charts.revenue} days={data.range.days} />
          </Panel>
          <Panel
            title="Cabin occupancy"
            subtitle="Current status by cabin type"
            sx={{ gridColumn: { lg: 'span 5' } }}
            action={
              <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                {occupancyRate}% occupied
              </Typography>
            }
          >
            <CabinOccupancyChart data={charts.cabinOccupancy} />
          </Panel>
        </Box>

        {/* Today's schedule + cabin availability */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(12, minmax(0, 1fr))' }, gap: 2.25 }}>
          <Panel
            title="Today's appointment schedule"
            subtitle={format(new Date(), 'EEEE, d MMMM yyyy')}
            icon={<CalendarDays size={16} />}
            flush
            sx={{ gridColumn: { lg: 'span 7' } }}
            action={
              <Button component={RouterLink} to="/appointments" size="small" endIcon={<ArrowRight size={14} />} sx={{ color: 'text.secondary', fontSize: '0.78rem' }}>
                Open appointments
              </Button>
            }
          >
            {data.todayAppointments.length === 0 ? (
              <EmptyState icon={CalendarDays} title="No appointments scheduled today" description="Booked visits for today will appear in this schedule." compact />
            ) : (
              <Box>
                {data.todayAppointments.slice(0, 7).map((appointment, index) => (
                  <Box
                    key={appointment.id}
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: { xs: '62px minmax(0, 1fr) auto', md: '72px minmax(0, 1.25fr) minmax(0, 1fr) auto' },
                      alignItems: 'center',
                      columnGap: 1.75,
                      rowGap: 0.5,
                      px: 2.5,
                      py: 1.35,
                      borderBottom: index === data.todayAppointments.slice(0, 7).length - 1 ? 'none' : '1px solid',
                      borderColor: 'divider',
                      transition: 'background-color 140ms ease',
                      '&:hover': { backgroundColor: '#F8FAFC' },
                    }}
                  >
                    <Box>
                      <Typography variant="body2" className="mono" sx={{ fontWeight: 700, lineHeight: 1.25, whiteSpace: 'nowrap' }}>
                        {formatTime(appointment.startTime)}
                      </Typography>
                      <Typography variant="caption" className="mono" sx={{ color: 'text.disabled', fontSize: '0.68rem' }}>
                        {formatTime(appointment.endTime)}
                      </Typography>
                    </Box>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                        {appointment.patientName}
                        <Box component="span" sx={{ color: 'text.disabled', fontWeight: 500, ml: 0.75, fontSize: '0.72rem' }}>
                          {appointment.patientCode}
                        </Box>
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }} noWrap>
                        {appointment.reason}
                      </Typography>
                    </Box>
                    <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500, lineHeight: 1.35 }} noWrap>
                        Dr. {appointment.doctorName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }} noWrap>
                        {appointment.departmentName}
                      </Typography>
                    </Box>
                    <StatusChip status={appointment.status} size="small" />
                  </Box>
                ))}
              </Box>
            )}
          </Panel>

          <Panel
            title="Cabin availability"
            subtitle={`${metrics.availableCabins} available · ${metrics.occupiedCabins} occupied · ${metrics.maintenanceCabins} maintenance`}
            icon={<BedDouble size={16} />}
            sx={{ gridColumn: { lg: 'span 5' } }}
            action={
              <Button component={RouterLink} to="/cabins" size="small" endIcon={<ArrowRight size={14} />} sx={{ color: 'text.secondary', fontSize: '0.78rem' }}>
                Manage cabins
              </Button>
            }
          >
            {data.cabins.length === 0 ? (
              <EmptyState icon={BedDouble} title="No cabins configured" description="Add cabins to begin tracking inpatient capacity." compact />
            ) : (
              <Box>
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 1.75 }}>
                  {(['available', 'occupied', 'maintenance'] as const).map((status) => {
                    const count = data.cabins.filter((cabin) => cabin.status === status).length;
                    const color = TONE_COLORS[statusTone(status)];
                    return (
                      <Box key={status} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7 }}>
                        <Box sx={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: color.dot }} />
                        <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize' }}>
                          {status}
                        </Typography>
                        <Typography variant="caption" className="mono" sx={{ fontWeight: 700, color: 'text.primary', ml: 0.2 }}>
                          {count}
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  {floors.map((floor) => (
                    <Box key={floor} sx={{ display: 'grid', gridTemplateColumns: '58px 1fr', alignItems: 'start', gap: 1 }}>
                      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, pt: 0.7 }}>
                        Floor {floor}
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.7 }}>
                        {data.cabins
                          .filter((cabin) => cabin.floor === floor)
                          .map((cabin) => {
                            const color = TONE_COLORS[statusTone(cabin.status)];
                            return (
                              <Tooltip key={cabin.id} title={`${cabin.cabinNumber} · ${cabinTypeLabel(cabin.cabinType)} · ${formatMoney(cabin.dailyRate)}/day · ${cabin.status}`} arrow>
                                <Box
                                  component={RouterLink}
                                  to="/cabins"
                                  sx={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 0.55,
                                    px: 0.8,
                                    height: 26,
                                    borderRadius: '7px',
                                    border: `1px solid ${color.border}`,
                                    backgroundColor: color.bg,
                                    color: color.color,
                                    fontSize: 11,
                                    fontWeight: 600,
                                    transition: 'transform 140ms ease, box-shadow 140ms ease',
                                    '&:hover': { transform: 'translateY(-1px)', boxShadow: '0 3px 8px rgba(16,24,40,0.08)' },
                                  }}
                                >
                                  <Box component="span" sx={{ width: 5.5, height: 5.5, borderRadius: '50%', backgroundColor: color.dot }} />
                                  {cabin.cabinNumber.replace('CAB-', '')}
                                </Box>
                              </Tooltip>
                            );
                          })}
                      </Box>
                    </Box>
                  ))}
                </Box>
                <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px solid', borderColor: 'divider', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Labels show cabin numbers without the CAB- prefix.
                  </Typography>
                  <Button component={RouterLink} to="/admissions?new=1" size="small" variant="outlined" sx={{ minHeight: 28, fontSize: '0.74rem' }}>
                    Admit patient
                  </Button>
                </Box>
              </Box>
            )}
          </Panel>
        </Box>

        {/* Operations, admissions, activity */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2.25 }}>
          <Panel
            title="Upcoming operations"
            subtitle="Next scheduled surgical procedures"
            icon={<Activity size={16} />}
            flush
            action={
              <Button component={RouterLink} to="/operations" size="small" endIcon={<ArrowRight size={14} />} sx={{ color: 'text.secondary', fontSize: '0.78rem' }}>
                View schedule
              </Button>
            }
          >
            {data.upcomingOperations.length === 0 ? (
              <EmptyState icon={Activity} title="No upcoming operations" description="Scheduled procedures will appear here in date order." compact />
            ) : (
              data.upcomingOperations.slice(0, 5).map((operation, index) => (
                <Box
                  key={operation.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.4,
                    px: 2.5,
                    py: 1.35,
                    borderBottom: index === Math.min(4, data.upcomingOperations.length - 1) ? 'none' : '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box
                    sx={{
                      width: 40,
                      height: 44,
                      borderRadius: '10px',
                      backgroundColor: '#EEF3F8',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <Typography sx={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: 'secondary.dark', lineHeight: 1.1, letterSpacing: '0.06em' }}>
                      {formatDate(operation.operationDate, 'MMM')}
                    </Typography>
                    <Typography sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 15.5, lineHeight: 1.15, color: 'text.primary' }}>
                      {formatDate(operation.operationDate, 'd')}
                    </Typography>
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                      {operation.operationName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15 }} noWrap>
                      {operation.patientName} · Dr. {operation.doctorName}
                    </Typography>
                  </Box>
                  <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                    <Typography variant="caption" className="mono" sx={{ fontWeight: 700, color: 'text.primary', display: 'block' }}>
                      {formatTime(operation.startTime)}
                    </Typography>
                    <Typography variant="caption" className="mono" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                      {formatMoney(operation.cost, { compact: true })}
                    </Typography>
                  </Box>
                </Box>
              ))
            )}
          </Panel>

          <Panel
            title="Recent admissions"
            subtitle="Latest inpatient stays"
            icon={<ClipboardPlus size={16} />}
            flush
            action={
              <Button component={RouterLink} to="/admissions" size="small" endIcon={<ArrowRight size={14} />} sx={{ color: 'text.secondary', fontSize: '0.78rem' }}>
                All admissions
              </Button>
            }
          >
            {data.recentAdmissions.length === 0 ? (
              <EmptyState icon={ClipboardPlus} title="No admissions yet" description="Admit a patient to start an inpatient stay and occupy a cabin." compact />
            ) : (
              data.recentAdmissions.slice(0, 5).map((admission, index) => (
                <Box
                  key={admission.id}
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.35,
                    px: 2.5,
                    py: 1.35,
                    borderBottom: index === Math.min(4, data.recentAdmissions.length - 1) ? 'none' : '1px solid',
                    borderColor: 'divider',
                  }}
                >
                  <Box
                    sx={{
                      width: 34,
                      height: 34,
                      borderRadius: '10px',
                      display: 'grid',
                      placeItems: 'center',
                      backgroundColor: '#EEF3F8',
                      color: 'primary.main',
                      fontSize: 11,
                      fontWeight: 700,
                      fontFamily: '"Manrope Variable", Manrope, sans-serif',
                      flexShrink: 0,
                    }}
                  >
                    {initials(admission.patientName)}
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                      {admission.patientName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15 }} noWrap>
                      {admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · {formatDate(admission.admittedAt, 'd MMM')}
                    </Typography>
                  </Box>
                  <StatusChip status={admission.status} size="small" />
                </Box>
              ))
            )}
          </Panel>

          <Panel
            title="Recent hospital activity"
            subtitle="Latest recorded actions across the system"
            icon={<Clock3 size={16} />}
            flush
          >
            {data.recentActivity.length === 0 ? (
              <EmptyState icon={Activity} title="No activity recorded yet" description="Actions such as bookings, admissions and payments will be listed here." compact />
            ) : (
              <Box sx={{ px: 2.5, py: 1.25 }}>
                {data.recentActivity.slice(0, 6).map((item, index) => (
                  <Box key={item.id} sx={{ display: 'flex', gap: 1.4, position: 'relative', pb: index === Math.min(5, data.recentActivity.length - 1) ? 0 : 1.65 }}>
                    {index < Math.min(5, data.recentActivity.length - 1) && (
                      <Box sx={{ position: 'absolute', left: 4.5, top: 13, bottom: -4, width: '1px', backgroundColor: '#E2E8F0' }} />
                    )}
                    <Box sx={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: index === 0 ? '#0D9488' : '#FFFFFF', border: `2px solid ${index === 0 ? '#0D9488' : '#94A3B8'}`, mt: 0.75, flexShrink: 0, zIndex: 1 }} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ lineHeight: 1.45, color: 'text.primary', fontSize: '0.8125rem' }}>
                        {item.description}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
                        {item.userName ?? 'System'} · {formatRelative(item.createdAt)}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            )}
          </Panel>
        </Box>

        <Typography variant="caption" sx={{ color: 'text.disabled', textAlign: 'center', pt: 0.5 }}>
          All figures are calculated live from Medora HMS records. Currency amounts are shown in CNY (¥) for this demonstration.
        </Typography>
      </Box>
    </Box>
  );
}
