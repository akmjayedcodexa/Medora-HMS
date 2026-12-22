import { useState } from 'react';
import { Box, ButtonBase, CircularProgress, Divider, Menu, MenuItem, Typography } from '@mui/material';
import { ChevronDown, LogOut, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { ProfileAvatar } from '../common/ProfileAvatar';
import { accountRoleLabel, shortRoleLabel } from '../../utils/roles';

/** Header account dropdown: profile shortcut and secure sign out. */
export function ProfileMenu() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  if (!user) return null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
      toast.info('You have been signed out.');
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
      setAnchorEl(null);
    }
  };

  return (
    <>
      <ButtonBase
        onClick={(event) => setAnchorEl(event.currentTarget)}
        aria-label="Open profile menu"
        aria-haspopup="menu"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.85,
          height: 38,
          pl: 0.45,
          pr: { xs: 0.4, lg: 0.85 },
          borderRadius: '6px',
          border: '1px solid transparent',
          transition: 'background-color 150ms ease, border-color 150ms ease',
          '&:hover, &.Mui-focusVisible': { backgroundColor: '#F8FAFC', borderColor: 'divider' },
        }}
      >
        <ProfileAvatar fullName={user.fullName} photoPath={user.photoPath} kind="user" entityId={user.id} size={29} />
        <Box sx={{ display: { xs: 'none', lg: 'block' }, textAlign: 'left', minWidth: 0 }}>
          <Typography sx={{ fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.25, color: 'text.primary', whiteSpace: 'nowrap' }}>
            {user.fullName}
          </Typography>
          <Typography sx={{ fontSize: '0.68rem', color: 'text.secondary', lineHeight: 1.35 }}>
            {shortRoleLabel(user.role)}
          </Typography>
        </Box>
        <ChevronDown size={14} style={{ color: '#64748B', flexShrink: 0 }} />
      </ButtonBase>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => !signingOut && setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, minWidth: 244 } } }}
      >
        <Box sx={{ px: 1.5, pt: 1, pb: 1.25 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, lineHeight: 1.35 }} noWrap>
            {user.fullName}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 0.8 }} noWrap>
            {user.email}
          </Typography>
          <Box
            component="span"
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 21,
              px: 0.85,
              borderRadius: '4px',
              backgroundColor: user.role === 'admin' ? '#EEF2F7' : user.role === 'doctor' ? '#EAF3FE' : '#E6F6F4',
              color: user.role === 'admin' ? '#16324F' : user.role === 'doctor' ? '#1D5FA8' : '#0B7C72',
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {shortRoleLabel(user.role)}
          </Box>
        </Box>
        <Divider sx={{ mb: 0.75 }} />
        <MenuItem
          onClick={() => {
            setAnchorEl(null);
            navigate('/profile');
          }}
        >
          <UserRound size={15} style={{ color: '#64748B' }} />
          My profile
        </MenuItem>
        <MenuItem onClick={handleSignOut} disabled={signingOut} sx={{ color: 'error.main' }}>
          {signingOut ? <CircularProgress size={14} color="inherit" /> : <LogOut size={15} />}
          {signingOut ? 'Signing out…' : 'Sign out'}
        </MenuItem>
      </Menu>
    </>
  );
}
