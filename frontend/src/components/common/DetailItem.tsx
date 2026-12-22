import { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

interface DetailItemProps {
  label: string;
  children: ReactNode;
  span?: number;
}

/** Label/value pair used in profiles and detail drawers. */
export function DetailItem({ label, children, span = 1 }: DetailItemProps) {
  return (
    <Box sx={{ gridColumn: { xs: 'span 1', sm: `span ${span}` }, minWidth: 0 }}>
      <Typography
        component="div"
        sx={{
          color: '#64748B',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.085em',
          fontSize: '0.625rem',
          lineHeight: 1.5,
          mb: 0.35,
          fontFamily: '"Manrope Variable", Manrope, sans-serif',
        }}
      >
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ color: 'text.primary', fontWeight: 500, wordBreak: 'break-word', fontSize: '0.8125rem', lineHeight: 1.5 }}>
        {children}
      </Typography>
    </Box>
  );
}

/** Small section label for detail views. */
export function MetaLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      component="div"
      sx={{
        color: '#64748B',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.1em',
        fontSize: '0.625rem',
        fontFamily: '"Manrope Variable", Manrope, sans-serif',
      }}
    >
      {children}
    </Typography>
  );
}
