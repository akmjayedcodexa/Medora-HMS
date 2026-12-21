import { Avatar, Box, Divider, IconButton, ListItemButton, Tooltip, Typography } from '@mui/material';
import {
  Activity,
  BedDouble,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MedoraLogo } from '../brand/MedoraBrand';
import { useAuth } from '../../contexts/AuthContext';
import { usersApi } from '../../services/auth';
import { initials, titleCase } from '../../utils/format';

export const SIDEBAR_WIDTH = 256;
export const SIDEBAR_COLLAPSED_WIDTH = 78;

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  end?: boolean;
  badgeKey?: 'pendingUsers';
}

const operationsNav: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true },
  { label: 'Appointments', to: '/appointments', icon: CalendarDays },
  { label: 'Doctors', to: '/doctors', icon: Stethoscope },
  { label: 'Patients', to: '/patients', icon: Users },
  { label: 'Cabins & beds', to: '/cabins', icon: BedDouble },
  { label: 'Admissions', to: '/admissions', icon: ClipboardList },
  { label: 'Operations', to: '/operations', icon: Activity },
  { label: 'Billing & invoices', to: '/billing', icon: ReceiptText },
];

const adminNav: NavItem[] = [
  { label: 'Departments', to: '/departments', icon: Building2 },
  { label: 'Staff & access', to: '/admin/users', icon: ShieldCheck, adminOnly: true, badgeKey: 'pendingUsers' },
  { label: 'Audit log', to: '/admin/audit-log', icon: ScrollText, adminOnly: true },
];

interface SidebarContentProps {
  collapsed: boolean;
  onToggle?: () => void;
  onNavigate?: () => void;
  isMobile?: boolean;
}

