import { Box, Typography } from '@mui/material';
import { Outlet } from 'react-router-dom';
import { MedoraLogo } from '../components/brand/MedoraBrand';

const modules = [
  { index: '01', name: 'Outpatient scheduling', detail: 'Appointments, doctor availability and slot conflicts' },
  { index: '02', name: 'Inpatient & cabins', detail: 'Admissions, discharges and floor-by-floor occupancy' },
  { index: '03', name: 'Surgical operations', detail: 'Theatre scheduling across surgeons and patients' },
  { index: '04', name: 'Billing & payments', detail: 'Itemised invoices, exact charges and payment history' },
];

/** Split-screen layout for login and registration. */
export function AuthLayout() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'minmax(440px, 44%) 1fr' }, backgroundColor: '#FFFFFF' }}>
      <Box
        component="aside"
        sx={{
          display: { xs: 'none', lg: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          borderTop: '3px solid #0D9488',
          backgroundColor: '#0E2438',
          color: '#FFFFFF',
          p: '38px 46px 32px',
        }}
      >
        <Box>
          <MedoraLogo variant="light" size={38} />
        </Box>

        <Box sx={{ maxWidth: 470, my: 4 }}>
          <Typography
            component="div"
            sx={{
              color: '#5EEAD4',
              fontFamily: '"Manrope Variable", Manrope, sans-serif',
              fontSize: '0.65625rem',
              fontWeight: 700,
              letterSpacing: '0.135em',
              textTransform: 'uppercase',
              mb: 1.35,
            }}
          >
            Hospital administration &amp; operations
          </Typography>
          <Typography
            component="h2"
            sx={{
              fontFamily: '"Manrope Variable", Manrope, sans-serif',
              fontWeight: 800,
              fontSize: '2.35rem',
              lineHeight: 1.12,
              letterSpacing: '-0.035em',
              color: '#FFFFFF',
              mb: 1.5,
            }}
          >
            One operational record
            <br />
            for every patient journey.
          </Typography>
          <Typography sx={{ color: 'rgba(203,213,225,0.72)', fontSize: '0.875rem', lineHeight: 1.7, mb: 3.5, maxWidth: 410 }}>
            Medora HMS connects scheduling, ward capacity, surgical lists and billing in a single audited system for hospital teams.
          </Typography>

          <Box sx={{ borderTop: '1px solid rgba(255,255,255,0.12)' }}>
            {modules.map((item) => (
              <Box
                key={item.index}
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '34px minmax(0, 1fr)',
                  columnGap: 1.25,
                  py: 1.25,
                  borderBottom: '1px solid rgba(255,255,255,0.09)',
                }}
              >
                <Typography className="mono" sx={{ color: '#5EEAD4', fontSize: '0.6875rem', fontWeight: 700, pt: 0.25, letterSpacing: '0.04em' }}>
                  {item.index}
                </Typography>
                <Box>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600, color: '#F1F5F9', lineHeight: 1.4 }}>{item.name}</Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: 'rgba(203,213,225,0.54)', lineHeight: 1.5, mt: 0.15 }}>{item.detail}</Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, pt: 0.5 }}>
          <Typography sx={{ fontSize: '0.6875rem', color: 'rgba(203,213,225,0.44)', letterSpacing: '0.015em' }}>
            Medora Health Systems · Hospital Operations Suite
          </Typography>
          <Typography className="mono" sx={{ fontSize: '0.65625rem', color: 'rgba(203,213,225,0.44)' }}>
            v1.0
          </Typography>
        </Box>
      </Box>

      <Box component="main" sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', minWidth: 0, backgroundColor: '#FFFFFF' }}>
        <Box
          sx={{
            display: { xs: 'flex', lg: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            px: { xs: 2.5, sm: 4 },
            py: 2,
            borderBottom: '1px solid',
            borderColor: 'divider',
          }}
        >
          <MedoraLogo size={34} />
        </Box>
        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 2.5, sm: 5, lg: 6 }, py: { xs: 4, sm: 5 } }}>
          <Box sx={{ width: '100%', maxWidth: 410 }}>
            <Outlet />
          </Box>
        </Box>
        <Box sx={{ px: { xs: 2.5, sm: 5, lg: 6 }, pb: 2.25, display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.6875rem' }}>
            © {new Date().getFullYear()} Medora HMS · Hospital administration &amp; operations
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.6875rem' }}>
            Authorised hospital staff only
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
