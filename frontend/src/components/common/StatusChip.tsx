import { Box } from '@mui/material';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

interface Props {
  status: string;
  label?: string;
  size?: 'small' | 'medium';
  dot?: boolean;
}

/** Compact, consistently coloured status indicator used across every module. */
export function StatusChip({ status, label, size = 'medium', dot = true }: Props) {
  const tone = TONE_COLORS[statusTone(status)];
  const compact = size === 'small';
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.75,
        height: compact ? 22 : 25,
        px: compact ? 0.9 : 1.05,
        borderRadius: '7px',
        border: `1px solid ${tone.border}`,
        backgroundColor: tone.bg,
        color: tone.color,
        fontSize: compact ? '0.6875rem' : '0.75rem',
        fontWeight: 600,
        lineHeight: 1,
        whiteSpace: 'nowrap',
        letterSpacing: '0.005em',
      }}
    >
      {dot && <Box component="span" sx={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: tone.dot, flexShrink: 0 }} />}
      {label ?? statusLabel(status)}
    </Box>
  );
}
