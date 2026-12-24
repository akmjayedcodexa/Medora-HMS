import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, IconButton, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { Check, Eye, EyeOff, Mail, UserRound, Lock, ArrowRight, CheckCircle2, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { authApi } from '../../services/auth';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { parseApiError } from '../../utils/errors';

const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

export const schema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your full name.').max(120, 'Name is too long.'),
    email: z.string().trim().min(1, 'Email address is required.').email('Enter a valid email address.'),
    password: z
      .string()
      .min(8, 'Use at least 8 characters.')
      .max(72, 'Password must be 72 characters or fewer.')
      .regex(strongPassword, 'Include uppercase, lowercase, a number and a special character.'),
    confirmPassword: z.string().min(1, 'Confirm your password.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

type FormValues = z.infer<typeof schema>;

const rules = [
  { label: 'At least 8 characters', test: (value: string) => value.length >= 8 && value.length <= 72 },
  { label: 'One uppercase letter', test: (value: string) => /[A-Z]/.test(value) },
  { label: 'One lowercase letter', test: (value: string) => /[a-z]/.test(value) },
  { label: 'One number', test: (value: string) => /\d/.test(value) },
  { label: 'One special character', test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export default function RegisterPage() {
  useDocumentTitle('Request access');
  const navigate = useNavigate();
  const toast = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{ fullName: string; email: string } | null>(null);
  const [registrationState, setRegistrationState] = useState<'loading' | 'enabled' | 'disabled'>('loading');

  useEffect(() => {
    let active = true;
    authApi
      .getConfig()
      .then((config) => {
        if (active) setRegistrationState(config.registrationEnabled ? 'enabled' : 'disabled');
      })
      .catch(() => {
        if (active) setRegistrationState('disabled');
      });
    return () => {
      active = false;
    };
  }, []);

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  const passwordValue = watch('password') ?? '';

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const result = await authApi.register(values);
      setSubmitted({ fullName: result.fullName, email: result.email });
      toast.success('Registration request submitted for approval.');
    } catch (error) {
      const parsed = parseApiError(error);
      setServerError(parsed.message);
      for (const detail of parsed.details) {
        if (detail.field && ['fullName', 'email', 'password', 'confirmPassword'].includes(detail.field)) {
          setError(detail.field as keyof FormValues, { type: 'server', message: detail.message });
        }
      }
    }
  };

  if (registrationState === 'loading') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, py: 4 }}>
        <CircularProgress size={22} />
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>Checking registration availability…</Typography>
      </Box>
    );
  }

  if (registrationState === 'disabled') {
    return (
      <Box>
        <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
          Staff registration
        </Typography>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
          Access by administrator invitation
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
          Public staff registration is disabled for this Medora HMS deployment. Contact your hospital administrator to have an account created securely.
        </Typography>
        <Alert severity="info" sx={{ mb: 2.5 }}>
          Existing staff can sign in with the credentials provided by their administrator.
        </Alert>
        <Button variant="contained" size="large" fullWidth endIcon={<ArrowRight size={16} />} onClick={() => navigate('/login', { replace: true })} sx={{ justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          Back to sign in
        </Button>
      </Box>
    );
  }

  if (submitted) {
    return (
      <Box>
        <Box
          sx={{
            width: 52,
            height: 52,
            borderRadius: '8px',
            display: 'grid',
            placeItems: 'center',
            backgroundColor: '#ECFDF3',
            color: 'success.main',
            border: '1px solid #B5E8C8',
            mb: 2.25,
          }}
        >
          <CheckCircle2 size={24} />
        </Box>
        <Typography variant="overline" sx={{ color: 'secondary.dark', display: 'block', mb: 0.75 }}>
          Registration received
        </Typography>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.75rem', sm: '2rem' }, mb: 1.25 }}>
          Request submitted
        </Typography>
        <Typography variant="body1" sx={{ color: 'text.secondary', mb: 2.5 }}>
          Thank you, {submitted.fullName.split(' ')[0]}. Your staff account request for <strong>{submitted.email}</strong> is now waiting for administrator approval.
        </Typography>
        <Alert severity="info" sx={{ mb: 3 }}>
          Once an administrator approves your request, you will be able to sign in with the email and password you just chose. If it is not approved, a system administrator can explain why.
        </Alert>
        <Button variant="contained" size="large" fullWidth endIcon={<ArrowRight size={16} />} onClick={() => navigate('/login', { replace: true })} sx={{ justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          Back to sign in
        </Button>
      </Box>
    );
  }

  return (
    <Box>
      <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
        Staff registration
      </Typography>
      <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
        Request staff access
      </Typography>
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
        Create a hospital staff account. An administrator reviews every request before access is granted.
      </Typography>

      {serverError && (
        <Alert severity="error" sx={{ mb: 2.25 }} onClose={() => setServerError(null)}>
          {serverError}
        </Alert>
      )}

      <Box component="form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.85 }}>
        <TextField
          label="Full name"
          autoComplete="name"
          autoFocus
          placeholder="e.g. Priya Raman"
          error={Boolean(errors.fullName)}
          helperText={errors.fullName?.message}
          InputProps={{ startAdornment: <InputAdornment position="start"><UserRound size={16} style={{ color: '#64748B' }} /></InputAdornment> }}
          {...register('fullName')}
        />
        <TextField
          label="Work email"
          type="email"
          autoComplete="email"
          placeholder="name@medora.health"
          error={Boolean(errors.email)}
          helperText={errors.email?.message}
          InputProps={{ startAdornment: <InputAdornment position="start"><Mail size={16} style={{ color: '#64748B' }} /></InputAdornment> }}
          {...register('email')}
        />
        <Box>
          <TextField
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Create a strong password"
            error={Boolean(errors.password)}
            helperText={errors.password?.message}
            InputProps={{
              startAdornment: <InputAdornment position="start"><Lock size={16} style={{ color: '#64748B' }} /></InputAdornment>,
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton type="button" size="small" edge="end" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
            {...register('password')}
          />
          {passwordValue.length > 0 && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '5px 12px', mt: 1 }}>
              {rules.map((rule) => {
                const passed = rule.test(passwordValue);
                return (
                  <Box key={rule.label} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.45, color: passed ? 'success.dark' : 'text.secondary', fontSize: 11.5, fontWeight: 500 }}>
                    {passed ? <Check size={12.5} strokeWidth={2.5} /> : <X size={12.5} style={{ color: '#94A3B8' }} />}
                    {rule.label}
                  </Box>
                );
              })}
            </Box>
          )}
        </Box>
        <TextField
          label="Confirm password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Re-enter your password"
          error={Boolean(errors.confirmPassword)}
          helperText={errors.confirmPassword?.message}
          InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={16} style={{ color: '#64748B' }} /></InputAdornment> }}
          {...register('confirmPassword')}
        />

        <Alert severity="info" sx={{ mt: 0.25, fontSize: '0.8125rem' }}>
          New accounts start with <strong>staff</strong> permissions and remain pending until an administrator approves them.
        </Alert>

        <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<ArrowRight size={16} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2.25, pr: 1.75 }}>
          {isSubmitting ? 'Submitting request…' : 'Submit request'}
        </Button>
      </Box>

      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.5, textAlign: 'center' }}>
        Already have an account?{' '}
        <Link component={RouterLink} to="/login" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
          Sign in
        </Link>
      </Typography>
    </Box>
  );
}
