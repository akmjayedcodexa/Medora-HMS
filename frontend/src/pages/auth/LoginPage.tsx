import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Checkbox, FormControlLabel, IconButton, InputAdornment, Link, TextField, Typography } from '@mui/material';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { authApi } from '../../services/auth';
import { setAccessToken } from '../../services/api';
import { parseApiError } from '../../utils/errors';
import { safeInternalRedirect } from '../../utils/authFlow';
import type { AuthConfigResponse, AuthResponse, MfaSetupResponse } from '../../types';

const DevDemoAccounts = import.meta.env.DEV ? lazy(() => import('../../components/auth/DevDemoAccounts')) : null;
import { MfaSetupInstructions, RecoveryCodesList } from '../../components/common/MfaSetupInstructions';

export const schema = z.object({
  email: z.string().trim().min(1, 'Email address is required.').email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

const changeRequiredSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your temporary password.'),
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
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ['newPassword'],
    message: 'New password must differ from the temporary password.',
  });

type FormValues = z.infer<typeof schema>;
type ChangeRequiredValues = z.infer<typeof changeRequiredSchema>;
type LoginStep = 'credentials' | 'password-change' | 'mfa-verify' | 'mfa-enroll' | 'mfa-recovery-codes';

export default function LoginPage() {
  useDocumentTitle('Sign in');
  const { login, completeAuthentication, clearSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [config, setConfig] = useState<AuthConfigResponse | null>(null);
  const [step, setStep] = useState<LoginStep>('credentials');
  const [pendingEmail, setPendingEmail] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaUseRecovery, setMfaUseRecovery] = useState(false);
  const [mfaInput, setMfaInput] = useState('');
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [enrollmentSetup, setEnrollmentSetup] = useState<MfaSetupResponse | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pendingSession, setPendingSession] = useState<AuthResponse | null>(null);
  const [codesSaved, setCodesSaved] = useState(false);
  const completedRef = useRef(false);
  const redirectTo = safeInternalRedirect((location.state as { from?: string } | null)?.from);

  const {
    register,
    handleSubmit,
    setValue,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' }, mode: 'onTouched' });

  const changeForm = useForm<ChangeRequiredValues>({
    resolver: zodResolver(changeRequiredSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    mode: 'onTouched',
  });

  useEffect(() => {
    let active = true;
    authApi
      .getConfig()
      .then((result) => {
        if (active) setConfig(result);
      })
      .catch(() => {
        if (active) setConfig({ registrationEnabled: false, emailPasswordRecoveryEnabled: false });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (!completedRef.current) setAccessToken(null);
    };
  }, []);

  const finishSignIn = (user: { fullName: string; role: string }) => {
    completedRef.current = true;
    toast.success(`Signed in as ${user.fullName}.`);
    navigate(user.role === 'doctor' ? '/' : redirectTo, { replace: true });
  };

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    setNotice(null);
    setPendingEmail(values.email.trim());
    try {
      const result = await login(values.email.trim(), values.password);
      if ('mfaRequired' in result) {
        setMfaChallengeToken(result.challengeToken);
        setMfaInput('');
        setMfaUseRecovery(false);
        setMfaError(null);
        setStep('mfa-verify');
        return;
      }
      if ('mfaEnrollmentRequired' in result) {
        setMfaChallengeToken(result.enrollmentToken);
        setStep('mfa-enroll');
        setEnrollmentSetup(null);
        setMfaError(null);
        try {
          setEnrollmentSetup(await authApi.startMfaEnrollment(result.enrollmentToken));
        } catch (setupError) {
          setServerError(parseApiError(setupError).message);
          setStep('credentials');
        }
        return;
      }
      if (result.passwordChangeRequired) {
        setStep('password-change');
        changeForm.reset({ currentPassword: '', newPassword: '', confirmPassword: '' });
        return;
      }
      finishSignIn(result.user);
    } catch (error) {
      setServerError(parseApiError(error).message);
    }
  };

  const onChangeRequiredSubmit = async (values: ChangeRequiredValues) => {
    setServerError(null);
    try {
      await authApi.changeRequiredPassword(values);
      clearSession();
      changeForm.reset();
      setStep('credentials');
      setValue('email', pendingEmail);
      setValue('password', '');
      setNotice('Temporary password changed. Sign in with your new password.');
      toast.success('Password changed. Sign in with your new password.');
    } catch (error) {
      const parsed = parseApiError(error);
      setServerError(parsed.message);
      if (parsed.code === 'INVALID_CURRENT_PASSWORD') {
        changeForm.setError('currentPassword', { type: 'server', message: 'The temporary password is incorrect.' });
      }
      for (const detail of parsed.details) {
        if (detail.field === 'currentPassword' || detail.field === 'newPassword' || detail.field === 'confirmPassword') {
          changeForm.setError(detail.field, { type: 'server', message: detail.message });
        }
      }
    }
  };

  const cancelRestrictedFlow = () => {
    clearSession();
    setStep('credentials');
    setServerError(null);
    setMfaError(null);
    setMfaInput('');
    setEnrollmentSetup(null);
  };

  const onMfaVerify = async (event: React.FormEvent) => {
    event.preventDefault();
    setMfaError(null);
    const trimmed = mfaInput.trim();
    if (!trimmed) {
      setMfaError(mfaUseRecovery ? 'Enter one of your recovery codes.' : 'Enter the 6-digit code from your authenticator app.');
      return;
    }
    if (!mfaUseRecovery && !/^\d{6}$/.test(trimmed)) {
      setMfaError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setMfaBusy(true);
    try {
      const session = await authApi.verifyMfa(
        mfaChallengeToken,
        mfaUseRecovery ? { recoveryCode: trimmed } : { code: trimmed },
      );
      completeAuthentication(session);
      finishSignIn(session.user);
    } catch (error) {
      const parsed = parseApiError(error);
      if (parsed.code === 'AUTH_CHALLENGE_INVALID' || parsed.code === 'INVALID_MFA_CODE' && parsed.message.includes('expired')) {
        setStep('credentials');
        setServerError(parsed.message);
      } else {
        setMfaError(parsed.message);
      }
    } finally {
      setMfaBusy(false);
    }
  };

  const onMfaEnrollComplete = async (event: React.FormEvent) => {
    event.preventDefault();
    setMfaError(null);
    const trimmed = mfaInput.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setMfaError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setMfaBusy(true);
    try {
      const result = await authApi.completeMfaEnrollment(mfaChallengeToken, trimmed);
      setPendingSession({ user: result.user, accessToken: result.accessToken });
      setRecoveryCodes(result.recoveryCodes);
      setCodesSaved(false);
      setMfaInput('');
      setStep('mfa-recovery-codes');
    } catch (error) {
      const parsed = parseApiError(error);
      if (parsed.code === 'AUTH_CHALLENGE_INVALID') {
        setStep('credentials');
        setServerError(parsed.message);
      } else {
        setMfaError(parsed.message);
      }
    } finally {
      setMfaBusy(false);
    }
  };

  const finishEnrollment = () => {
    if (!pendingSession) return;
    completeAuthentication(pendingSession);
    finishSignIn(pendingSession.user);
  };

  const useDemo = (email: string, password: string) => {
    setStep('credentials');
    setServerError(null);
    setValue('email', email, { shouldValidate: true });
    setValue('password', password, { shouldValidate: true });
    clearErrors();
  };

  if (step === 'password-change') {
    const {
      register: registerChange,
      handleSubmit: handleChangeSubmit,
      formState: { errors: changeErrors, isSubmitting: changeSubmitting },
    } = changeForm;
    return (
      <Box key="password-change-step">
        <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
          Account security
        </Typography>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
          Change temporary password
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
          {pendingEmail ? `For ${pendingEmail}. ` : ''}Choose a new password before opening the workspace. All other sessions will be signed out.
        </Typography>
        {serverError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setServerError(null)}>
            {serverError}
          </Alert>
        )}
        <Box component="form" noValidate onSubmit={handleChangeSubmit(onChangeRequiredSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
          <TextField
            label="Temporary password"
            type="password"
            autoComplete="current-password"
            error={Boolean(changeErrors.currentPassword)}
            helperText={changeErrors.currentPassword?.message}
            InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
            {...registerChange('currentPassword')}
          />
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters with upper, lower, number and symbol"
            error={Boolean(changeErrors.newPassword)}
            helperText={changeErrors.newPassword?.message ?? 'Up to 72 characters; a longer passphrase is recommended.'}
            InputProps={{ startAdornment: <InputAdornment position="start"><KeyRound size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
            {...registerChange('newPassword')}
          />
          <TextField
            label="Confirm new password"
            type="password"
            autoComplete="new-password"
            error={Boolean(changeErrors.confirmPassword)}
            helperText={changeErrors.confirmPassword?.message}
            InputProps={{ startAdornment: <InputAdornment position="start"><Lock size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
            {...registerChange('confirmPassword')}
          />
          <Button type="submit" variant="contained" size="large" disabled={changeSubmitting} endIcon={<ArrowRight size={15} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
            {changeSubmitting ? 'Updating password…' : 'Change password'}
          </Button>
          <Button type="button" color="inherit" onClick={cancelRestrictedFlow} disabled={changeSubmitting} sx={{ alignSelf: 'center' }}>
            Cancel and sign in as another account
          </Button>
        </Box>
      </Box>
    );
  }

  if (step === 'mfa-verify') {
    return (
      <Box key="mfa-verify-step">
        <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
          Two-factor verification
        </Typography>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
          Confirm it&apos;s you
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.5, lineHeight: 1.6 }}>
          Enter the code from your authenticator app for {pendingEmail || 'your account'}.
        </Typography>
        {serverError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setServerError(null)}>
            {serverError}
          </Alert>
        )}
        {mfaError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMfaError(null)}>
            {mfaError}
          </Alert>
        )}
        <Box component="form" noValidate onSubmit={onMfaVerify} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
          <TextField
            label={mfaUseRecovery ? 'Recovery code' : 'Authenticator code'}
            autoFocus
            autoComplete="one-time-code"
            placeholder={mfaUseRecovery ? 'XXXX-XXXX-XXXX-XXXX' : '000000'}
            inputProps={mfaUseRecovery ? undefined : { inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
            value={mfaInput}
            onChange={(event) => setMfaInput(event.target.value)}
            InputProps={{ startAdornment: <InputAdornment position="start"><ShieldCheck size={15} style={{ color: '#64748B' }} /></InputAdornment> }}
          />
          <Button type="submit" variant="contained" size="large" disabled={mfaBusy} endIcon={<ArrowRight size={15} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
            {mfaBusy ? 'Verifying…' : 'Verify and sign in'}
          </Button>
          <Button
            type="button"
            color="inherit"
            onClick={() => {
              setMfaUseRecovery((value) => !value);
              setMfaInput('');
              setMfaError(null);
            }}
            disabled={mfaBusy}
            sx={{ alignSelf: 'center', fontSize: '0.78rem' }}
          >
            {mfaUseRecovery ? 'Use authenticator app instead' : 'Use a recovery code instead'}
          </Button>
          <Button type="button" color="inherit" onClick={cancelRestrictedFlow} disabled={mfaBusy} sx={{ alignSelf: 'center', fontSize: '0.78rem' }}>
            Cancel and sign in as another account
          </Button>
        </Box>
      </Box>
    );
  }

  if (step === 'mfa-enroll') {
    return (
      <Box key="mfa-enroll-step">
        <Typography component="div" sx={{ color: '#0B7A70', fontFamily: '"Manrope Variable", Manrope, sans-serif', fontSize: '0.65625rem', fontWeight: 700, letterSpacing: '0.13em', textTransform: 'uppercase', mb: 0.8 }}>
          Security enrollment required
        </Typography>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
          Set up two-factor authentication
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2.25, lineHeight: 1.6 }}>
          Your role requires an authenticator app before the workspace can be opened.
        </Typography>
        {serverError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setServerError(null)}>
            {serverError}
          </Alert>
        )}
        {mfaError && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMfaError(null)}>
            {mfaError}
          </Alert>
        )}
        {!enrollmentSetup ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>Preparing your secure enrollment…</Typography>
        ) : (
          <Box component="form" noValidate onSubmit={onMfaEnrollComplete} sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
            <MfaSetupInstructions setup={enrollmentSetup} />
            <TextField
              label="Verification code"
              autoFocus
              autoComplete="one-time-code"
              placeholder="000000"
              inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
              value={mfaInput}
              onChange={(event) => setMfaInput(event.target.value)}
              error={Boolean(mfaError)}
            />
            <Button type="submit" variant="contained" size="large" disabled={mfaBusy} endIcon={<ArrowRight size={15} />} sx={{ justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
              {mfaBusy ? 'Verifying…' : 'Verify and continue'}
            </Button>
            <Button type="button" color="inherit" onClick={cancelRestrictedFlow} disabled={mfaBusy} sx={{ alignSelf: 'center', fontSize: '0.78rem' }}>
              Cancel and sign in as another account
            </Button>
          </Box>
        )}
      </Box>
    );
  }

  if (step === 'mfa-recovery-codes') {
    return (
      <Box key="mfa-recovery-step">
        <Box sx={{ width: 48, height: 48, borderRadius: '8px', display: 'grid', placeItems: 'center', backgroundColor: '#ECFDF3', color: 'success.main', border: '1px solid #B5E8C8', mb: 2 }}>
          <CheckCircle2 size={23} />
        </Box>
        <Typography variant="h2" component="h1" sx={{ fontSize: { xs: '1.65rem', sm: '1.875rem' }, mb: 0.75 }}>
          Save your recovery codes
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2, lineHeight: 1.6 }}>
          MFA is active. Each code can be used once to sign in if you lose access to your authenticator app. These codes are shown only now.
        </Typography>
        <Alert severity="warning" sx={{ mb: 1.75 }}>
          Store these codes somewhere safe and separate from your password. Medora HMS cannot show them again.
        </Alert>
        <RecoveryCodesList codes={recoveryCodes} />
        <Box sx={{ display: 'flex', gap: 1, mt: 1.25, flexWrap: 'wrap' }}>
          <Button
            type="button"
            size="small"
            variant="outlined"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(recoveryCodes.join('\n'));
                toast.success('Recovery codes copied.');
              } catch {
                toast.error('Could not copy automatically. Select the codes to copy them.');
              }
            }}
          >
            Copy codes
          </Button>
          <Button
            type="button"
            size="small"
            variant="outlined"
            onClick={() => {
              const blob = new Blob([`Medora HMS MFA recovery codes\n\n${recoveryCodes.join('\n')}\n`], { type: 'text/plain' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'medora-recovery-codes.txt';
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Download
          </Button>
        </Box>
        <FormControlLabel
          sx={{ mt: 1.5, alignItems: 'flex-start' }}
          control={<Checkbox checked={codesSaved} onChange={(event) => setCodesSaved(event.target.checked)} />}
          label={<Typography variant="body2">I have saved these single-use recovery codes</Typography>}
        />
        <Button type="button" variant="contained" size="large" fullWidth disabled={!codesSaved || !pendingSession} endIcon={<ArrowRight size={15} />} onClick={finishEnrollment} sx={{ justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
          Continue to workspace
        </Button>
      </Box>
    );
  }

  const registrationEnabled = Boolean(config?.registrationEnabled);
  const recoveryEnabled = Boolean(config?.emailPasswordRecoveryEnabled);

  return (
    <Box key="credentials-step">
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

      {notice && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>
          {notice}
        </Alert>
      )}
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

        {recoveryEnabled && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: '-6px' }}>
            <Link component={RouterLink} to="/forgot-password" sx={{ color: 'info.main', fontWeight: 600, fontSize: '0.78rem', textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
              Forgot password?
            </Link>
          </Box>
        )}

        <Button type="submit" variant="contained" size="large" disabled={isSubmitting} endIcon={<ArrowRight size={15} />} sx={{ mt: 0.25, justifyContent: 'space-between', pl: 2, pr: 1.6 }}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </Box>

      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.25, textAlign: 'center', fontSize: '0.8125rem' }}>
        {registrationEnabled ? (
          <>
            Need staff access?{' '}
            <Link component={RouterLink} to="/register" sx={{ color: 'info.main', fontWeight: 600, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}>
              Request an account
            </Link>
          </>
        ) : (
          'Need staff access? Contact your hospital administrator.'
        )}
      </Typography>

      {DevDemoAccounts && (
        <Suspense fallback={null}>
          <DevDemoAccounts onUse={useDemo} />
        </Suspense>
      )}
    </Box>
  );
}
