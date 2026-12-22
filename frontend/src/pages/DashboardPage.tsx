import { Box, Button, Card, Skeleton, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import {
  ArrowRight,
  BedDouble,
  BedSingle,
  CalendarDays,
  CalendarPlus,
  Scissors,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState } from '../components/common/States';
import { useDocumentTitle } from '../hooks';
import { dashboardApi } from '../services/dashboard';
import type { DashboardAppointment, DashboardData, DashboardOperation } from '../types';
import { getErrorMessage } from '../utils/errors';
import { doctorName, formatDate, formatTime } from '../utils/format';
import { statusLabel, statusTone } from '../utils/status';

/* ------------------------------------------------------------------ */
/* Dashboard design tokens (aligned with the reference artwork while   */
/* keeping the Medora navy + medical teal brand palette).              */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const NAVY_SOFT = '#1D3853';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const TEAL_SOFT = '#E4F6F2';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';
// 1280px desktop uses a slightly more compact treatment than 1440px+ so all four
// metric labels stay on one line while preserving the reference layout.
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';
const wideDesktop = '@media (min-width: 1380px)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

const outlineButtonSx = {
  height: 44,
  px: 2.3,
  borderRadius: '9px',
  borderColor: '#0F9388',
  borderWidth: '1px',
  color: '#0B746C',
  backgroundColor: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  boxShadow: '0 1px 2px rgba(16, 38, 60, 0.04)',
  '& .MuiButton-startIcon': { mr: 0.9 },
  '&:hover': { borderColor: '#0B7A70', borderWidth: '1px', backgroundColor: '#F1FAF8' },
};

const solidButtonSx = {
  height: 44,
  px: 2.4,
  borderRadius: '9px',
  backgroundColor: '#0E9187',
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  boxShadow: '0 6px 16px rgba(14, 145, 135, 0.24)',
  '& .MuiButton-startIcon': { mr: 0.9 },
  '&:hover': { backgroundColor: '#0B7A70', boxShadow: '0 8px 20px rgba(14, 145, 135, 0.3)' },
};

const PILL_TONES: Record<string, { bg: string; color: string; dot: string }> = {
  success: { bg: '#E7F6EF', color: '#147A54', dot: '#189A68' },
  info: { bg: '#EAF2FF', color: '#2563EB', dot: '#3B82F6' },
  warning: { bg: '#FFF6E8', color: '#B45309', dot: '#D97706' },
  error: { bg: '#FDECEC', color: '#B91C1C', dot: '#DC2626' },
  neutral: { bg: '#F1F5F9', color: '#475569', dot: '#7C8BA1' },
  navy: { bg: '#EEF3F8', color: '#16324F', dot: '#16324F' },
};

function StatusPill({ status }: { status: string }) {
  const tone = PILL_TONES[statusTone(status)] ?? PILL_TONES.neutral;
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.65,
        height: 25,
        px: '8px',
        borderRadius: '5px',
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: '0.72rem',
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        [compactDesktop]: { height: 23, px: '7px', fontSize: '0.67rem' },
      }}
    >
      <Box component="span" aria-hidden sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />
      {statusLabel(status)}
    </Box>
  );
}

function PageHeading() {
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 2.25, flexWrap: 'wrap', mb: 2.75 }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            color: TEAL,
            fontFamily: FONT,
            fontSize: '0.7rem',
            fontWeight: 700,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            lineHeight: 1.4,
            mb: 1,
          }}
        >
          <Box component="span" aria-hidden sx={{ width: 22, height: 2, borderRadius: 1, backgroundColor: TEAL, display: 'inline-block' }} />
          Hospital operations
        </Typography>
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
          Dashboard
        </Typography>
        <Typography sx={{ color: MUTED, fontSize: '0.94rem', mt: 0.95, lineHeight: 1.5 }}>
          A real-time view of today&apos;s hospital operations.
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, flexWrap: 'wrap', maxWidth: '100%' }}>
        <Button component={RouterLink} to="/appointments?new=1" variant="outlined" startIcon={<CalendarPlus size={17} />} sx={outlineButtonSx}>
          Book appointment
        </Button>
        <Button component={RouterLink} to="/admissions?new=1" variant="contained" disableElevation startIcon={<BedDouble size={17} />} sx={solidButtonSx}>
          Admit patient
        </Button>
      </Box>
    </Box>
  );
}