function SidebarContent({ collapsed, onToggle, onNavigate, isMobile = false }: SidebarContentProps) {
  const location = useLocation();
  const { user, isAdmin } = useAuth();

  const pendingQuery = useQuery({
    queryKey: ['users', 'pending-count'],
    queryFn: () => usersApi.list({ status: 'pending', page: 1, limit: 1 }),
    enabled: isAdmin,
    staleTime: 20_000,
  });
  const pendingCount = pendingQuery.data?.meta.counts.pending ?? 0;

  const isActive = (item: NavItem) => (item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`));

  const renderItem = (item: NavItem) => {
    const active = isActive(item);
    const Icon = item.icon;
    const badge = item.badgeKey === 'pendingUsers' ? pendingCount : 0;
    const button = (
      <ListItemButton
        key={item.to}
        component={RouterLink}
        to={item.to}
        selected={active}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        sx={{
          position: 'relative',
          minHeight: 40,
          mb: 0.35,
          px: collapsed ? 0 : 1.25,
          justifyContent: collapsed ? 'center' : 'flex-start',
          gap: 1.25,
          color: active ? '#FFFFFF' : 'rgba(226,232,240,0.70)',
          backgroundColor: active ? 'rgba(45,212,191,0.14)' : 'transparent',
          '&:hover': { backgroundColor: active ? 'rgba(45,212,191,0.18)' : 'rgba(255,255,255,0.055)', color: '#FFFFFF' },
          '&.Mui-selected': { backgroundColor: 'rgba(45,212,191,0.14)', color: '#FFFFFF' },
          '&.Mui-selected:hover': { backgroundColor: 'rgba(45,212,191,0.18)' },
          '&::before': active
            ? { content: '""', position: 'absolute', left: 0, top: 9, bottom: 9, width: 3, borderRadius: '0 3px 3px 0', backgroundColor: '#2DD4BF' }
            : undefined,
          '& .MuiTouchRipple-root': { color: '#5EEAD4' },
        }}
      >
        <Icon size={18} strokeWidth={active ? 2.1 : 1.8} style={{ color: active ? '#5EEAD4' : 'rgba(226,232,240,0.55)', flexShrink: 0 }} />
        {!collapsed && (
          <Typography component="span" sx={{ fontSize: '0.84375rem', fontWeight: active ? 600 : 500, letterSpacing: '-0.005em', flex: 1, whiteSpace: 'nowrap' }}>
            {item.label}
          </Typography>
        )}
        {!collapsed && badge > 0 && (
          <Box
            component="span"
            sx={{
              minWidth: 20,
              height: 20,
              px: 0.7,
              borderRadius: '6px',
              display: 'inline-grid',
              placeItems: 'center',
              backgroundColor: '#D97706',
              color: '#FFFFFF',
              fontSize: 11,
              fontWeight: 700,
              lineHeight: 1,
            }}
          >
            {badge}
          </Box>
        )}
        {collapsed && badge > 0 && (
          <Box
            component="span"
            sx={{
              position: 'absolute',
              top: 6,
              right: 10,
              width: 7,
              height: 7,
              borderRadius: '50%',
              backgroundColor: '#F59E0B',
              border: '1.5px solid #10283F',
            }}
          />
        )}
      </ListItemButton>
    );

    return collapsed ? (
      <Tooltip key={item.to} title={badge > 0 ? `${item.label} (${badge} pending)` : item.label} placement="right" arrow>
        {button}
      </Tooltip>
    ) : (
      button
    );
  };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#10283F', color: '#FFFFFF' }}>
      {/* Brand header */}
      <Box
        sx={{
          height: 68,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          px: collapsed ? 1 : 2.25,
          borderBottom: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        {collapsed ? (
          <MedoraLogo variant="light" compact size={36} />
        ) : (
          <MedoraLogo variant="light" size={37} />
        )}
        {!isMobile && !collapsed && (
          <Tooltip title="Collapse sidebar" placement="right">
            <IconButton
              aria-label="Collapse sidebar"
              size="small"
              onClick={onToggle}
              sx={{ color: 'rgba(226,232,240,0.6)', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.08)' } }}
            >
              <ChevronLeft size={17} />
            </IconButton>
          </Tooltip>
        )}
        {isMobile && (
          <IconButton
            aria-label="Close navigation"
            size="small"
            onClick={onToggle}
            sx={{ color: 'rgba(226,232,240,0.7)', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.08)' } }}
          >
            <X size={18} />
          </IconButton>
        )}
      </Box>

      {!isMobile && collapsed && (
        <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.25, px: 1 }}>
          <Tooltip title="Expand sidebar" placement="right">
            <IconButton
              aria-label="Expand sidebar"
              size="small"
              onClick={onToggle}
              sx={{ color: 'rgba(226,232,240,0.6)', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.08)' } }}
            >
              <ChevronRight size={17} />
            </IconButton>
          </Tooltip>
        </Box>
      )}

      {/* Navigation */}
      <Box component="nav" aria-label="Main navigation" className="sidebar-scroll" sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: 1.35, pt: 2, pb: 1.5 }}>
        {!collapsed && (
          <Typography sx={{ px: 1.25, mb: 0.85, fontSize: 10, fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', color: 'rgba(226,232,240,0.38)' }}>
            Hospital operations
          </Typography>
        )}
        {operationsNav.map(renderItem)}

        <Divider sx={{ my: 2, borderColor: 'rgba(255,255,255,0.08)' }} />
        {!collapsed && (
          <Typography sx={{ px: 1.25, mb: 0.85, fontSize: 10, fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', color: 'rgba(226,232,240,0.38)' }}>
            Administration
          </Typography>
        )}
        {adminNav.filter((item) => !item.adminOnly || isAdmin).map(renderItem)}
      </Box>

      {/* Signed-in identity */}
      {user && (
        <Box sx={{ flexShrink: 0, p: 1.35, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <Tooltip title={collapsed ? `${user.fullName} · ${titleCase(user.role)}` : ''} placement="right">
            <ListItemButton
              component={RouterLink}
              to="/profile"
              onClick={onNavigate}
              sx={{
                p: collapsed ? 0.75 : 0.9,
                minHeight: 48,
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: 1.1,
                '&:hover': { backgroundColor: 'rgba(255,255,255,0.06)' },
              }}
            >
              <Avatar sx={{ width: 32, height: 32, fontSize: 11.5, backgroundColor: 'rgba(45,212,191,0.18)', color: '#99F6E4', border: '1px solid rgba(45,212,191,0.25)' }}>
                {initials(user.fullName)}
              </Avatar>
              {!collapsed && (
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, color: '#F8FAFC', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.fullName}
                  </Typography>
                  <Typography sx={{ fontSize: '0.68rem', color: 'rgba(226,232,240,0.5)', lineHeight: 1.35, textTransform: 'capitalize' }}>
                    {user.role === 'admin' ? 'System administrator' : 'Hospital staff'}
                  </Typography>
                </Box>
              )}
            </ListItemButton>
          </Tooltip>
        </Box>
      )}
    </Box>
  );
}

export { SidebarContent };
