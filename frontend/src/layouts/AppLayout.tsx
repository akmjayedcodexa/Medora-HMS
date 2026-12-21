import { Suspense, useEffect, useState } from 'react';
import { Alert, Box, CircularProgress, Drawer, useMediaQuery, useTheme } from '@mui/material';
import { WifiOff } from 'lucide-react';
import { Outlet, useLocation } from 'react-router-dom';
import { Header } from '../components/layout/Header';
import { SidebarContent, SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from '../components/layout/Sidebar';
import { useOnlineStatus } from '../hooks';

const STORAGE_KEY = 'medora.sidebar.collapsed';

/** Authenticated application shell: collapsible sidebar, professional header and content outlet. */
export function AppLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('lg'));
  const location = useLocation();
  const online = useOnlineStatus();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // Ignore storage failures (private mode, etc.).
    }
  }, [collapsed]);

  // Close the mobile navigation drawer whenever the route changes.
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const sidebarWidth = collapsed ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH;

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: 'background.default' }}>
      {!isMobile && (
        <Box
          component="aside"
          sx={{
            width: sidebarWidth,
            flexShrink: 0,
            position: 'fixed',
            top: 0,
            bottom: 0,
            left: 0,
            zIndex: theme.zIndex.drawer,
            transition: 'width 200ms cubic-bezier(0.2, 0.7, 0.2, 1)',
            overflow: 'hidden',
          }}
        >
          <SidebarContent collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
        </Box>
      )}

      {isMobile && (
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: false }}
          PaperProps={{ sx: { width: SIDEBAR_WIDTH, border: 0, backgroundColor: '#10283F' } }}
        >
          <SidebarContent collapsed={false} onToggle={() => setMobileOpen(false)} onNavigate={() => setMobileOpen(false)} isMobile />
        </Drawer>
      )}

      <Box
        component="div"
        sx={{
          flex: 1,
          minWidth: 0,
          ml: isMobile ? 0 : `${sidebarWidth}px`,
          transition: 'margin-left 200ms cubic-bezier(0.2, 0.7, 0.2, 1)',
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
        }}
      >
        <Header onOpenMobileNav={() => setMobileOpen(true)} />

        {!online && (
          <Alert
            severity="warning"
            icon={<WifiOff size={16} />}
            sx={{ borderRadius: 0, borderLeft: 0, borderRight: 0, borderTop: 0, justifyContent: 'center', py: 0.6 }}
          >
            You are offline. Displayed data may be out of date and changes cannot be saved until your connection returns.
          </Alert>
        )}

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: 1680,
            mx: 'auto',
            px: { xs: 2, sm: 2.5, lg: 3.25, xl: 3.75 },
            py: { xs: 2.75, lg: 3.25 },
          }}
        >
          <Suspense
            fallback={
              <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 360 }}>
                <CircularProgress size={26} />
              </Box>
            }
          >
            <Outlet />
          </Suspense>
        </Box>
      </Box>
    </Box>
  );
}
