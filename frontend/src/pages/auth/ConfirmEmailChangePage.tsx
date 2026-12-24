import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks';
import { authApi } from '../../services/auth';
import { useAuth } from '../../contexts/AuthContext';
import { parseApiError } from '../../utils/errors';
import { extractAuthToken } from '../../utils/authFlow';

export default function ConfirmEmailChangePage() {
  useDocumentTitle('Confirm email change');
  const [searchParams] = useSearchParams();
  const token = extractAuthToken(window.location.hash, searchParams.toString());
  const { clearSession } = useAuth();
  const [state, setState] = useState<'working' | 'success' | 'error'>(token ? 'working' : 'error');
  const [email, setEmail] = useState('');
  const [error, setError] = useState(token ? null : 'This email verification link is incomplete or invalid.');
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    let active = true;
    authApi
      .confirmEmailChange(token)
      .then((result) => {
        if (!active) return;
        clearSession();
        setEmail(result.email);
        setState('success');
      })
      .catch((err) => {
        if (!active) return;
        setError(parseApiError(err).message);
        setState('error');
      });
    return () => {
      active = false;
    };
  }, [token, clearSession]);

  if (state === 'working') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 4 }}>
        <CircularProgress size={22} />
        <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center' }}>Confirming your new email address…</Typography>
      </Box>
    );
  }

  if (state === 'success') {
    return (
      <Box>
        <Box sx={{ width: 52, height: 52, borderRadius: '8px', display: 'grid', placeItems: 'center', backgroundColor: '#ECFDF3', color: 'success.main', border: '1px solid #B5E8C8', mb: 2.25 }}>
          <CheckCircle2 size={24} />
        </Box>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 1.25 }}>
          Email address confirmed
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
          Your Medora HMS sign-in email is now <strong>{email}</strong>. All earlier sessions and pending password-reset links were invalidated. Sign in again with your new email address{` (and authenticator code if MFA is enabled).`}
        </Typography>
        <Button component={RouterLink} to="/login" variant="contained" size="large" fullWidth endIcon={<ArrowRight size={16} />} sx={{ justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          Go to sign in
        </Button>
      </Box>
    );
  }

  return (
    <Box>
      <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
        Account security
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 1.25 }}>
        Email change could not be confirmed
      </Typography>
      <Alert severity="error" sx={{ mb: 2.5 }}>
        {error}
      </Alert>
      <Button component={RouterLink} to="/login" variant="outlined" fullWidth startIcon={<ArrowLeft size={15} />}>
        Back to sign in
      </Button>
    </Box>
  );
}