interface StatCard {
  label: string;
  value: number;
  icon: LucideIcon;
  to: string;
  accent?: boolean;
}

function MetricCards({ stats }: { stats: StatCard[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' },
        gap: { xs: 1.5, sm: '20px' },
        mb: { xs: 2, sm: '22px' },
      }}
    >
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <Box
            key={stat.label}
            component={RouterLink}
            to={stat.to}
            aria-label={`${stat.label}: ${stat.value}. Open details`}
            sx={{
              ...cardSx,
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              minHeight: 108,
              px: '18px',
              py: '20px',
              [compactDesktop]: { gap: 1.25, minHeight: 94, px: '13px', py: '16px' },
              overflow: 'hidden',
              textDecoration: 'none',
              color: 'inherit',
              transition: 'transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease',
              '&:hover': {
                borderColor: '#C4E3DE',
                transform: 'translateY(-1px)',
                boxShadow: '0 2px 4px rgba(16, 38, 60, 0.04), 0 14px 30px rgba(16, 38, 60, 0.07)',
              },
              '&:focus-visible': { outline: `2px solid ${TEAL}`, outlineOffset: 2 },
            }}
          >
            {stat.accent && (
              <Box component="span" aria-hidden sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: TEAL }} />
            )}
            <Box
              aria-hidden
              sx={{
                width: 56,
                height: 56,
                borderRadius: '14px',
                backgroundColor: TEAL_SOFT,
                color: TEAL,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                [compactDesktop]: { width: 46, height: 46, borderRadius: '12px' },
              }}
            >
              <Icon size={27} strokeWidth={1.9} />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography
                component="div"
                sx={{
                  fontFamily: FONT,
                  fontWeight: 700,
                  fontSize: '0.875rem',
                  color: NAVY_SOFT,
                  lineHeight: 1.35,
                  whiteSpace: 'nowrap',
                  [compactDesktop]: { fontSize: '0.745rem' },
                }}
              >
                {stat.label}
              </Typography>
              <Typography
                component="div"
                sx={{
                  fontFamily: FONT,
                  fontWeight: 800,
                  fontSize: '2rem',
                  lineHeight: 1.12,
                  letterSpacing: '-0.03em',
                  color: NAVY,
                  mt: 0.45,
                  fontVariantNumeric: 'tabular-nums',
                  [compactDesktop]: { fontSize: '1.62rem', mt: 0.3 },
                }}
              >
                {stat.value}
              </Typography>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

