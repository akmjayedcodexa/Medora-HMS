import { ReactNode } from 'react';
import { Box, Card, SxProps, Theme, Typography } from '@mui/material';

interface PanelProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  contentSx?: SxProps<Theme>;
  sx?: SxProps<Theme>;
  /** Remove default body padding (tables or custom layouts). */
  flush?: boolean;
}

/**
 * Flat, hairline-bordered section container. Panel icons are rendered inline
 * as plain marks (no decorative rounded tiles) to keep the interface quiet and
 * consistent with the clinical ledger identity.
 */
export function Panel({ title, subtitle, action, icon, children, contentSx, sx, flush = false }: PanelProps) {
  const hasHeader = Boolean(title || subtitle || action);
  return (
    <Card sx={[{ overflow: 'hidden', display: 'flex', flexDirection: 'column', borderRadius: '6px' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {hasHeader && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.25,
            px: 2.25,
            pt: 1.85,
            pb: flush ? 1.6 : 1.35,
            borderBottom: flush ? '1px solid' : 'none',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85, minWidth: 0 }}>
            {icon && (
              <Box component="span" sx={{ display: 'inline-grid', placeItems: 'center', color: '#0D9488', flexShrink: 0 }}>
                {icon}
              </Box>
            )}
            <Box sx={{ minWidth: 0 }}>
              {title && (
                <Typography variant="h6" component="h2" sx={{ fontSize: '0.9rem', lineHeight: 1.35 }}>
                  {title}
                </Typography>
              )}
              {subtitle && (
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.15, fontSize: '0.7rem' }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {action && <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.5 }}>{action}</Box>}
        </Box>
      )}
      <Box sx={[{ flex: 1, minWidth: 0, p: flush ? 0 : 2.25, pt: flush ? 0 : 1.8 }, ...(Array.isArray(contentSx) ? contentSx : [contentSx])]}>
        {children}
      </Box>
    </Card>
  );
}
