import { useState } from 'react';
import { Box, Button, Card, Skeleton, Tab, Tabs, Typography } from '@mui/material';
import {
  Activity,
  ArrowRight,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesCombined,
  ClipboardPlus,
  Clock3,
  ReceiptText,
  Stethoscope,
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
import { useDocumentTitle } from '../hooks';
import { dashboardApi } from '../services/dashboard';
import { useAuth } from '../contexts/AuthContext';
import type { DashboardData } from '../types';
import { getErrorMessage } from '../utils/errors';
import {
  cabinTypeLabel,
  doctorName,
  formatDate,
  formatRelative,
  formatTime,
  initials,
} from '../utils/format';
import { formatMoney } from '../utils/money';

type WatchTab = 'operations' | 'admissions' | 'activity';

const CABIN_TYPE_ORDER = ['general', 'vip', 'icu'];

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

function WatchEmpty({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 2.5, color: 'text.secondary' }}>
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
      <Skeleton variant="rounded" height={86} sx={{ mt: 1.5, borderRadius: '8px' }} />
      <Skeleton variant="rounded" height={300} sx={{ mt: 1.5, borderRadius: '8px' }} />
      <Skeleton variant="rounded" height={210} sx={{ mt: 1.5, borderRadius: '8px' }} />
    </Box>
  );
}

