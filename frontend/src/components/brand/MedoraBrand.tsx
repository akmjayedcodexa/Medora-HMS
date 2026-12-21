import { Box, Typography } from '@mui/material';

interface MarkProps {
  size?: number;
  variant?: 'default' | 'light';
}

/** Custom Medora brand mark: an "M" monogram crossed by a vital-sign pulse. */
export function MedoraMark({ size = 36, variant = 'default' }: MarkProps) {
  const background = variant === 'light' ? '#0D9488' : '#16324F';
  const pulse = variant === 'light' ? '#CCFBF1' : '#2DD4BF';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="Medora HMS">
      <rect width="40" height="40" rx="11" fill={background} />
      <path
        d="M11.2 27.2V13.6c0-1.5 1.8-2.2 2.8-1L20 19.2l6-6.6c1-1.2 2.8-.5 2.8 1v13.6"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6.6 25.4h6.3l2.2-4.1 3.3 7.5 2.2-3.4h12.8"
        fill="none"
        stroke={pulse}
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface LogoProps {
  variant?: 'default' | 'light';
  compact?: boolean;
  size?: number;
}

/** Mark plus wordmark, used on auth screens and in the sidebar. */
export function MedoraLogo({ variant = 'default', compact = false, size = 38 }: LogoProps) {
  const light = variant === 'light';
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
      <MedoraMark size={size} variant={light ? 'light' : 'default'} />
      {!compact && (
        <Box sx={{ minWidth: 0 }}>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, lineHeight: 1 }}>
            <Typography
              component="span"
              sx={{
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                fontWeight: 800,
                fontSize: 21,
                letterSpacing: '-0.035em',
                color: light ? '#FFFFFF' : '#16324F',
                lineHeight: 1.1,
              }}
            >
              Medora
            </Typography>
            <Typography
              component="span"
              sx={{
                fontWeight: 700,
                fontSize: 10.5,
                letterSpacing: '0.10em',
                color: light ? '#5EEAD4' : '#0D9488',
                lineHeight: 1.1,
              }}
            >
              HMS
            </Typography>
          </Box>
          <Typography
            component="span"
            sx={{
              display: 'block',
              mt: 0.35,
              fontSize: 9.5,
              fontWeight: 600,
              letterSpacing: '0.13em',
              textTransform: 'uppercase',
              color: light ? 'rgba(226,232,240,0.55)' : '#64748B',
              whiteSpace: 'nowrap',
              lineHeight: 1.2,
            }}
          >
            Hospital Operations
          </Typography>
        </Box>
      )}
    </Box>
  );
}
