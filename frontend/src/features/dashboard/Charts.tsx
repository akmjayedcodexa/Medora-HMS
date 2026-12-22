import { Box, Typography, useMediaQuery } from '@mui/material';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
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

/* Chart palette aligned with the Analytics reference and Medora branding. */
const TEAL = '#12A594';
const NAVY = '#16324F';
const BLUE = '#2F6FED';
const CORAL = '#E06565';
const ORANGE = '#D98218';
const GRID = '#E3E9F0';
const TICK = '#64748B';
const AXIS_TEXT = '#5B6E84';
const CAPTION_FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';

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
  totalLabel?: string;
}

function ChartTooltip({ active, payload, label, money = false, totalLabel }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const visible = payload.filter((entry) => entry.dataKey !== 'summaryPad' && entry.value !== undefined && entry.value !== null);
  if (visible.length === 0) return null;
  const labelDate =
    typeof label === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(label) ? format(parseISO(label), 'EEE, d MMM yyyy') : label;
  const totalValue = visible[0]?.payload?.total;

  return (
    <Box
      sx={{
        backgroundColor: '#FFFFFF',
        border: '1px solid #E2EAF1',
        borderRadius: '10px',
        boxShadow: '0 12px 30px rgba(16, 38, 60, 0.14), 0 2px 6px rgba(16, 38, 60, 0.05)',
        px: 1.45,
        py: 1.15,
        minWidth: 152,
      }}
    >
      <Typography component="div" sx={{ fontFamily: CAPTION_FONT, fontWeight: 700, fontSize: '0.76rem', color: NAVY, mb: 0.75, lineHeight: 1.3 }}>
        {labelDate}
      </Typography>
      {totalLabel && totalValue !== undefined && (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, pb: 0.65, mb: 0.55, borderBottom: '1px solid #EDF2F7' }}>
          <Typography component="span" sx={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 500 }}>
            {totalLabel}
          </Typography>
          <Typography component="span" sx={{ fontFamily: CAPTION_FONT, fontWeight: 800, fontSize: '0.74rem', color: NAVY }}>
            {String(totalValue)}
          </Typography>
        </Box>
      )}
      {visible.map((entry) => (
        <Box key={String(entry.dataKey ?? entry.name)} sx={{ display: 'flex', alignItems: 'center', gap: 0.85, py: 0.2 }}>
          <Box component="span" aria-hidden sx={{ width: 8, height: 8, borderRadius: '2px', backgroundColor: entry.color ?? TICK, flexShrink: 0 }} />
          <Typography component="span" sx={{ fontSize: '0.73rem', color: '#5E7186', flex: 1, lineHeight: 1.35 }}>
            {entry.name}
          </Typography>
          <Typography component="span" sx={{ fontFamily: CAPTION_FONT, fontWeight: 700, fontSize: '0.75rem', color: NAVY, ml: 1.5, whiteSpace: 'nowrap' }}>
            {money ? formatMoney(String(entry.value ?? 0)) : String(entry.value ?? 0)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

const axisTick = { fill: TICK, fontSize: 10.8, fontWeight: 500 };

function dayTick(date: string): string {
  try {
    return format(parseISO(date), 'd MMM');
  } catch {
    return date;
  }
}

/** Pick evenly spaced, readable date ticks that always include the first and last day. */
function buildDateTicks(data: { date: string }[], desired: number): string[] {
  if (data.length === 0) return [];
  const count = Math.min(data.length, Math.max(2, desired));
  if (count >= data.length) return data.map((point) => point.date);
  const indices = new Set<number>();
  for (let index = 0; index < count; index += 1) {
    indices.add(Math.round((index * (data.length - 1)) / (count - 1)));
  }
  return Array.from(indices)
    .sort((a, b) => a - b)
    .map((index) => data[index].date);
}

function useDateTicks(data: { date: string }[]): string[] {
  const isNarrow = useMediaQuery('(max-width: 599.95px)');
  const isCompact = useMediaQuery('(max-width: 1379.95px)');
  const manyDays = data.length > 21;
  const desired = isNarrow
    ? data.length <= 7
      ? data.length
      : 5
    : manyDays
      ? isCompact
        ? 8
        : 10
      : Math.min(data.length, 6);
  return buildDateTicks(data, desired);
}

function ChartLegend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '2px 18px', minHeight: 22, mb: '2px', flexShrink: 0 }}>
      {items.map((item) => (
        <Box component="span" key={item.label} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.85 }}>
          <Box component="span" aria-hidden sx={{ width: 9, height: 9, borderRadius: '2px', backgroundColor: item.color, flexShrink: 0 }} />
          <Typography component="span" sx={{ fontSize: '0.75rem', color: '#334E68', fontWeight: 600, lineHeight: 1.25 }}>
            {item.label}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

/** Rotated y-axis title placed beside the plot so every chart shares the same clean frame. */
function AxisTitle({ children }: { children: string }) {
  return (
    <Box aria-hidden sx={{ width: 18, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Typography
        component="span"
        sx={{
          transform: 'rotate(-90deg)',
          whiteSpace: 'nowrap',
          fontFamily: CAPTION_FONT,
          fontSize: '0.67rem',
          fontWeight: 600,
          color: AXIS_TEXT,
          lineHeight: 1,
        }}
      >
        {children}
      </Typography>
    </Box>
  );
}

function EmptyChart({ icon, title, description }: { icon: typeof UserPlus; title: string; description: string }) {
  return (
    <Box sx={{ height: '100%', minHeight: 150, display: 'grid', placeItems: 'center' }}>
      <EmptyState icon={icon} title={title} description={description} compact />
    </Box>
  );
}

function revenueAxis(maxValue: number): { top: number; ticks: number[] } {
  if (!(maxValue > 0)) return { top: 32000, ticks: [0, 8000, 16000, 24000, 32000] };
  const rough = maxValue / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const multipliers = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  const step = (multipliers.find((value) => value >= normalized - 1e-9) ?? 10) * magnitude;
  const top = Math.ceil(maxValue / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= top + 1e-6; value += step) ticks.push(Math.round(value));
  return { top, ticks };
}

function compactMoneyTick(value: number): string {
  if (value === 0) return '¥0';
  if (value >= 1000) {
    const thousands = value / 1000;
    return `¥${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `¥${value}`;
}

const tooltipWrapperStyle = { outline: 'none', zIndex: 20 };

/* ------------------------------------------------------------------ */
/* Patient registrations — teal bars per day                           */
/* ------------------------------------------------------------------ */
export function RegistrationChart({ data, days }: { data: DashboardData['charts']['patientRegistrations']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + point.count, 0);
  if (total === 0) {
    return (
      <EmptyChart
        icon={UserPlus}
        title="No patient registrations in this period"
        description="New registrations recorded during the selected range will be charted here."
      />
    );
  }
  const maxCount = Math.max(...data.map((point) => point.count), 0);
  const upper = Math.max(4, Math.ceil(maxCount));
  const dateTicks = useDateTicks(data);
  return (
    <Box sx={{ width: '100%', height: '100%' }}>
      <Box sx={{ display: 'flex', height: '100%', minHeight: 0 }}>
        <AxisTitle>Registrations</AxisTitle>
        <Box sx={{ flex: 1, minWidth: 0, height: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 18, left: 0, bottom: 0 }} barCategoryGap="24%">
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={GRID} />
              <XAxis
                dataKey="date"
                ticks={dateTicks}
                interval={0}
                tickFormatter={dayTick}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis
                allowDecimals={false}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={26}
                domain={[0, upper]}
                tickCount={5}
              />
              <Tooltip
                cursor={{ fill: 'rgba(18, 165, 148, 0.07)' }}
                wrapperStyle={tooltipWrapperStyle}
                content={<ChartTooltip />}
              />
              <Bar
                dataKey="count"
                name="New registrations"
                fill={TEAL}
                radius={[3, 3, 0, 0]}
                maxBarSize={11}
                isAnimationActive={!reduceMotion}
                animationDuration={520}
              />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/* Appointment activity — stacked completed / scheduled / cancelled    */
/* ------------------------------------------------------------------ */
export function AppointmentsChart({ data, days }: { data: DashboardData['charts']['appointments']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + point.total, 0);
  if (total === 0) {
    return (
      <EmptyChart
        icon={CalendarX2}
        title="No appointments in this period"
        description="Booked, completed and cancelled appointments will be summarised by day."
      />
    );
  }
  const chartData = data.map((point) => ({
    ...point,
    other: Math.max(0, point.total - point.completed - point.cancelled),
  }));
  const dateTicks = useDateTicks(data);
  return (
    <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <ChartLegend
        items={[
          { label: 'Completed', color: TEAL },
          { label: 'Scheduled / other', color: BLUE },
          { label: 'Cancelled', color: CORAL },
        ]}
      />
      <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <AxisTitle>Appointments</AxisTitle>
        <Box sx={{ flex: 1, minWidth: 0, height: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 6, right: 18, left: 0, bottom: 0 }} barCategoryGap="24%">
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={GRID} />
              <XAxis
                dataKey="date"
                ticks={dateTicks}
                interval={0}
                tickFormatter={dayTick}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} width={26} tickCount={5} />
              <Tooltip
                cursor={{ fill: 'rgba(22, 50, 79, 0.045)' }}
                wrapperStyle={tooltipWrapperStyle}
                content={<ChartTooltip totalLabel="Total appointments" />}
              />
              <Bar dataKey="completed" name="Completed" stackId="appointments" fill={TEAL} maxBarSize={12} isAnimationActive={!reduceMotion} animationDuration={480} />
              <Bar dataKey="other" name="Scheduled / other" stackId="appointments" fill={BLUE} maxBarSize={12} isAnimationActive={!reduceMotion} animationDuration={480} />
              <Bar dataKey="cancelled" name="Cancelled" stackId="appointments" fill={CORAL} radius={[3, 3, 0, 0]} maxBarSize={12} isAnimationActive={!reduceMotion} animationDuration={480} />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/* Revenue collected — navy bars with compact CNY axis                 */
/* ------------------------------------------------------------------ */
export function RevenueChart({ data, days }: { data: DashboardData['charts']['revenue']; days: number }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, point) => sum + Number(point.collected), 0);
  if (total === 0) {
    return (
      <EmptyChart
        icon={ReceiptText}
        title="No payments collected in this period"
        description="Once invoices are paid, daily collected revenue will appear here."
      />
    );
  }
  const chartData = data.map((point) => ({ date: point.date, collected: Number(point.collected) }));
  const maxValue = Math.max(...chartData.map((point) => point.collected), 0);
  const axis = revenueAxis(maxValue);
  const dateTicks = useDateTicks(chartData);
  return (
    <Box sx={{ width: '100%', height: '100%' }}>
      <Box sx={{ display: 'flex', height: '100%', minHeight: 0 }}>
        <AxisTitle>Revenue (CNY)</AxisTitle>
        <Box sx={{ flex: 1, minWidth: 0, height: '100%' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 18, left: 0, bottom: 0 }} barCategoryGap="24%">
              <CartesianGrid strokeDasharray="3 4" vertical={false} stroke={GRID} />
              <XAxis
                dataKey="date"
                ticks={dateTicks}
                interval={0}
                tickFormatter={dayTick}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                tickMargin={8}
              />
              <YAxis
                tickFormatter={compactMoneyTick}
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={38}
                domain={[0, axis.top]}
                ticks={axis.ticks}
              />
              <Tooltip
                cursor={{ fill: 'rgba(22, 50, 79, 0.045)' }}
                wrapperStyle={tooltipWrapperStyle}
                content={<ChartTooltip money />}
              />
              <Bar
                dataKey="collected"
                name="Collected"
                fill={NAVY}
                radius={[3, 3, 0, 0]}
                maxBarSize={11}
                isAnimationActive={!reduceMotion}
                animationDuration={520}
              />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      </Box>
    </Box>
  );
}

/* ------------------------------------------------------------------ */
/* Cabin occupancy by type — horizontal stacked bars with counts       */
/* ------------------------------------------------------------------ */
interface CountLabelProps {
  x?: string | number;
  y?: string | number;
  width?: string | number;
  height?: string | number;
  value?: string | number;
}

function insideCountLabel(props: CountLabelProps) {
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  const height = Number(props.height ?? 0);
  const value = Number(props.value ?? 0);
  if (!Number.isFinite(width) || width < 15 || value <= 0) return null;
  return (
    <text
      x={x + width / 2}
      y={y + height / 2}
      textAnchor="middle"
      dominantBaseline="central"
      fill="#FFFFFF"
      fontSize={11.2}
      fontWeight={700}
      fontFamily={CAPTION_FONT}
    >
      {value}
    </text>
  );
}

function summaryCountLabel(props: CountLabelProps) {
  const x = Number(props.x ?? 0);
  const width = Number(props.width ?? 0);
  const y = Number(props.y ?? 0);
  const height = Number(props.height ?? 0);
  const value = props.value !== undefined && props.value !== null ? String(props.value) : '';
  if (!value) return null;
  return (
    <text
      x={x + width + 10}
      y={y + height / 2}
      textAnchor="start"
      dominantBaseline="central"
      fill="#51657B"
      fontSize={10.8}
      fontWeight={500}
      fontFamily={CAPTION_FONT}
    >
      {value}
    </text>
  );
}

export function CabinOccupancyChart({ data }: { data: DashboardData['charts']['cabinOccupancy'] }) {
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const total = data.reduce((sum, row) => sum + row.total, 0);
  if (total === 0) {
    return (
      <EmptyChart
        icon={BedDouble}
        title="No cabins configured"
        description="Add cabins to see live occupancy by cabin type."
      />
    );
  }
  const chartData = data.map((row) => ({
    name: cabinTypeLabel(row.cabinType),
    Available: row.available,
    Occupied: row.occupied,
    Maintenance: row.maintenance,
    summaryPad: 0,
    summary: `(${row.available} / ${row.occupied} / ${row.maintenance})`,
    total: row.total,
  }));
  const maxTotal = Math.max(...data.map((row) => row.total), 0);
  const niceMax = maxTotal <= 12 ? 12 : Math.ceil(maxTotal / 4) * 4;
  const ticks =
    niceMax === 12
      ? [0, 3, 6, 9, 12]
      : [0, niceMax / 4, niceMax / 2, (niceMax * 3) / 4, niceMax];

  return (
    <Box sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <ChartLegend
        items={[
          { label: 'Available', color: TEAL },
          { label: 'Occupied', color: NAVY },
          { label: 'Maintenance', color: ORANGE },
        ]}
      />
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 4, right: 88, left: 4, bottom: 0 }}
            barCategoryGap="30%"
          >
            <CartesianGrid strokeDasharray="3 4" horizontal={false} stroke={GRID} />
            <XAxis
              type="number"
              domain={[0, niceMax]}
              ticks={ticks}
              allowDecimals={false}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickMargin={6}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fill: NAVY, fontSize: 11.8, fontWeight: 700 }}
              tickLine={false}
              axisLine={false}
              width={62}
            />
            <Tooltip
              cursor={{ fill: 'rgba(22, 50, 79, 0.035)' }}
              wrapperStyle={tooltipWrapperStyle}
              content={<ChartTooltip totalLabel="Total cabins" />}
            />
            <Bar
              dataKey="Available"
              name="Available"
              stackId="cabins"
              fill={TEAL}
              barSize={16}
              radius={[3, 0, 0, 3]}
              isAnimationActive={!reduceMotion}
              animationDuration={480}
            >
              <LabelList dataKey="Available" content={insideCountLabel as never} />
            </Bar>
            <Bar
              dataKey="Occupied"
              name="Occupied"
              stackId="cabins"
              fill={NAVY}
              barSize={16}
              isAnimationActive={!reduceMotion}
              animationDuration={480}
            >
              <LabelList dataKey="Occupied" content={insideCountLabel as never} />
            </Bar>
            <Bar
              dataKey="Maintenance"
              name="Maintenance"
              stackId="cabins"
              fill={ORANGE}
              barSize={16}
              radius={[0, 3, 3, 0]}
              isAnimationActive={!reduceMotion}
              animationDuration={480}
            >
              <LabelList dataKey="Maintenance" content={insideCountLabel as never} />
            </Bar>
            <Bar
              dataKey="summaryPad"
              name="Summary"
              stackId="cabins"
              fill="transparent"
              barSize={16}
              tooltipType="none"
              isAnimationActive={false}
            >
              <LabelList dataKey="summary" content={summaryCountLabel as never} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Box>
      <Typography
        aria-hidden
        sx={{
          textAlign: 'center',
          fontFamily: CAPTION_FONT,
          fontSize: '0.67rem',
          fontWeight: 600,
          color: AXIS_TEXT,
          lineHeight: 1,
          mt: '2px',
          mb: '1px',
          flexShrink: 0,
        }}
      >
        Cabins
      </Typography>
    </Box>
  );
}
