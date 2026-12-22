import { Box, IconButton, ListItemButton, Tooltip, Typography } from '@mui/material';
import {
  Activity,
  BedDouble,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { MedoraLogo } from '../brand/MedoraBrand';
import { useAuth } from '../../contexts/AuthContext';
import { usersApi } from '../../services/auth';
import { ProfileAvatar } from '../common/ProfileAvatar';
import { accountRoleLabel } from '../../utils/roles';

export const SIDEBAR_WIDTH = 244;
export const SIDEBAR_COLLAPSED_WIDTH = 72;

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
  { label: 'Analytics', to: '/analytics', icon: ChartNoAxesCombined },
  { label: 'Appointments', to: '/appointments', icon: CalendarDays },
  { label: 'Doctors', to: '/doctors', icon: Stethoscope },
  { label: 'Patients', to: '/patients', icon: Users },
  { label: 'Cabins & beds', to: '/cabins', icon: BedDouble },
  { label: 'Admissions', to: '/admissions', icon: ClipboardList },
  { label: 'Operations', to: '/operations', icon: Activity },
  { label: 'Billing & invoices', to: '/billing', icon: ReceiptText },
];

const doctorNav: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, end: true },
  { label: 'My appointments', to: '/appointments', icon: CalendarDays },
  { label: 'My patients', to: '/patients', icon: Users },
  { label: 'Assigned admissions', to: '/admissions', icon: ClipboardList },
  { label: 'Assigned operations', to: '/operations', icon: Activity },
  { label: 'My profile', to: '/profile', icon: UserRound },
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

function GroupLabel({ children }: { children: string }) {
  return (
    <Typography
      component="div"
      sx={{
        px: 1.2,
        mb: 1.05,
        fontSize: 9.5,
        fontWeight: 700,
        letterSpacing: '0.13em',
        textTransform: 'uppercase',
        color: 'rgba(214,230,238,0.62)',
        whiteSpace: 'nowrap',
        fontFamily: '"Manrope Variable", Manrope, sans-serif',
        lineHeight: 1.4,
      }}
    >
      {children}
    </Typography>
  );
}

