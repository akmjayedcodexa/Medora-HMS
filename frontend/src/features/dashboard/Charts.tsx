import { Box, Typography, useMediaQuery } from '@mui/material';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { BedDouble, CalendarX2, ReceiptText, UserPlus } from 'lucide-react';
import type { DashboardData } from '../../types';
import { cabinTypeLabel } from '../../utils/format';
import { formatMoney } from '../../utils/money';
import { EmptyState } from '../../components/common/States';

interface TooltipEntry {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | PropertyKey;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  money?: boolean;
  totalRow?: boolean;
}

function ChartTooltip({ active, payload, label, money = false, totalRow = false }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const labelDate = typeof label === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(label) ? format(parseISO(label), 'EEE, d MMM yyyy') : label;
  return (
    <Box
      sx={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #E2E8F0',
        borderRadius: '10px',
        boxShadow: '0 12px 28px rgba(16, 24, 40, 0.14)',
        px: 1.5,
        py: 1.1,
        minWidth: 150,
      }}
    >
      <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: 'text.primary', mb: 0.55, fontSize: 12 }}>
        {labelDate}
      </Typography>
      {totalRow && payload[0]?.payload?.total !== undefined && (
        <Typography variant="caption" sx={{ display: 'block', color: 'text.secondary', mb: 0.4 }}>
          Total appointments: <strong style={{ color: '#162337' }}>{String(payload[0].payload.total)}</strong>
        </Typography>
      )}
      {payload.map((entry) => (
        <Box key={String(entry.dataKey ?? entry.name)} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, py: 0.12 }}>
          <Box sx={{ width: 7, height: 7, borderRadius: '2px', backgroundColor: entry.color, flexShrink: 0 }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', flex: 1 }}>
            {entry.name}
          </Typography>
          <Typography variant="caption" className="mono" sx={{ fontWeight: 700, color: 'text.primary', ml: 1.5 }}>
            {money ? formatMoney(String(entry.value ?? 0)) : String(entry.value ?? 0)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

const axisTick = { fill: '#64748B', fontSize: 11.5, fontWeight: 500 };

function dayTick(date: string, days: number): string {
  try {
    return format(parseISO(date), days > 45 ? 'd MMM' : 'd MMM');
  } catch {
    return date;
  }
}

function ChartLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 16px', mb: 1.25, pl: 0.25 }}>
      {items.map((item) => (
        <Box key={item.label} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7 }}>
          <Box sx={{ width: 8, height: 8, borderRadius: '2.5px', backgroundColor: item.color }} />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11.5, fontWeight: 500 }}>
            {item.label}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

export function RegistrationChart({ data, days }: { data: DashboardData['charts']['patientRegistrations']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + point.count, 0);
  if (total === 0) {
    return (
      <EmptyState
        icon={UserPlus}
        title="No patient registrations in this period"
        description="New registrations recorded during the selected range will be charted here."
        compact
      />
    );
  }
  return (
    <Box sx={{ width: '100%', height: 252 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="registrationFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0D9488" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#0D9488" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#E8EEF5" />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => dayTick(value, days)}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            minTickGap={days > 45 ? 44 : 26}
            dy={6}
          />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ stroke: '#CBD5E1', strokeWidth: 1, strokeDasharray: '3 3' }}
            content={<ChartTooltip />}
          />
          <Area
            type="monotone"
            dataKey="count"
            name="New patients"
            stroke="#0D9488"
            strokeWidth={2.2}
            fill="url(#registrationFill)"
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: '#FFFFFF', fill: '#0D9488' }}
            isAnimationActive={!reduceMotion}
            animationDuration={550}
          />
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}

export function AppointmentsChart({ data, days }: { data: DashboardData['charts']['appointments']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + point.total, 0);
  if (total === 0) {
    return (
      <EmptyState
        icon={CalendarX2}
        title="No appointments in this period"
        description="Booked, completed and cancelled appointments will be summarised by day."
        compact
      />
    );
  }
  const chartData = data.map((point) => ({
    ...point,
    other: Math.max(0, point.total - point.completed - point.cancelled),
  }));
  return (
    <Box sx={{ width: '100%' }}>
      <ChartLegend
        items={[
          { label: 'Completed', color: '#0D9488' },
          { label: 'Scheduled / other', color: '#2563EB' },
          { label: 'Cancelled', color: '#F87171' },
        ]}
      />
      <Box sx={{ width: '100%', height: 224 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 4, right: 6, left: -22, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#E8EEF5" />
            <XAxis
              dataKey="date"
              tickFormatter={(value: string) => dayTick(value, days)}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              minTickGap={days > 45 ? 44 : 26}
              dy={6}
            />
            <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} width={42} />
            <Tooltip
              cursor={{ fill: 'rgba(22, 50, 79, 0.04)' }}
              content={<ChartTooltip totalRow />}
            />
            <Bar dataKey="completed" name="Completed" stackId="appointments" fill="#0D9488" maxBarSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
            <Bar dataKey="other" name="Scheduled / other" stackId="appointments" fill="#2563EB" maxBarSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
            <Bar dataKey="cancelled" name="Cancelled" stackId="appointments" fill="#F87171" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
          </BarChart>
        </ResponsiveContainer>
      </Box>
    </Box>
  );
}

export function RevenueChart({ data, days }: { data: DashboardData['charts']['revenue']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + Number(point.collected), 0);
  if (total === 0) {
    return (
      <EmptyState
        icon={ReceiptText}
        title="No payments collected in this period"
        description="Once invoices are paid, daily collected revenue will appear here."
        compact
      />
    );
  }
  const chartData = data.map((point) => ({ date: point.date, collected: Number(point.collected) }));
  return (
    <Box sx={{ width: '100%', height: 252 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }} barCategoryGap="30%">
          <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="#E8EEF5" />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => dayTick(value, days)}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            minTickGap={days > 45 ? 44 : 26}
            dy={6}
          />
          <YAxis
            tickFormatter={(value: number) => (value >= 1000 ? `¥${Math.round(value / 1000)}k` : `¥${value}`)}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <Tooltip cursor={{ fill: 'rgba(22, 50, 79, 0.04)' }} content={<ChartTooltip money />} />
          <Bar
            dataKey="collected"
            name="Collected"
            fill="#16324F"
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
            isAnimationActive={!reduceMotion}
            animationDuration={550}
          />
        </BarChart>
      </ResponsiveContainer>
    </Box>
  );
}

export function CabinOccupancyChart({ data }: { data: DashboardData['charts']['cabinOccupancy'] }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, row) => sum + row.total, 0);
  if (total === 0) {
    return (
      <EmptyState
        icon={BedDouble}
        title="No cabins configured"
        description="Add cabins to see live occupancy by cabin type."
        compact
      />
    );
  }
  const chartData = data.map((row) => ({
    name: cabinTypeLabel(row.cabinType),
    Available: row.available,
    Occupied: row.occupied,
    Maintenance: row.maintenance,
  }));
  return (
    <Box sx={{ width: '100%' }}>
      <ChartLegend
        items={[
          { label: 'Available', color: '#2DD4BF' },
          { label: 'Occupied', color: '#16324F' },
          { label: 'Maintenance', color: '#F59E0B' },
        ]}
      />
      <Box sx={{ width: '100%', height: 224 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} layout="vertical" margin={{ top: 2, right: 14, left: 2, bottom: 0 }} barCategoryGap="26%">
            <CartesianGrid strokeDasharray="3 4" horizontal={false} stroke="#E8EEF5" />
            <XAxis type="number" allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" tick={{ ...axisTick, fontSize: 12, fill: '#162337', fontWeight: 600 }} tickLine={false} axisLine={false} width={64} />
            <Tooltip cursor={{ fill: 'rgba(22, 50, 79, 0.035)' }} content={<ChartTooltip />} />
            <Bar dataKey="Available" stackId="cabins" fill="#2DD4BF" barSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
            <Bar dataKey="Occupied" stackId="cabins" fill="#16324F" barSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
            <Bar dataKey="Maintenance" stackId="cabins" fill="#F59E0B" radius={[0, 4, 4, 0]} barSize={22} isAnimationActive={!reduceMotion} animationDuration={500} />
          </BarChart>
        </ResponsiveContainer>
      </Box>
    </Box>
  );
}
