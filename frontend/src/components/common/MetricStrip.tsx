import { ReactNode } from 'react';
import { Box, SxProps, Theme, Typography } from '@mui/material';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';

export type MetricTone = 'default' | 'teal' | 'amber' | 'red' | 'blue' | 'slate';

export interface MetricItem {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon?: LucideIcon;
  tone?: MetricTone;
  /** Optional deep link for the metric label. */
  to?: string;
}

interface MetricStripProps {
  items: MetricItem[];
  /** Grid columns at xs / sm / md / lg. Defaults to 2 / 2 / min(4,n) / n. */
  columns?: { xs?: number; sm?: number; md?: number; lg?: number };
  compact?: boolean;
  /** Let long labels wrap instead of truncating on narrow columns. */
  wrapLabels?: boolean;
  /** Optional grid-column rules for the final item so partial rows close cleanly. */
  lastSpan?: { xs?: string; sm?: string; md?: string; lg?: string };
  sx?: SxProps<Theme>;
}

const VALUE_COLOR: Record<MetricTone, string> = {
  default: '#162337',
  teal: '#0B6E64',
  amber: '#9A4A06',
  red: '#A81919',
  blue: '#1E48B8',
  slate: '#475569',
};

const ICON_COLOR: Record<MetricTone, string> = {
  default: '#64748B',
  teal: '#0D9488',
  amber: '#B45309',
  red: '#C81E1E',
  blue: '#2563EB',
  slate: '#64748B',
};

/**
 * Hairline-divided operational strip. Replaces grids of repetitive KPI cards
 * with one compact ledger-style surface used across the application. Inner
 * rules are drawn with outside box-shadows and clipped by the wrapper border,
 * so partial rows never expose filler cells.
 */
export function MetricStrip({ items, columns, compact = false, wrapLabels = false, lastSpan, sx }: MetricStripProps) {
  const count = items.length;
  const mdCols = columns?.md ?? Math.min(count, 4);
  const lgCols = columns?.lg ?? count;
  return (
    <Box
      sx={[
        {
          display: 'grid',
          gridTemplateColumns: {
            xs: `repeat(${columns?.xs ?? 2}, minmax(0, 1fr))`,
            sm: `repeat(${columns?.sm ?? 2}, minmax(0, 1fr))`,
            md: `repeat(${mdCols}, minmax(0, 1fr))`,
            lg: `repeat(${lgCols}, minmax(0, 1fr))`,
          },
          backgroundColor: '#FFFFFF',
          border: '1px solid #DEE6EF',
          borderRadius: '8px',
          overflow: 'hidden',
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {items.map((item, index) => {
        const tone = item.tone ?? 'default';
        const Icon = item.icon;
        const isLast = index === count - 1;
        return (
          <Box
            key={item.label}
            sx={{
              minWidth: 0,
              backgroundColor: '#FFFFFF',
              // Hairline rules drawn just outside the item and clipped by the wrapper.
              boxShadow: '1px 0 0 0 #DEE6EF, 0 1px 0 0 #DEE6EF',
              px: { xs: 1.6, md: compact ? 1.75 : 1.95 },
              py: compact ? '11px' : '13px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              ...(isLast && lastSpan
                ? {
                    gridColumn: {
                      xs: lastSpan.xs,
                      sm: lastSpan.sm,
                      md: lastSpan.md,
                      lg: lastSpan.lg,
                    },
                  }
                : {}),
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 0.75, mb: compact ? 0.5 : 0.65 }}>
              <Typography
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: wrapLabels ? 'flex-start' : 'center',
                  gap: 0.6,
                  minWidth: 0,
                  fontFamily: '"Manrope Variable", Manrope, sans-serif',
                  fontSize: wrapLabels ? '0.585rem' : '0.6094rem',
                  fontWeight: 700,
                  letterSpacing: wrapLabels ? '0.075em' : '0.095em',
                  textTransform: 'uppercase',
                  color: '#5E6E82',
                  lineHeight: wrapLabels ? 1.35 : 1.4,
                }}
              >
                {Icon && <Icon size={12.5} strokeWidth={1.9} style={{ color: ICON_COLOR[tone], flexShrink: 0, marginTop: wrapLabels ? 1 : 0 }} />}
                <Box component="span" className={wrapLabels ? undefined : 'truncate'} sx={wrapLabels ? { whiteSpace: 'normal', overflowWrap: 'anywhere' } : undefined}>
                  {item.label}
                </Box>
              </Typography>
              {item.to && (
                <Box
                  component={RouterLink}
                  to={item.to}
                  aria-label={`Open ${item.label}`}
                  sx={{ color: '#94A3B8', display: 'inline-grid', placeItems: 'center', flexShrink: 0, transition: 'color 140ms ease', '&:hover': { color: '#16324F' } }}
                >
                  <ArrowUpRight size={13} />
                </Box>
              )}
            </Box>
            <Typography
              className="mono"
              component="div"
              sx={{
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontWeight: 800,
                fontSize: compact ? { xs: '1.02rem', md: '1.125rem' } : { xs: '1.1rem', md: '1.3rem' },
                lineHeight: 1.15,
                letterSpacing: '-0.025em',
                color: VALUE_COLOR[tone],
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {item.value}
            </Typography>
            {item.note && (
              <Typography variant="caption" sx={{ color: '#64748B', display: 'block', mt: 0.35, fontSize: compact ? '0.66rem' : '0.69rem', lineHeight: 1.45 }}>
                {item.note}
              </Typography>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
