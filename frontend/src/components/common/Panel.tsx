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

/** Surface with a compact header — the standard container for lists, charts and forms. */
export function Panel({ title, subtitle, action, icon, children, contentSx, sx, flush = false }: PanelProps) {
  const hasHeader = Boolean(title || subtitle || action);
  return (
    <Card sx={[{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }, ...(Array.isArray(sx) ? sx : [sx])]}>
      {hasHeader && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
            px: 2.5,
            pt: 2.25,
            pb: flush ? 2 : 1.75,
            borderBottom: flush ? '1px solid' : 'none',
            borderColor: 'divider',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
            {icon && (
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: 2,
                  display: 'grid',
                  placeItems: 'center',
                  backgroundColor: '#EEF3F8',
                  color: 'primary.main',
                  flexShrink: 0,
                }}
              >
                {icon}
              </Box>
            )}
            <Box sx={{ minWidth: 0 }}>
              {title && (
                <Typography variant="h6" component="h2" sx={{ fontSize: '0.9375rem', lineHeight: 1.35 }}>
                  {title}
                </Typography>
              )}
              {subtitle && (
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.2 }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {action && <Box sx={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.5 }}>{action}</Box>}
        </Box>
      )}
      <Box sx={[{ flex: 1, minWidth: 0, p: flush ? 0 : 2.5, pt: flush ? 0 : 2 }, ...(Array.isArray(contentSx) ? contentSx : [contentSx])]}>
        {children}
      </Box>
    </Card>
  );
}
