import { useState } from 'react';
import { Alert, Box, Button, Collapse, Divider, IconButton, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { Eye, EyeOff, FlaskConical, Lock, Mail, ArrowRight } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { parseApiError } from '../../utils/errors';

export const schema = z.object({
  email: z.string().trim().min(1, 'Email address is required.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

type FormValues = z.infer<typeof schema>;

const showDemo = import.meta.env.DEV && import.meta.env.VITE_SHOW_DEMO_CREDENTIALS !== 'false';

const demoAccounts = [
  { label: 'System administrator', email: 'admin@medora.health', password: 'Admin@12345', detail: 'All modules, account approvals, audit log' },
  { label: 'Hospital staff', email: 'staff@medora.health', password: 'Staff@12345', detail: 'Clinical, scheduling and billing operations' },
  { label: 'Doctor', email: 'aisha.rahman@medora.health', password: 'Doctor@12345', detail: 'Scoped clinical workspace, assigned patients and consultation notes' },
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
      toast.success(`Signed in as ${user.fullName}.`);
      navigate(user.role === 'doctor' ? '/' : redirectTo, { replace: true });
    } catch (error) {
      setServerError(parseApiError(error).message);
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
      <Typography
        component="div"
        sx={{
          color: '#0B7A70',
          fontFamily: '"Manrope Variable", Manrope, sans-serif',
          fontSize: '0.65625rem',
          fontWeight: 700,
          letterSpacing: '0.13em',
          textTransform: 'uppercase',
          mb: 0.8,
        }}
      >
        Medora staff access
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
        Sign in
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.75, lineHeight: 1.6 }}>
        Use your hospital staff account to open the operations workspace.
      </Typography>

      {serverError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setServerError(null)}>
          {serverError}
        </Alert>
      )}

      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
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
                <Mail size={15} style={{ color: '#64748B' }} />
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
                <Lock size={15} style={{ color: '#64748B' }} />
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

        <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<ArrowRight size={15} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </Box>

      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.25, textAlign: 'center', fontSize: '0.8125rem' }}>
        Need staff access?{' '}
        <Link component={RouterLink} to="/register" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
          Request an account
        </Link>
      </Typography>

      {showDemo && (
        <Box
          sx={{ mt: 3, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}
          // Keep focus in the form field while using the demo helper so blur validation
          // does not shift the layout between mousedown and mouseup on these controls.
          onMouseDown={(event) => event.preventDefault()}
        >
          <Box
            component="button"
            type="button"
            onClick={() => setDemoOpen((value) => !value)}
            aria-expanded={demoOpen}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              width: '100%',
              border: 0,
              p: 0,
              background: 'transparent',
              cursor: 'pointer',
              color: 'text.secondary',
              fontSize: 12,
              fontWeight: 600,
              '&:hover': { color: 'text.primary' },
            }}
          >
            <FlaskConical size={13.5} />
            Demo accounts (development only)
            <Box component="span" sx={{ ml: 'auto', fontSize: 11.5, fontWeight: 500, color: 'text.disabled' }}>
              {demoOpen ? 'Hide' : 'Show'}
            </Box>
          </Box>
          <Collapse in={demoOpen}>
            <Box sx={{ mt: 1.1, border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#F7F9FC', overflow: 'hidden' }}>
              {demoAccounts.map((account, index) => (
                <Box key={account.email}>
                  {index > 0 && <Divider />}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.15, px: 1.35, py: 1 }}>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', fontSize: 11.5 }}>
                        {account.label}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: 11 }}>
                        {account.email} · {account.password}
                      </Typography>
                    </Box>
                    <Button size="small" variant="outlined" onClick={() => useDemo(account.email, account.password)} sx={{ minHeight: 26, fontSize: 11, px: 1 }}>
                      Use
                    </Button>
                  </Box>
                </Box>
              ))}
            </Box>
            <Typography variant="caption" sx={{ display: 'block', mt: 0.85, color: 'text.disabled', fontSize: 11 }}>
              Seeded for local evaluation. Never load demo accounts in production.
            </Typography>
          </Collapse>
        </Box>
      )}
    </Box>
  );
}