export default function DashboardPage() {
  useDocumentTitle('Operations overview');
  const { isAdmin } = useAuth();
  const [watchTab, setWatchTab] = useState<WatchTab>('operations');

  // The overview is a live snapshot; range-based trend analysis lives on /analytics.
  const params = { range: '30d' as const };
  const query = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => dashboardApi.get(params),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const quickActions = (
    <>
      <Button component={RouterLink} to="/analytics" variant="outlined" size="small" startIcon={<ChartNoAxesCombined size={14} />}>
        Analytics
      </Button>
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
  const occupancyRate = metrics.totalCabins === 0 ? 0 : Math.round((metrics.occupiedCabins / metrics.totalCabins) * 100);

  const overviewItems = [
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
  ];

  const cabinBreakdown = CABIN_TYPE_ORDER.map((type) => {
    const row = charts.cabinOccupancy.find((entry) => entry.cabinType === type);
    return row ?? { cabinType: type as DashboardData['charts']['cabinOccupancy'][number]['cabinType'], total: 0, available: 0, occupied: 0, maintenance: 0 };
  });

  const watchLink: { to: string; label: string } | null =
    watchTab === 'operations'
      ? { to: '/operations', label: 'All operations' }
      : watchTab === 'admissions'
        ? { to: '/admissions', label: 'All stays' }
        : isAdmin
          ? { to: '/admin/audit-log', label: 'Audit log' }
          : null;

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Hospital operations"
        title="Operations overview"
        subtitle="Today's clinics, beds and theatre at a glance."
        actions={quickActions}
      />

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
        <OperationalBand data={data} />

        <MetricStrip items={overviewItems} columns={{ xs: 2, sm: 2, md: 4, lg: 4 }} />

        {/* Today's essentials: clinic schedule + compact cabin summary */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.62fr) minmax(0, 1fr)' }, gap: 1.5, alignItems: 'start' }}>
          <Card sx={{ overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, px: 2.15, pt: 1.65, pb: 1.35 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85 }}>
                <CalendarDays size={16} style={{ color: '#0D9488' }} />
                <Box>
                  <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem', lineHeight: 1.35 }}>
                    Today&apos;s clinic schedule
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.1, fontSize: '0.7rem' }}>
                    {format(new Date(), 'EEEE, d MMMM yyyy')}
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
                {data.todayAppointments.slice(0, 6).map((appointment) => (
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
                        <Box component="span" className="mono" sx={{ display: { xs: 'none', sm: 'inline' }, color: 'text.disabled', fontWeight: 500, ml: 0.7, fontSize: '0.68rem' }}>
                          {appointment.patientCode}
                        </Box>
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.7rem' }} noWrap>
                        {appointment.reason}
                      </Typography>
                    </Box>
                    <Box sx={{ display: { xs: 'none', md: 'block' }, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 500, lineHeight: 1.35, fontSize: '0.78rem' }} noWrap>
                        {doctorName(appointment.doctorName)}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.68rem' }} noWrap>
                        {appointment.departmentName}
                      </Typography>
                    </Box>
                    <StatusChip status={appointment.status} size="small" />
                  </Box>
                ))}
                {data.todayAppointments.length > 6 && (
                  <Box sx={{ px: 2.15, py: 1, borderTop: '1px solid #EDF1F5', display: 'flex', justifyContent: 'flex-end' }}>
                    <Button component={RouterLink} to="/appointments" size="small" endIcon={<ArrowRight size={12} />} sx={{ color: 'text.secondary', fontSize: '0.71rem' }}>
                      {data.todayAppointments.length - 6} more today
                    </Button>
                  </Box>
                )}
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
                  <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', mb: 0.65 }}>
                    <Typography className="medora-label" component="div">Current occupancy</Typography>
                    <Typography className="mono" sx={{ fontSize: '0.78rem', fontWeight: 700, color: 'text.primary' }}>
                      {metrics.occupiedCabins} / {metrics.totalCabins} · {occupancyRate}%
                    </Typography>
                  </Box>
                  <Box sx={{ height: 6, borderRadius: '3px', backgroundColor: '#E8EDF3', overflow: 'hidden', mb: 1.65 }}>
                    <Box sx={{ width: `${occupancyRate}%`, height: '100%', backgroundColor: '#16324F', borderRadius: '3px' }} />
                  </Box>

                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.15 }}>
                    {cabinBreakdown.map((row) => {
                      const pct = (value: number) => (row.total === 0 ? 0 : (value / row.total) * 100);
                      return (
                        <Box key={row.cabinType} sx={{ display: 'grid', gridTemplateColumns: '56px minmax(0, 1fr) 88px', alignItems: 'center', columnGap: 1.1 }}>
                          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.72rem' }}>
                            {cabinTypeLabel(row.cabinType)}
                          </Typography>
                          {row.total === 0 ? (
                            <Box sx={{ height: 8, borderRadius: '2px', backgroundColor: '#EDF1F5' }} />
                          ) : (
                            <Box
                              sx={{ display: 'flex', height: 8, borderRadius: '2px', overflow: 'hidden', backgroundColor: '#EDF1F5', gap: '1px' }}
                              title={`${row.available} available · ${row.occupied} occupied · ${row.maintenance} maintenance`}
                            >
                              {row.available > 0 && <Box sx={{ width: `${pct(row.available)}%`, backgroundColor: '#2DD4BF' }} />}
                              {row.occupied > 0 && <Box sx={{ width: `${pct(row.occupied)}%`, backgroundColor: '#16324F' }} />}
                              {row.maintenance > 0 && <Box sx={{ width: `${pct(row.maintenance)}%`, backgroundColor: '#F59E0B' }} />}
                            </Box>
                          )}
                          <Typography className="mono" sx={{ fontSize: '0.7rem', color: row.available > 0 ? 'text.primary' : 'text.disabled', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {row.available} / {row.total} free
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>

                  <Box sx={{ mt: 1.65, pt: 1.25, borderTop: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.68rem' }}>
                      Floor-level status and rates are on the cabin board.
                    </Typography>
                    <Button component={RouterLink} to="/cabins" size="small" variant="outlined" sx={{ minHeight: 27, fontSize: '0.7rem', px: 1 }}>
                      Open cabin board
                    </Button>
                  </Box>
                </>
              )}
            </Box>
          </Card>
        </Box>

        {/* Deeper lists share one ledger surface and switch via tabs */}
        <Card sx={{ overflow: 'hidden' }}>
          <Box sx={{ px: 2.15, pt: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem' }}>
              Ward, theatre &amp; activity
            </Typography>
            {watchLink && (
              <Button component={RouterLink} to={watchLink.to} size="small" endIcon={<ArrowRight size={13} />} sx={{ color: 'text.secondary', fontSize: '0.74rem' }}>
                {watchLink.label}
              </Button>
            )}
          </Box>
          <Box sx={{ px: 1.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Tabs
              value={watchTab}
              onChange={(_event, next: WatchTab) => setWatchTab(next)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
              aria-label="Ward, theatre and activity views"
              sx={{ minHeight: 42, '& .MuiTab-root': { minHeight: 42, fontSize: '0.76rem' } }}
            >
              <Tab value="operations" label={`Upcoming operations (${data.upcomingOperations.length})`} />
              <Tab value="admissions" label={`Recent admissions (${data.recentAdmissions.length})`} />
              <Tab value="activity" label="Recent activity" />
            </Tabs>
          </Box>

          <Box sx={{ px: 2.15, py: 1.1 }}>
            {watchTab === 'operations' &&
              (data.upcomingOperations.length === 0 ? (
                <WatchEmpty icon={Activity} text="No operations scheduled ahead." />
              ) : (
                data.upcomingOperations.slice(0, 6).map((operation, index) => (
                  <Box
                    key={operation.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.15,
                      py: 0.95,
                      borderBottom: index === Math.min(5, data.upcomingOperations.length - 1) ? 'none' : '1px solid #EDF1F5',
                    }}
                  >
                    <Box sx={{ width: 34, height: 36, border: '1px solid #DEE6EF', backgroundColor: '#F7F9FC', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <Typography component="span" sx={{ fontSize: 8.5, fontWeight: 700, textTransform: 'uppercase', color: '#0B7A70', lineHeight: 1.1, letterSpacing: '0.05em' }}>
                        {formatDate(operation.operationDate, 'MMM')}
                      </Typography>
                      <Typography component="span" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: 14, lineHeight: 1.15, color: 'text.primary' }}>
                        {formatDate(operation.operationDate, 'd')}
                      </Typography>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, fontSize: '0.79rem' }} noWrap title={operation.operationName}>
                        {operation.operationName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.69rem' }} noWrap>
                        {operation.patientName} · {doctorName(operation.doctorName)}
                      </Typography>
                    </Box>
                    <Box sx={{ display: { xs: 'none', sm: 'block' }, textAlign: 'right', flexShrink: 0, minWidth: 96 }}>
                      <Typography className="mono" sx={{ fontWeight: 600, color: 'text.primary', display: 'block', fontSize: '0.71rem' }}>
                        {formatDate(operation.operationDate, 'EEE d MMM')} · {formatTime(operation.startTime)}
                      </Typography>
                      <Typography className="mono" sx={{ color: 'text.secondary', fontSize: '0.67rem' }}>
                        {formatMoney(operation.cost, { compact: true })}
                      </Typography>
                    </Box>
                  </Box>
                ))
              ))}

            {watchTab === 'admissions' &&
              (data.recentAdmissions.length === 0 ? (
                <WatchEmpty icon={ClipboardPlus} text="No inpatient admissions yet." />
              ) : (
                data.recentAdmissions.slice(0, 6).map((admission, index) => (
                  <Box
                    key={admission.id}
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.1,
                      py: 0.9,
                      borderBottom: index === Math.min(5, data.recentAdmissions.length - 1) ? 'none' : '1px solid #EDF1F5',
                    }}
                  >
                    <Box sx={{ width: 30, height: 30, display: 'grid', placeItems: 'center', border: '1px solid #DEE6EF', backgroundColor: '#F7F9FC', color: '#16324F', fontSize: 10.5, fontWeight: 700, fontFamily: '"Manrope Variable", Manrope, sans-serif', flexShrink: 0 }}>
                      {initials(admission.patientName)}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35, fontSize: '0.79rem' }} noWrap>
                        {admission.patientName}
                      </Typography>
                      <Typography className="mono" variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: '0.68rem' }} noWrap>
                        {admission.cabinNumber} · {cabinTypeLabel(admission.cabinType)} · {formatDate(admission.admittedAt, 'd MMM')}
                      </Typography>
                    </Box>
                    <StatusChip status={admission.status} size="small" />
                  </Box>
                ))
              ))}

            {watchTab === 'activity' &&
              (data.recentActivity.length === 0 ? (
                <WatchEmpty icon={Clock3} text="No recorded activity yet." />
              ) : (
                <Box sx={{ py: 0.35 }}>
                  {data.recentActivity.slice(0, 5).map((item, index) => (
                    <Box key={item.id} sx={{ display: 'flex', gap: 1.1, pb: index === Math.min(4, data.recentActivity.length - 1) ? 0 : 0.95, position: 'relative' }}>
                      {index < Math.min(4, data.recentActivity.length - 1) && (
                        <Box sx={{ position: 'absolute', left: 3.5, top: 10, bottom: -2, width: '1px', backgroundColor: '#DEE6EF' }} />
                      )}
                      <Box sx={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: index === 0 ? '#0D9488' : '#FFFFFF', border: `2px solid ${index === 0 ? '#0D9488' : '#94A3B8'}`, mt: 0.65, flexShrink: 0, zIndex: 1 }} />
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontSize: '0.77rem', lineHeight: 1.45, color: 'text.primary' }} className="line-clamp-2">
                          {item.description}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15, fontSize: '0.68rem' }}>
                          {item.userName ?? 'System'} · {formatRelative(item.createdAt)}
                        </Typography>
                      </Box>
                    </Box>
                  ))}
                </Box>
              ))}
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
