import { useState } from 'react';
import { Box, Breadcrumbs, Button, Dialog, DialogContent, DialogTitle, IconButton, Link, Tooltip, Typography, useMediaQuery, useTheme } from '@mui/material';
import { CalendarDays, Menu, Search, X } from 'lucide-react';
import { format } from 'date-fns';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';
import { ProfileMenu } from './ProfileMenu';
import { useAuth } from '../../contexts/AuthContext';

interface Crumb {
  label: string;
  to?: string;
}

function breadcrumbsFor(pathname: string, isDoctor = false): Crumb[] {
  if (isDoctor) {
    if (pathname === '/') return [{ label: 'Doctor workspace' }, { label: 'Dashboard' }];
    if (pathname === '/appointments') return [{ label: 'Doctor workspace' }, { label: 'My appointments' }];
    if (pathname === '/patients') return [{ label: 'Doctor workspace' }, { label: 'My patients' }];
    if (pathname.startsWith('/patients/')) return [{ label: 'Doctor workspace' }, { label: 'My patients', to: '/patients' }, { label: 'Patient profile' }];
    if (pathname === '/admissions') return [{ label: 'Doctor workspace' }, { label: 'Assigned admissions' }];
    if (pathname === '/operations') return [{ label: 'Doctor workspace' }, { label: 'Assigned operations' }];
    if (pathname === '/profile') return [{ label: 'Account' }, { label: 'My profile' }];
    if (pathname.startsWith('/doctors/')) return [{ label: 'Doctor workspace' }, { label: 'My professional profile' }];
  }
  if (pathname === '/') return [{ label: 'Operations' }, { label: 'Dashboard' }];
  if (pathname === '/analytics') return [{ label: 'Operations' }, { label: 'Analytics' }];
  if (pathname === '/appointments') return [{ label: 'Operations' }, { label: 'Appointments' }];
  if (pathname === '/doctors') return [{ label: 'Operations' }, { label: 'Doctors' }];
  if (pathname.startsWith('/doctors/')) return [{ label: 'Operations' }, { label: 'Doctors', to: '/doctors' }, { label: 'Doctor profile' }];
  if (pathname === '/patients') return [{ label: 'Operations' }, { label: 'Patients' }];
  if (pathname.startsWith('/patients/')) return [{ label: 'Operations' }, { label: 'Patients', to: '/patients' }, { label: 'Patient profile' }];
  if (pathname === '/cabins') return [{ label: 'Operations' }, { label: 'Cabins & beds' }];
  if (pathname === '/admissions') return [{ label: 'Operations' }, { label: 'Admissions' }];
  if (pathname === '/operations') return [{ label: 'Operations' }, { label: 'Surgical operations' }];
  if (pathname === '/billing') return [{ label: 'Finance' }, { label: 'Billing & invoices' }];
  if (pathname.startsWith('/billing/') && pathname.endsWith('/print')) return [{ label: 'Finance' }, { label: 'Billing & invoices', to: '/billing' }, { label: 'Print invoice' }];
  if (pathname === '/departments') return [{ label: 'Administration' }, { label: 'Departments' }];
  if (pathname === '/admin/users') return [{ label: 'Administration' }, { label: 'Staff & access' }];
  if (pathname === '/admin/audit-log') return [{ label: 'Administration' }, { label: 'Audit log' }];
  if (pathname === '/profile') return [{ label: 'Account' }, { label: 'My profile' }];
  return [{ label: 'Medora HMS' }, { label: 'Page not found' }];
}

interface HeaderProps {
  onOpenMobileNav: () => void;
}