function SidebarContent({ collapsed, onToggle, onNavigate, isMobile = false }: SidebarContentProps) {
  const location = useLocation();
  const { user, isAdmin, isDoctor } = useAuth();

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
          minHeight: { xs: 38, lg: 39 },
          mb: 0.5,
          px: collapsed ? 0 : 1.45,
          borderRadius: '8px',
          justifyContent: collapsed ? 'center' : 'flex-start',
          gap: 1.25,
          color: active ? '#FFFFFF' : 'rgba(224,237,244,0.82)',
          backgroundColor: active ? 'transparent' : 'transparent',
          background: active ? 'linear-gradient(90deg, #17A398 0%, #0E827A 100%)' : 'transparent',
          boxShadow: active ? '0 5px 14px rgba(9, 92, 86, 0.30)' : 'none',
          transition: 'background-color 150ms ease, color 150ms ease, box-shadow 150ms ease',
          '&:hover': {
            backgroundColor: active ? 'transparent' : 'rgba(255,255,255,0.06)',
            background: active ? 'linear-gradient(90deg, #19AB9F 0%, #0F8C83 100%)' : 'rgba(255,255,255,0.06)',
            color: '#FFFFFF',
          },
          '&.Mui-selected': {
            backgroundColor: 'transparent',
            background: 'linear-gradient(90deg, #17A398 0%, #0E827A 100%)',
            color: '#FFFFFF',
          },
          '&.Mui-selected:hover': {
            backgroundColor: 'transparent',
            background: 'linear-gradient(90deg, #19AB9F 0%, #0F8C83 100%)',
          },
          '& .MuiTouchRipple-root': { color: '#A7F3EA' },
        }}
      >
        <Icon size={18} strokeWidth={active ? 2.05 : 1.8} style={{ color: active ? '#FFFFFF' : 'rgba(214,230,238,0.72)', flexShrink: 0 }} />
        {!collapsed && (
          <Typography component="span" sx={{ fontSize: '0.845rem', fontWeight: active ? 700 : 500, letterSpacing: '-0.004em', flex: 1, whiteSpace: 'nowrap' }}>
            {item.label}
          </Typography>
        )}
        {!collapsed && badge > 0 && (
          <Box
            component="span"
            sx={{
              minWidth: 18,
              height: 18,
              px: 0.55,
              borderRadius: '4px',
              display: 'inline-grid',
              placeItems: 'center',
              backgroundColor: '#C2740C',
              color: '#FFFFFF',
              fontSize: 10.5,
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
              top: 4,
              right: 8,
              width: 6,
              height: 6,
              borderRadius: '50%',
              backgroundColor: '#F59E0B',
              border: '1.5px solid #0E2C39',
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
    <Box
      sx={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'linear-gradient(180deg, #0A2131 0%, #0B2939 46%, #0D3A43 100%)',
        color: '#FFFFFF',
        borderRight: '1px solid rgba(255,255,255,0.06)',
      }}
    >
      {/* Brand header */}
      <Box
        sx={{
          position: 'relative',
          height: 70,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          px: collapsed ? 1 : 2.15,
          borderBottom: '1px solid rgba(255,255,255,0.075)',
        }}
      >
        {collapsed ? <MedoraLogo variant="light" compact size={36} /> : <MedoraLogo variant="light" size={39} />}
        {!isMobile && !collapsed && (
          <Tooltip title="Collapse sidebar" placement="right">
            <IconButton
              aria-label="Collapse sidebar"
              size="small"
              onClick={onToggle}
              sx={{ color: 'rgba(203,213,225,0.58)', borderRadius: '4px', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.07)' } }}
            >
              <ChevronLeft size={16} />
            </IconButton>
          </Tooltip>
        )}
        {isMobile && (
          <IconButton
            aria-label="Close navigation"
            size="small"
            onClick={onToggle}
            sx={{ color: 'rgba(203,213,225,0.7)', borderRadius: '4px', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.07)' } }}
          >
            <X size={17} />
          </IconButton>
        )}
      </Box>

      {!isMobile && collapsed && (
        <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1.1, px: 1 }}>
          <Tooltip title="Expand sidebar" placement="right">
            <IconButton
              aria-label="Expand sidebar"
              size="small"
              onClick={onToggle}
              sx={{ color: 'rgba(203,213,225,0.58)', borderRadius: '4px', '&:hover': { color: '#fff', backgroundColor: 'rgba(255,255,255,0.07)' } }}
            >
              <ChevronRight size={16} />
            </IconButton>
          </Tooltip>
        </Box>
      )}

      {/* Navigation */}
      <Box component="nav" aria-label="Main navigation" className="sidebar-scroll" sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', px: 1.3, pt: 1.65, pb: 1 }}>
        {isDoctor ? (
          <>
            {!collapsed && <GroupLabel>Doctor workspace</GroupLabel>}
            {doctorNav.map(renderItem)}
          </>
        ) : (
          <>
            {!collapsed && <GroupLabel>Hospital operations</GroupLabel>}
            {operationsNav.map(renderItem)}

            <Box sx={{ height: '1px', backgroundColor: 'rgba(255,255,255,0.10)', my: 1.55, mx: 0.8 }} />
            {!collapsed && <GroupLabel>Administration</GroupLabel>}
            {adminNav.filter((item) => !item.adminOnly || isAdmin).map(renderItem)}
          </>
        )}
      </Box>

      {/* Signed-in identity */}
      {user && (
        <Box sx={{ flexShrink: 0, px: 1.3, pb: 1.4 }}>
          <Tooltip title={collapsed ? `${user.fullName} · ${accountRoleLabel(user.role)}` : ''} placement="right">
            <ListItemButton
              component={RouterLink}
              to="/profile"
              onClick={onNavigate}
              sx={{
                p: collapsed ? 0.7 : 1.05,
                minHeight: 54,
                borderRadius: '9px',
                justifyContent: collapsed ? 'center' : 'flex-start',
                gap: 1.1,
                backgroundColor: 'rgba(255,255,255,0.065)',
                border: '1px solid rgba(255,255,255,0.09)',
                '&:hover': { backgroundColor: 'rgba(255,255,255,0.10)' },
              }}
            >
              <ProfileAvatar fullName={user.fullName} photoPath={user.photoPath} kind="user" entityId={user.id} size={32} onDark />
              {!collapsed && (
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: '#F8FAFC', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user.fullName}
                  </Typography>
                  <Typography sx={{ fontSize: '0.68rem', color: 'rgba(203,225,234,0.62)', lineHeight: 1.35, letterSpacing: '0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {accountRoleLabel(user.role)}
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
