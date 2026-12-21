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
        variant="caption"
        sx={{ display: 'block', color: 'text.secondary', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.07em', fontSize: '0.65rem', mb: 0.45 }}
      >
        {label}
      </Typography>
      <Typography variant="body2" component="div" sx={{ color: 'text.primary', fontWeight: 500, wordBreak: 'break-word' }}>
        {children}
      </Typography>
    </Box>
  );
}

/** Small section label for detail views. */
export function MetaLabel({ children }: { children: ReactNode }) {
  return (
    <Typography
      variant="caption"
      sx={{ display: 'block', color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.085em', fontSize: '0.65rem' }}
    >
      {children}
    </Typography>
  );
}
