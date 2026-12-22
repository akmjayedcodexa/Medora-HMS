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
    <Box component="header" sx={{ mb: 2.25 }}>
      {backTo && (
        <Box
          component={RouterLink}
          to={backTo.to}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            mb: 1,
            fontSize: 12,
            fontWeight: 600,
            color: 'text.secondary',
            transition: 'color 140ms ease',
            '&:hover': { color: 'primary.main' },
          }}
        >
          <ArrowLeft size={13} />
          {backTo.label}
        </Box>
      )}
      <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 1.75, flexWrap: 'wrap' }}>
        <Box sx={{ minWidth: 0, maxWidth: 780 }}>
          {eyebrow && (
            <Typography
              component="div"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.8,
                color: '#0B7A70',
                mb: 0.5,
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontSize: '0.625rem',
                fontWeight: 700,
                letterSpacing: '0.125em',
                textTransform: 'uppercase',
                lineHeight: 1.4,
                '&::before': { content: '""', width: 14, height: 2, backgroundColor: '#0D9488', display: 'inline-block' },
              }}
            >
              {eyebrow}
            </Typography>
          )}
          <Typography variant="h4" component="h1" sx={{ fontSize: { xs: '1.25rem', md: '1.375rem' }, lineHeight: 1.22 }}>
            {title}
          </Typography>
          {subtitle && (
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.55, maxWidth: 740, fontSize: '0.8125rem', lineHeight: 1.55 }}>
              {subtitle}
            </Typography>
          )}
        </Box>
        {actions && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9, flexWrap: 'wrap', maxWidth: '100%' }}>{actions}</Box>}
      </Box>
      {bottom && <Box sx={{ mt: 1.65 }}>{bottom}</Box>}
    </Box>
  );
}