function AppointmentsCard({ appointments }: { appointments: DashboardAppointment[] }) {
  const rows = appointments.slice(0, 4);
  return (
    <Card sx={{ ...cardSx, display: 'flex', flexDirection: 'column', overflow: 'hidden', height: '100%', minWidth: 0 }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: { xs: 1, sm: 1.5 },
          px: { xs: 2, sm: '22px' },
          pt: { xs: 1.8, sm: 2.05 },
          pb: { xs: 1.35, sm: 1.5 },
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <CalendarDays size={22} strokeWidth={1.9} style={{ color: TEAL, flexShrink: 0 }} aria-hidden />
          <Typography component="h2" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: { xs: '0.95rem', sm: '1.22rem' }, letterSpacing: '-0.018em', color: NAVY }}>
            Today&apos;s appointments
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to="/appointments"
          endIcon={<ArrowRight size={17} />}
          sx={{
            color: TEAL_DARK,
            fontWeight: 700,
            fontSize: { xs: '0.74rem', sm: '0.85rem' },
            px: 0.75,
            py: 0.4,
            minWidth: 0,
            whiteSpace: 'nowrap',
            '& .MuiButton-endIcon': { ml: 0.5, transition: 'transform 140ms ease' },
            '&:hover': { backgroundColor: 'transparent', color: '#075E57', '& .MuiButton-endIcon': { transform: 'translateX(2px)' } },
          }}
        >
          View schedule
        </Button>
      </Box>

      {rows.length === 0 ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 300 }}>
          <EmptyState icon={CalendarDays} title="No appointments scheduled today" description="Booked visits for today will appear in this schedule." compact />
        </Box>
      ) : (
        <>
        <TableContainer sx={{ display: { xs: 'none', sm: 'block' }, px: { xs: '12px', sm: '18px' }, pb: 1.5, flex: 1, [compactDesktop]: { px: '12px' } }}>
          <Table
            aria-label="Today's appointments"
            sx={{
              minWidth: { xs: 540, lg: 520 },
              tableLayout: 'fixed',
              borderCollapse: 'separate',
              borderSpacing: 0,
              '& .MuiTableCell-root': { border: 0, fontFamily: 'inherit' },
            }}
          >
            <TableHead>
              <TableRow>
                {[
                  { label: 'Time', width: '13%', align: 'left' as const },
                  { label: 'Patient', width: '24%', align: 'left' as const },
                  { label: 'Doctor', width: '24%', align: 'left' as const },
                  { label: 'Purpose', width: '22%', align: 'left' as const },
                  { label: 'Status', width: '17%', align: 'right' as const },
                ].map((col, index) => (
                  <TableCell
                    key={col.label}
                    align={col.align}
                    sx={{
                      width: col.width,
                      py: '10px',
                      pl: index === 0 ? '14px' : '10px',
                      pr: index === 4 ? '12px' : '10px',
                      [compactDesktop]: { pl: index === 0 ? '11px' : '7px', pr: index === 4 ? '10px' : '7px' },
                      backgroundColor: '#F4F8FB',
                      color: '#5E7186',
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.68rem',
                      letterSpacing: '0.075em',
                      textTransform: 'uppercase',
                      lineHeight: 1.3,
                      ...(index === 0 && { borderTopLeftRadius: '7px', borderBottomLeftRadius: '7px' }),
                      ...(index === 4 && { borderTopRightRadius: '7px', borderBottomRightRadius: '7px' }),
                    }}
                  >
                    {col.label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((appointment, index) => (
                <TableRow
                  key={appointment.id}
                  sx={{
                    '& td': {
                      py: { xs: '13px', sm: '16px' },
                      [wideDesktop]: { py: '18px' },
                      pl: '10px',
                      pr: '10px',
                      verticalAlign: 'middle',
                      borderBottom: index === rows.length - 1 ? 0 : '1px solid #EDF2F7',
                      [compactDesktop]: { pl: '7px', pr: '7px' },
                    },
                    '& td:first-of-type': { pl: '14px', [compactDesktop]: { pl: '11px' } },
                    '& td:last-of-type': { pr: '12px', [compactDesktop]: { pr: '10px' } },
                    '&:hover td': { backgroundColor: '#FAFCFE' },
                  }}
                >
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '0.85rem', color: NAVY, lineHeight: 1.35, [compactDesktop]: { fontSize: '0.79rem' } }}>
                      {formatTime(appointment.startTime)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography title={appointment.patientName} sx={{ fontWeight: 700, fontSize: '0.85rem', color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.8rem' } }}>
                      {appointment.patientName}
                    </Typography>
                    <Typography className="mono" sx={{ fontSize: '0.69rem', color: '#7B8DA1', mt: '3px', lineHeight: 1.3, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.64rem' } }}>
                      {appointment.patientCode}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography title={doctorName(appointment.doctorName)} sx={{ fontWeight: 600, fontSize: '0.83rem', color: NAVY, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.77rem' } }}>
                      {doctorName(appointment.doctorName)}
                    </Typography>
                    <Typography title={appointment.departmentName} sx={{ fontSize: '0.74rem', color: MUTED, mt: '3px', lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.69rem' } }}>
                      {appointment.departmentName}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography
                      title={appointment.reason}
                      sx={{
                        fontSize: '0.79rem',
                        color: '#334E68',
                        lineHeight: 1.45,
                        [compactDesktop]: { fontSize: '0.73rem' },
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {appointment.reason}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <StatusPill status={appointment.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <Box
          component="ul"
          aria-label="Today's appointments"
          sx={{ display: { xs: 'flex', sm: 'none' }, flexDirection: 'column', listStyle: 'none', m: 0, mt: 0.25, px: 2, pb: 1, flex: 1 }}
        >
          {rows.map((appointment, index) => (
            <Box
              component="li"
              key={appointment.id}
              sx={{ py: 1.45, borderBottom: index === rows.length - 1 ? 0 : '1px solid #EDF2F7' }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 0.65 }}>
                <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '0.82rem', color: TEAL_DARK, lineHeight: 1.35 }}>
                  {formatTime(appointment.startTime)}
                </Typography>
                <StatusPill status={appointment.status} />
              </Box>
              <Typography sx={{ fontWeight: 700, fontSize: '0.84rem', color: NAVY, lineHeight: 1.35 }}>
                {appointment.patientName}
                <Box component="span" className="mono" sx={{ color: '#7B8DA1', fontWeight: 500, fontSize: '0.67rem', ml: 0.7 }}>
                  {appointment.patientCode}
                </Box>
              </Typography>
              <Typography sx={{ fontSize: '0.75rem', color: MUTED, mt: '3px', lineHeight: 1.4 }}>
                {doctorName(appointment.doctorName)} · {appointment.departmentName}
              </Typography>
              <Typography sx={{ fontSize: '0.75rem', color: '#334E68', mt: '3px', lineHeight: 1.45 }}>
                {appointment.reason}
              </Typography>
            </Box>
          ))}
        </Box>
        </>
      )}
    </Card>
  );
}

function CabinOccupancyCard({ data }: { data: DashboardData }) {
  const { availableCabins: available, occupiedCabins: occupied, maintenanceCabins: maintenance, totalCabins: total } = data.metrics;
  const rate = total > 0 ? Math.round((occupied / total) * 100) : 0;
  const fraction = total > 0 ? Math.min(1, occupied / total) : 0;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  const legend = [
    { label: 'Available', value: available, color: NAVY },
    { label: 'Occupied', value: occupied, color: '#12A398' },
    { label: 'Maintenance', value: maintenance, color: '#C7D4E0' },
  ];

  return (
    <Card sx={{ ...cardSx, minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', px: { xs: 2, sm: '22px' }, pt: 2.1, pb: 0.65 }}>
        <BedDouble size={22} strokeWidth={1.9} style={{ color: TEAL }} aria-hidden />
        <Typography component="h2" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: { xs: '1rem', sm: '1.22rem' }, letterSpacing: '-0.018em', color: NAVY }}>
          Cabin occupancy
        </Typography>
      </Box>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 2.25,
          px: { xs: 2, sm: '22px' },
          pt: 1.05,
          pb: 2.2,
          [compactDesktop]: { gap: 1.5 },
        }}
      >
        <Box
          sx={{
            position: 'relative',
            width: { xs: 132, sm: 150 },
            height: { xs: 132, sm: 150 },
            flexShrink: 0,
            [compactDesktop]: { width: 128, height: 128 },
          }}
        >
          <svg
            viewBox="0 0 160 160"
            width="100%"
            height="100%"
            role="img"
            aria-label={`Cabin occupancy: ${rate}% occupied. ${available} available, ${occupied} occupied, ${maintenance} maintenance.`}
          >
            <circle cx="80" cy="80" r={radius} fill="none" stroke="#E7EEF3" strokeWidth="17" />
            {fraction > 0 && (
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke="#12A398"
                strokeWidth="17"
                strokeLinecap={fraction >= 0.995 ? 'butt' : 'round'}
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - fraction)}
                transform="rotate(-90 80 80)"
                style={{ transition: 'stroke-dashoffset 500ms ease' }}
              />
            )}
          </svg>
          <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
            <Typography
              component="div"
              sx={{
                fontFamily: FONT,
                fontWeight: 800,
                fontSize: { xs: '1.7rem', sm: '1.9rem' },
                lineHeight: 1.05,
                letterSpacing: '-0.03em',
                color: NAVY,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {rate}%
            </Typography>
            <Typography component="div" sx={{ fontSize: '0.78rem', color: MUTED, mt: 0.45, fontWeight: 500 }}>
              Occupied
            </Typography>
          </Box>
        </Box>

        <Box aria-hidden sx={{ width: '1px', alignSelf: 'stretch', my: 1.15, backgroundColor: '#E7EEF3', display: { xs: 'none', sm: 'block' }, flexShrink: 0 }} />

        <Box component="dl" sx={{ flex: 1, minWidth: 0, m: 0, display: 'flex', flexDirection: 'column', gap: 1.65, [compactDesktop]: { gap: 1.25 } }}>
          {legend.map((row) => (
            <Box key={row.label} sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
              <Box component="dt" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.05, m: 0, fontSize: { xs: '0.8rem', sm: '0.85rem' }, color: '#334E68', fontWeight: 500, whiteSpace: 'nowrap', [compactDesktop]: { fontSize: '0.78rem' } }}>
                <Box component="span" aria-hidden sx={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: row.color, flexShrink: 0 }} />
                {row.label}
              </Box>
              <Typography component="dd" sx={{ m: 0, fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1rem', sm: '1.08rem' }, color: NAVY, fontVariantNumeric: 'tabular-nums', lineHeight: 1.2 }}>
                {row.value}
              </Typography>
            </Box>
          ))}
        </Box>
      </Box>
    </Card>
  );
}

function UpcomingOperationCard({ operations }: { operations: DashboardOperation[] }) {
  // The panel highlights the next scheduled procedure; the full list lives on Operations.
  const nextOperation = operations[0] ?? null;

  return (
    <Card sx={{ ...cardSx, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '10px', px: { xs: 2, sm: '22px' }, pt: 2.1, pb: 1.15, [compactDesktop]: { px: '16px' } }}>
        <Scissors size={22} strokeWidth={1.9} style={{ color: TEAL }} aria-hidden />
        <Typography component="h2" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: { xs: '1rem', sm: '1.22rem' }, letterSpacing: '-0.018em', color: NAVY }}>
          Upcoming operations
        </Typography>
      </Box>

      {!nextOperation ? (
        <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', px: 2.25, pb: 2.4, minHeight: 96 }}>
          <Typography sx={{ fontSize: '0.8125rem', color: MUTED }}>No operations scheduled ahead.</Typography>
        </Box>
      ) : (
        <Box sx={{ px: { xs: 2, sm: '22px' }, pb: 2.25, pt: 0.35, flex: 1, display: 'flex', alignItems: 'center', [compactDesktop]: { px: '16px' } }}>
          <Box
            component={RouterLink}
            to="/operations"
            aria-label={`Next operation: ${nextOperation.operationName} on ${formatDate(nextOperation.operationDate, 'd MMM yyyy')} at ${formatTime(nextOperation.startTime)}. Open operations`}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              width: '100%',
              p: '6px',
              m: '-6px',
              [compactDesktop]: { gap: '10px' },
              borderRadius: '10px',
              textDecoration: 'none',
              color: 'inherit',
              transition: 'background-color 140ms ease',
              '&:hover': { backgroundColor: '#F5FAF9' },
              '&:focus-visible': { outline: `2px solid ${TEAL}`, outlineOffset: 2 },
            }}
          >
            <Box
              aria-hidden
              sx={{
                width: 54,
                height: 58,
                borderRadius: '12px',
                [compactDesktop]: { width: 46, height: 50, borderRadius: '10px' },
                backgroundColor: TEAL_SOFT,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Typography component="span" sx={{ fontFamily: FONT, fontSize: '0.58rem', fontWeight: 800, letterSpacing: '0.07em', color: '#0B8278', lineHeight: 1.1, textTransform: 'uppercase' }}>
                {formatDate(nextOperation.operationDate, 'MMM')}
              </Typography>
              <Typography component="span" sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '1.28rem', lineHeight: 1.1, color: '#0B6E66', mt: '2px' }}>
                {formatDate(nextOperation.operationDate, 'd')}
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography
                title={nextOperation.operationName}
                sx={{
                  fontFamily: FONT,
                  fontWeight: 700,
                  fontSize: '0.87rem',
                  lineHeight: 1.42,
                  color: NAVY,
                  [compactDesktop]: { fontSize: '0.79rem' },
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {nextOperation.operationName}
              </Typography>
              <Typography sx={{ fontSize: '0.77rem', color: MUTED, mt: '4px', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: { xs: 'normal', sm: 'nowrap' }, [compactDesktop]: { fontSize: '0.7rem' } }}>
                {nextOperation.patientName} · {doctorName(nextOperation.doctorName)}
              </Typography>
            </Box>
            <Box
              component="span"
              sx={{
                flexShrink: 0,
                px: '11px',
                py: '7px',
                borderRadius: '7px',
                border: `1px solid ${BORDER}`,
                backgroundColor: '#F7FAFC',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: '0.76rem',
                color: NAVY,
                whiteSpace: 'nowrap',
                lineHeight: 1.2,
                [compactDesktop]: { px: '8px', py: '5px', fontSize: '0.69rem' },
              }}
            >
              {formatTime(nextOperation.startTime)}
            </Box>
          </Box>
        </Box>
      )}
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <Box>
      <Skeleton variant="text" width={140} height={16} />
      <Skeleton variant="text" width={230} height={42} sx={{ mt: 0.6 }} />
      <Skeleton variant="text" width={310} height={20} sx={{ mt: 0.4 }} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: '20px', mt: 3.25 }}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} variant="rounded" height={108} sx={{ borderRadius: '14px' }} />
        ))}
      </Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.5fr) minmax(0, 1fr)' }, gap: '18px', mt: '20px' }}>
        <Skeleton variant="rounded" height={430} sx={{ borderRadius: '14px' }} />
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: '1fr' }, gap: '18px' }}>
          <Skeleton variant="rounded" height={210} sx={{ borderRadius: '14px' }} />
          <Skeleton variant="rounded" height={202} sx={{ borderRadius: '14px' }} />
        </Box>
      </Box>
    </Box>
  );
}

