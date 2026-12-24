import { useState } from 'react';
import { Alert, Box, Button, IconButton, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks';
import { authApi } from '../../services/auth';
import { parseApiError } from '../../utils/errors';
import { extractAuthToken } from '../../utils/authFlow';

const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const schema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Use at least 8 characters.')
      .max(72, 'Password must be 72 characters or fewer.')
      .regex(strongPassword, 'Include uppercase, lowercase, a number and a special character.'),
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
type FormValues = z.infer<typeof schema>;

export default function ResetPasswordPage() {
  useDocumentTitle('Reset password');
  const [searchParams] = useSearchParams();
  const token = extractAuthToken(window.location.hash, searchParams.toString());
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      await authApi.resetPassword({ token, ...values });
      setCompleted(true);
    } catch (error) {
      setServerError(parseApiError(error).message);
    }
  };

  if (!token) {
    return (
      <Box>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 1.25 }}>
          Reset link missing
        </Typography>
        <Alert severity="error" sx={{ mb: 2.5 }}>
          This password reset link is incomplete or invalid. Request a new reset link or contact a system administrator.
        </Alert>
        <Button component={RouterLink} to="/forgot-password" variant="contained" fullWidth startIcon={<ArrowLeft size={15} />}>
          Request a new link
        </Button>
      </Box>
    );
  }

  if (completed) {
    return (
      <Box>
        <Box sx={{ width: 52, height: 52, borderRadius: '8px', display: 'grid', placeItems: 'center', backgroundColor: '#ECFDF3', color: 'success.main', border: '1px solid #B5E8C8', mb: 2.25 }}>
          <CheckCircle2 size={24} />
        </Box>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 1.25 }}>
          Password reset
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
          Your password has been updated and all earlier sessions were signed out. Sign in with your new password{` (MFA remains required if it was already enabled).`}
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
        Account recovery
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
        Choose a new password
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
        Use a strong password or passphrase of 8–72 characters. This reset link works once and expires shortly.
      </Typography>
      {serverError && (
        <Alert severity="error" sx={{ mb: 2.25 }} onClose={() => setServerError(null)}>
          {serverError}
        </Alert>
      )}
      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
        <TextField
          label="New password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          autoFocus
          error={Boolean(errors.newPassword)}
          helperText={errors.newPassword?.message ?? '8–72 characters with upper, lower, number and special character.'}
          InputProps={{
            startAdornment: <InputAdornment position="start"><Lock size={15} style={{ color: '#64748B' }} /></InputAdornment>,
            endAdornment: (
              <InputAdornment position="end">
                <IconButton aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)} edge="end" size="small" type="button">
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </IconButton>
              </InputAdornment>
            ),
          }}
          {...register('newPassword')}
        />
        <TextField
          label="Confirm new password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          error={Boolean(errors.confirmPassword)}
          helperText={errors.confirmPassword?.message}
          InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
          {...register('confirmPassword')}
        />
        <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<ArrowRight size={16} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          {isSubmitting ? 'Resetting password…' : 'Reset password'}
        </Button>
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.5, textAlign: 'center', fontSize: '0.8125rem' }}>
        <Link component={RouterLink} to="/login" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
          Back to sign in
        </Link>
      </Typography>
    </Box>
  );
}
