import { ReactNode, useId } from 'react';
import { Box, Drawer, IconButton, Typography } from '@mui/material';
import { X } from 'lucide-react';

interface SideDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  disableClose?: boolean;
}

/** Right-side form/detail drawer with sticky header and footer. */
export function SideDrawer({ open, title, subtitle, onClose, children, footer, width = 560, disableClose = false }: SideDrawerProps) {
  const titleId = useId();
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={disableClose ? undefined : onClose}
      ModalProps={{ keepMounted: false }}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: width },
          maxWidth: '100vw',
          display: 'flex',
          flexDirection: 'column',
          borderLeft: '1px solid',
          borderColor: 'divider',
          boxShadow: '-12px 0 40px rgba(13, 34, 55, 0.16)',
        },
      }}
      aria-labelledby={titleId}
    >
      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 2,
          px: 2.75,
          pt: 2.35,
          pb: 2,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
          '&::before': { content: '""', position: 'absolute', top: 0, left: 0, right: 0, height: 3, backgroundColor: '#0D9488' },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography id={titleId} variant="h5" component="h2" sx={{ fontSize: '1.0625rem', lineHeight: 1.3 }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.4, fontSize: '0.78rem' }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton aria-label="Close panel" onClick={onClose} disabled={disableClose} size="small" sx={{ mt: -0.25, mr: -0.75 }}>
          <X size={18} />
        </IconButton>
      </Box>
      <Box sx={{ flex: 1, overflowY: 'auto', px: 2.75, py: 2.4 }}>{children}</Box>
      {footer && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 0.9,
            flexWrap: 'wrap',
            px: 2.75,
            py: 1.65,
            borderTop: '1px solid',
            borderColor: 'divider',
            backgroundColor: '#F8FAFC',
            flexShrink: 0,
          }}
        >
          {footer}
        </Box>
      )}
    </Drawer>
  );
}