export function Header({ onOpenMobileNav }: HeaderProps) {
  const location = useLocation();
  const theme = useTheme();
  const isCompactBreadcrumb = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const { user } = useAuth();
  const crumbs = breadcrumbsFor(location.pathname, user?.role === 'doctor');
  const visibleCrumbs = isCompactBreadcrumb ? crumbs.slice(-1) : crumbs;
  const today = format(new Date(), 'EEE, d MMM yyyy');

  return (
    <>
      <Box
        component="header"
        sx={{
          position: 'sticky',
          top: 0,
          zIndex: theme.zIndex.appBar,
          height: 62,
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.9, lg: 1.25 },
          px: { xs: 1.75, lg: 3 },
          backgroundColor: '#FFFFFF',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <IconButton
          aria-label="Open navigation menu"
          onClick={onOpenMobileNav}
          sx={{ display: { xs: 'inline-flex', lg: 'none' }, ml: -0.75, width: 38, height: 38 }}
        >
          <Menu size={20} />
        </IconButton>

        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Breadcrumbs
            aria-label="Breadcrumb"
            separator={<Box component="span" sx={{ color: '#CBD5E1', fontSize: 13, mx: 0.2 }}>/</Box>}
            sx={{ '& .MuiBreadcrumbs-ol': { flexWrap: 'nowrap' }, '& .MuiBreadcrumbs-li': { minWidth: 0 } }}
          >
            {visibleCrumbs.map((crumb, index) => {
              const isLast = index === visibleCrumbs.length - 1;
              if (isLast) {
                return (
                  <Typography
                    key={`${crumb.label}-${index}`}
                    variant="body2"
                    component="span"
                    sx={{ fontWeight: 600, color: 'text.primary', fontSize: '0.8125rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                    aria-current="page"
                  >
                    {crumb.label}
                  </Typography>
                );
              }
              return crumb.to ? (
                <Link
                  key={`${crumb.label}-${index}`}
                  component={RouterLink}
                  to={crumb.to}
                  underline="hover"
                  sx={{ fontSize: '0.8125rem', color: 'text.secondary', fontWeight: 500, whiteSpace: 'nowrap' }}
                >
                  {crumb.label}
                </Link>
              ) : (
                <Typography key={`${crumb.label}-${index}`} variant="body2" component="span" sx={{ fontSize: '0.8125rem', color: 'text.secondary', whiteSpace: 'nowrap' }}>
                  {crumb.label}
                </Typography>
              );
            })}
          </Breadcrumbs>
        </Box>

        <Box sx={{ display: { xs: 'none', md: 'block' }, width: { md: 250, lg: 340, xl: 390 }, flexShrink: 0 }}>
          <GlobalSearch />
        </Box>

        <Tooltip title="Search">
          <IconButton
            aria-label="Open search"
            onClick={() => setMobileSearchOpen(true)}
            sx={{ display: { xs: 'inline-flex', md: 'none' }, width: 36, height: 36 }}
          >
            <Search size={18} />
          </IconButton>
        </Tooltip>

        <Box
          sx={{
            display: { xs: 'none', lg: 'flex' },
            alignItems: 'center',
            gap: 0.85,
            height: 38,
            px: 1.35,
            borderRadius: '9px',
            border: '1px solid #E2E9F0',
            backgroundColor: '#FFFFFF',
            color: '#334E68',
            fontSize: '0.8rem',
            fontWeight: 500,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <CalendarDays size={15.5} style={{ color: '#4B647A' }} />
          {today}
        </Box>

        <NotificationCenter />

        <Box sx={{ width: '1px', height: 22, backgroundColor: 'divider', display: { xs: 'none', sm: 'block' }, mx: 0.15 }} />

        <ProfileMenu />
      </Box>

      <Dialog
        open={mobileSearchOpen}
        onClose={() => setMobileSearchOpen(false)}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 3, mt: '-18vh', verticalAlign: 'top' } }}
        aria-label="Search Medora HMS"
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pb: 1.25, pt: 2.25, px: 2.5 }}>
          Search Medora HMS
          <IconButton aria-label="Close search" size="small" onClick={() => setMobileSearchOpen(false)}>
            <X size={17} />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ px: 2.5, pb: 2.5 }}>
          <GlobalSearch autoFocus inDialog onNavigate={() => setMobileSearchOpen(false)} />
          <Button onClick={() => setMobileSearchOpen(false)} sx={{ mt: 1.5 }} color="inherit" size="small">
            Close
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
