import { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';
import { ArrowLeft } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  backTo?: { label: string; to: string };
  bottom?: ReactNode;
}

/** Consistent page heading used on every operational page. */
export function PageHeader({ eyebrow, title, subtitle, actions, backTo, bottom }: PageHeaderProps) {
  return (
    <Box component="header" sx={{ mb: 2.75 }}>
      {backTo && (
        <Box
          component={RouterLink}
          to={backTo.to}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            mb: 1.25,
            fontSize: 12.5,
            fontWeight: 600,
            color: 'text.secondary',
            borderRadius: 1,
            transition: 'color 150ms ease',
            '&:hover': { color: 'primary.main' },
          }}
        >
          <ArrowLeft size={14} />
          {backTo.label}
        </Box>
      )}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 2,
          flexWrap: 'wrap',
        }}
      >
        <Box sx={{ minWidth: 0, maxWidth: 760 }}>
          {eyebrow && (
            <Typography
              variant="overline"
              sx={{ display: 'block', color: 'secondary.dark', mb: 0.55, fontSize: '0.6875rem' }}
            >
              {eyebrow}
            </Typography>
          )}
          <Typography variant="h4" component="h1" sx={{ fontSize: { xs: '1.35rem', md: '1.5rem' } }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.65, maxWidth: 720 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', maxWidth: '100%' }}>{actions}</Box>
        )}
      </Box>
      {bottom && <Box sx={{ mt: 2 }}>{bottom}</Box>}
    </Box>
  );
}