export default function DashboardPage() {
  useDocumentTitle('Dashboard');
  // Shares the default 30-day query cache with the Analytics page; every number below is live.
  const params = { range: '30d' as const };
  const query = useQuery({
    queryKey: ['dashboard', params],
    queryFn: () => dashboardApi.get(params),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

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
        <PageHeading />
        <Card sx={cardSx}>
          <ErrorState title="The dashboard could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      </Box>
    );
  }

  const data = query.data as DashboardData;
  const stats: StatCard[] = [
    { label: 'Total patients', value: data.metrics.totalPatients, icon: Users, to: '/patients', accent: true },
    { label: "Today's appointments", value: data.metrics.todaysAppointments, icon: CalendarDays, to: '/appointments' },
    { label: 'Admitted patients', value: data.metrics.admittedPatients, icon: BedSingle, to: '/admissions' },
    { label: 'Available cabins', value: data.metrics.availableCabins, icon: BedDouble, to: '/cabins' },
  ];

  return (
    <Box className="page-enter">
      <PageHeading />

      <MetricCards stats={stats} />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.5fr) minmax(0, 1fr)' },
          gap: '18px',
          alignItems: 'stretch',
        }}
      >
        <AppointmentsCard appointments={data.todayAppointments} />

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: '1fr' },
            gridTemplateRows: { lg: 'auto 1fr' },
            gap: '18px',
            minWidth: 0,
          }}
        >
          <CabinOccupancyCard data={data} />
          <UpcomingOperationCard operations={data.upcomingOperations} />
        </Box>
      </Box>
    </Box>
  );
}
