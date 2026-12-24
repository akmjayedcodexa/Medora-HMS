import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { ArrowLeft, Mail, Send } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks';
import { authApi } from '../../services/auth';
import { parseApiError } from '../../utils/errors';

const schema = z.object({
  email: z.string().trim().min(1, 'Email address is required.').email('Enter a valid email address.'),
});
type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  useDocumentTitle('Forgot password');
  const [availability, setAvailability] = useState<'loading' | 'enabled' | 'disabled'>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
    mode: 'onTouched',
  });

  useEffect(() => {
    let active = true;
    authApi
      .getConfig()
      .then((config) => {
        if (active) setAvailability(config.emailPasswordRecoveryEnabled ? 'enabled' : 'disabled');
      })
      .catch(() => {
        if (active) setAvailability('disabled');
      });
    return () => {
      active = false;
    };
  }, []);

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setMessage(null);
    try {
      const result = await authApi.forgotPassword(values.email.trim());
      setMessage(result.message);
    } catch (error) {
      setServerError(parseApiError(error).message);
    }
  };

  return (
    <Box>
      <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
        Account recovery
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
        Reset your password
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.75, lineHeight: 1.6 }}>
        Enter your work email address and we will send a single-use reset link if email delivery is configured.
      </Typography>

      {availability === 'loading' && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 2 }}>
          <CircularProgress size={18} />
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Checking recovery availability…</Typography>
        </Box>
      )}

      {availability === 'disabled' && (
        <>
          <Alert severity="info" sx={{ mb: 2.5 }}>
            Email password recovery is not configured for this deployment. Contact a system administrator for an assisted password reset; they can issue a temporary password that must be changed at first sign-in.
          </Alert>
          <Button component={RouterLink} to="/login" variant="outlined" fullWidth startIcon={<ArrowLeft size={15} />}>
            Back to sign in
          </Button>
        </>
      )}

      {availability === 'enabled' && (
        <>
          {message && (
            <Alert severity="success" sx={{ mb: 2.25 }} onClose={() => setMessage(null)}>
              {message}
            </Alert>
          )}
          {serverError && (
            <Alert severity="error" sx={{ mb: 2.25 }} onClose={() => setServerError(null)}>
              {serverError}
            </Alert>
          )}
          {!message && (
            <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
              <TextField
                label="Work email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="name@medora.health"
                error={Boolean(errors.email)}
                helperText={errors.email?.message}
                InputProps={{ startAdornment: <InputAdornment position="start"><Mail size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
                {...register('email')}
              />
              <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<Send size={15} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
                {isSubmitting ? 'Sending reset link…' : 'Send reset link'}
              </Button>
            </Box>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.25, textAlign: 'center', fontSize: '0.8125rem' }}>
            <Link component={RouterLink} to="/login" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
              Back to sign in
            </Link>
          </Typography>
        </>
      )}
    </Box>
  );
}
