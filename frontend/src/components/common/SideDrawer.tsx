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
          boxShadow: '-16px 0 48px rgba(15, 30, 50, 0.14)',
        },
      }}
      aria-labelledby={titleId}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 2,
          px: 3,
          pt: 2.75,
          pb: 2.25,
          borderBottom: '1px solid',
          borderColor: 'divider',
          flexShrink: 0,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography id={titleId} variant="h5" component="h2" sx={{ fontSize: '1.125rem' }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.45 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        <IconButton aria-label="Close panel" onClick={onClose} disabled={disableClose} size="small" sx={{ mt: -0.25, mr: -0.5 }}>
          <X size={19} />
        </IconButton>
      </Box>
      <Box sx={{ flex: 1, overflowY: 'auto', px: 3, py: 2.75 }}>{children}</Box>
      {footer && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 1,
            flexWrap: 'wrap',
            px: 3,
            py: 2,
            borderTop: '1px solid',
            borderColor: 'divider',
            backgroundColor: '#FBFCFE',
            flexShrink: 0,
          }}
        >
          {footer}
        </Box>
      )}
    </Drawer>
  );
}
