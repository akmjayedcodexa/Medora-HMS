import { Box, Typography } from '@mui/material';
import { Activity, CalendarCheck2, ReceiptText, ShieldCheck } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { MedoraLogo } from '../components/brand/MedoraBrand';

const highlights = [
  { icon: CalendarCheck2, title: 'Patient flow & admissions', copy: 'From first appointment to discharge and billing.' },
  { icon: Activity, title: 'Conflict-aware scheduling', copy: 'Shared doctor and patient slots validated on the server.' },
  { icon: ReceiptText, title: 'Itemised billing', copy: 'Cabin, operation and service charges with exact totals.' },
  { icon: ShieldCheck, title: 'Audited access', copy: 'Role-based permissions, approvals and a complete audit trail.' },
];

function CareBackdrop() {
  return (
    <Box
      component="svg"
      viewBox="0 0 600 600"
      aria-hidden="true"
      sx={{ position: 'absolute', right: -140, bottom: -160, width: 620, height: 620, opacity: 0.55, pointerEvents: 'none' }}
    >
      <g fill="none" stroke="rgba(45,212,191,0.16)" strokeWidth="1.2">
        <circle cx="420" cy="420" r="90" />
        <circle cx="420" cy="420" r="160" />
        <circle cx="420" cy="420" r="230" />
        <circle cx="420" cy="420" r="300" />
      </g>
      <g fill="rgba(226,232,240,0.16)">
        {Array.from({ length: 6 }).map((_, row) =>
          Array.from({ length: 6 }).map((__, col) => (
            <circle key={`${row}-${col}`} cx={56 + col * 22} cy={64 + row * 22} r="1.4" />
          )),
        )}
      </g>
      <path
        d="M-20 470 H150 l28 -52 38 108 34 -72 22 16 H333"
        fill="none"
        stroke="rgba(45,212,191,0.38)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Box>
  );
}

/** Split-screen layout for login and registration. */
export function AuthLayout() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(440px, 45%) 1fr' }, backgroundColor: '#FFFFFF' }}>
      <Box
        component="aside"
        sx={{
          display: { xs: 'none', lg: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: '#10283F',
          color: '#FFFFFF',
          p: '40px 48px 36px',
        }}
      >
        <CareBackdrop />
        <Box sx={{ position: 'relative', zIndex: 1 }}>
          <MedoraLogo variant="light" size={40} />
        </Box>

        <Box sx={{ position: 'relative', zIndex: 1, maxWidth: 470, my: 5 }}>
          <Typography
            variant="overline"
            sx={{ color: '#5EEAD4', display: 'block', mb: 1.5, fontSize: '0.7rem' }}
          >
            Hospital administration & operations
          </Typography>
          <Typography
            component="h2"
            sx={{
              fontFamily: '"Manrope Variable", Manrope, sans-serif',
              fontWeight: 800,
              fontSize: '2.35rem',
              lineHeight: 1.16,
              letterSpacing: '-0.035em',
              color: '#FFFFFF',
              mb: 1.75,
            }}
          >
            Every episode of care,
            <br />
            in one calm view.
          </Typography>
          <Typography sx={{ color: 'rgba(226,232,240,0.74)', fontSize: '0.9375rem', lineHeight: 1.7, mb: 4, maxWidth: 420 }}>
            Medora brings scheduling, inpatient stays, surgical operations and billing into a single operational record for your hospital team.
          </Typography>

          <Box sx={{ display: 'grid', gap: 2.1 }}>
            {highlights.map(({ icon: Icon, title, copy }) => (
              <Box key={title} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '9px',
                    display: 'grid',
                    placeItems: 'center',
                    backgroundColor: 'rgba(45,212,191,0.12)',
                    border: '1px solid rgba(45,212,191,0.22)',
                    color: '#5EEAD4',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={16} strokeWidth={1.9} />
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '0.84375rem', fontWeight: 600, color: '#F8FAFC', lineHeight: 1.4 }}>{title}</Typography>
                  <Typography sx={{ fontSize: '0.78rem', color: 'rgba(226,232,240,0.58)', lineHeight: 1.5, mt: 0.2 }}>{copy}</Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}>
          <Typography sx={{ fontSize: '0.72rem', color: 'rgba(226,232,240,0.45)', letterSpacing: '0.02em' }}>
            Medora Health Systems · Hospital Operations Suite
          </Typography>
          <Typography sx={{ fontSize: '0.72rem', color: 'rgba(226,232,240,0.45)' }}>v1.0</Typography>
        </Box>
      </Box>

      <Box component="main" sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', minWidth: 0, backgroundColor: '#FFFFFF' }}>
        <Box
          sx={{
            display: { xs: 'flex', lg: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            px: { xs: 2.5, sm: 4 },
            py: 2.25,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <MedoraLogo size={34} />
        </Box>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 2.5, sm: 5, lg: 6 }, py: { xs: 4, sm: 5 } }}>
          <Box sx={{ width: '100%', maxWidth: 430 }}>
            <Outlet />
          </Box>
        </Box>
        <Box sx={{ px: { xs: 2.5, sm: 5, lg: 6 }, pb: 2.5, display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            © {new Date().getFullYear()} Medora HMS · Hospital administration & operations
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Authorised hospital staff only
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
