import { useState } from 'react';
import { Alert, Box, Button, Collapse, Divider, IconButton, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { FlaskConical, Lock, Mail, Eye, EyeOff, ArrowRight } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { parseApiError } from '../../utils/errors';

const schema = z.object({
  email: z.string().trim().min(1, 'Email address is required.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

type FormValues = z.infer<typeof schema>;

const showDemo = import.meta.env.DEV && import.meta.env.VITE_SHOW_DEMO_CREDENTIALS !== 'false';

const demoAccounts = [
  { label: 'System administrator', email: 'admin@medora.health', password: 'Admin@12345', detail: 'Full access + staff approvals & audit log' },
  { label: 'Hospital staff', email: 'staff@medora.health', password: 'Staff@12345', detail: 'Clinical, scheduling and billing operations' },
];

export default function LoginPage() {
  useDocumentTitle('Sign in');
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' }, mode: 'onTouched' });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const user = await login(values.email.trim(), values.password);
      toast.success(`Welcome back, ${user.fullName.split(' ')[0]}.`);
      navigate(redirectTo, { replace: true });
    } catch (error) {
      const parsed = parseApiError(error);
      setServerError(parsed.message);
    }
  };

  const useDemo = (email: string, password: string) => {
    setValue('email', email, { shouldValidate: true });
    setValue('password', password, { shouldValidate: true });
    clearErrors();
    setServerError(null);
  };

  return (
    <Box>
      <Typography variant="overline" sx={{ color: 'secondary.dark', display: 'block', mb: 0.75 }}>
        Staff sign in
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.75rem', sm: '2rem' }, mb: 1 }}>
        Welcome back
      </Typography>
      <Typography variant="body1" sx={{ color: 'text.secondary', mb: 3.25 }}>
        Sign in to coordinate appointments, inpatient care, surgical schedules and billing.
      </Typography>

      {serverError && (
        <Alert severity="error" sx={{ mb: 2.25 }} onClose={() => setServerError(null)}>
          {serverError}
        </Alert>
      )}

      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <TextField
          label="Work email"
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="name@medora.health"
          error={Boolean(errors.email)}
          helperText={errors.email?.message}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Mail size={16} style={{ color: '#64748B' }} />
              </InputAdornment>
            ),
          }}
          {...register('email')}
        />
        <TextField
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="current-password"
          placeholder="Enter your password"
          error={Boolean(errors.password)}
          helperText={errors.password?.message}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Lock size={16} style={{ color: '#64748B' }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((value) => !value)}
                  edge="end"
                  size="small"
                  type="button"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </IconButton>
              </InputAdornment>
            ),
          }}
          {...register('password')}
        />

        <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<ArrowRight size={16} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          {isSubmitting ? 'Signing in…' : 'Sign in to Medora'}
        </Button>
      </Box>

      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.5, textAlign: 'center' }}>
        New to the hospital team?{' '}
        <Link component={RouterLink} to="/register" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
          Request a staff account
        </Link>
      </Typography>

      {showDemo && (
        <Box sx={{ mt: 3.5, pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
          <Box
            component="button"
            type="button"
            onClick={() => setDemoOpen((value) => !value)}
            aria-expanded={demoOpen}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.9,
              border: 0,
              p: 0,
              background: 'transparent',
              cursor: 'pointer',
              color: 'text.secondary',
              fontSize: 12.5,
              fontWeight: 600,
              '&:hover': { color: 'text.primary' },
            }}
          >
            <FlaskConical size={14} />
            Development demo accounts
            <Box component="span" sx={{ ml: 'auto', fontSize: 11.5, fontWeight: 500, color: 'text.disabled' }}>
              {demoOpen ? 'Hide' : 'Show'}
            </Box>
          </Box>
          <Collapse in={demoOpen}>
            <Box sx={{ mt: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: '10px', backgroundColor: '#F8FAFC', overflow: 'hidden' }}>
              {demoAccounts.map((account, index) => (
                <Box key={account.email}>
                  {index > 0 && <Divider />}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, py: 1.15 }}>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', fontSize: 12 }}>
                        {account.label}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: 11.5 }}>
                        {account.email} · {account.password}
                      </Typography>
                    </Box>
                    <Button size="small" variant="outlined" onClick={() => useDemo(account.email, account.password)} sx={{ minHeight: 28, fontSize: 11.5, px: 1.1 }}>
                      Use
                    </Button>
                  </Box>
                </Box>
              ))}
            </Box>
            <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.disabled', fontSize: 11.5 }}>
              Seeded for local evaluation only. Demo accounts are never created in production.
            </Typography>
          </Collapse>
        </Box>
      )}
    </Box>
  );
}
