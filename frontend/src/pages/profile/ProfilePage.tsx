import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Divider, TextField, Typography } from '@mui/material';
import { Check, Copy, Download, KeyRound, Lock, LogOut, Mail, RefreshCw, Save, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { Panel } from '../../components/common/Panel';
import { StatusChip } from '../../components/common/StatusChip';
import { DetailItem } from '../../components/common/DetailItem';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { ProfilePhotoPicker } from '../../components/common/ProfilePhotoPicker';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { MfaSetupInstructions, RecoveryCodesList } from '../../components/common/MfaSetupInstructions';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { authApi, profileApi } from '../../services/auth';
import { formatDateTime } from '../../utils/format';
import { accountRoleLabel, shortRoleLabel } from '../../utils/roles';
import { parseApiError } from '../../utils/errors';
import type { MfaSetupResponse } from '../../types';

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your full name.').max(120, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
});
type ProfileValues = z.infer<typeof profileSchema>;

const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
export const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: z.string().min(8, 'Use at least 8 characters.').max(72, 'Password must be 72 characters or fewer.').regex(strongPassword, 'Include uppercase, lowercase, a number and a special character.'),
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
    mfaCode: z.string().trim().max(6).optional(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
  .refine((values) => values.newPassword !== values.currentPassword, { path: ['newPassword'], message: 'New password must differ from the current password.' });
type PasswordValues = z.infer<typeof passwordSchema>;

export default function ProfilePage() {
  useDocumentTitle('My profile');
  const { user, updateUser, completeAuthentication, clearSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResponse | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState('');
  const [mfaSetupError, setMfaSetupError] = useState<string | null>(null);
  const [mfaSetupBusy, setMfaSetupBusy] = useState(false);
  const [mfaSetupPromptOpen, setMfaSetupPromptOpen] = useState(false);
  const [mfaSetupPassword, setMfaSetupPassword] = useState('');
  const [mfaEnablePassword, setMfaEnablePassword] = useState('');
  const [emailRecoveryEnabled, setEmailRecoveryEnabled] = useState(false);
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailDialogNewEmail, setEmailDialogNewEmail] = useState('');
  const [emailDialogPassword, setEmailDialogPassword] = useState('');
  const [emailDialogCode, setEmailDialogCode] = useState('');
  const [emailDialogError, setEmailDialogError] = useState<string | null>(null);
  const [emailDialogBusy, setEmailDialogBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [mfaDialog, setMfaDialog] = useState<'disable' | 'regenerate' | null>(null);
  const [mfaActionPassword, setMfaActionPassword] = useState('');
  const [mfaActionCode, setMfaActionCode] = useState('');
  const [mfaActionError, setMfaActionError] = useState<string | null>(null);
  const [mfaActionBusy, setMfaActionBusy] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [revokeBusy, setRevokeBusy] = useState(false);

  const profileForm = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { fullName: '', email: '' }, mode: 'onTouched' });
  const passwordForm = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '', mfaCode: '' }, mode: 'onTouched' });

  useEffect(() => {
    if (user) profileForm.reset({ fullName: user.fullName, email: user.email });
    setPhotoFile(null);
    setRemovePhoto(false);
    setPhotoError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    authApi.getConfig().then((config) => { if (active) setEmailRecoveryEnabled(Boolean(config.emailPasswordRecoveryEnabled)); }).catch(() => { if (active) setEmailRecoveryEnabled(false); });
    return () => { active = false; };
  }, []);

  if (!user) return null;

  const onProfileSubmit = async (values: ProfileValues) => {
    setProfileError(null);
    const nextEmail = values.email.trim().toLowerCase();
    if (nextEmail !== user.email.toLowerCase()) {
      if (!emailRecoveryEnabled) {
        setProfileError('Work email changes require administrator assistance while email delivery is disabled. Contact a system administrator.');
        return;
      }
      setEmailDialogNewEmail(nextEmail);
      setEmailDialogPassword('');
      setEmailDialogCode('');
      setEmailDialogError(null);
      setEmailDialogOpen(true);
      return;
    }
    try {
      const updated = await profileApi.update({ fullName: values.fullName.trim(), email: user.email });
      updateUser(updated);
      profileForm.reset({ fullName: updated.fullName, email: updated.email });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Your profile details were updated.');
    } catch (error) {
      const parsed = parseApiError(error);
      setProfileError(parsed.message);
      for (const detail of parsed.details) {
        if (detail.field === 'fullName' || detail.field === 'email') profileForm.setError(detail.field, { type: 'server', message: detail.message });
      }
    }
  };

  const submitEmailChange = async () => {
    setEmailDialogError(null);
    const nextEmail = emailDialogNewEmail.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nextEmail)) {
      setEmailDialogError('Enter a valid email address.');
      return;
    }
    if (!emailDialogPassword) {
      setEmailDialogError('Enter your current password.');
      return;
    }
    if (user.mfaEnabled && !/^\d{6}$/.test(emailDialogCode.trim())) {
      setEmailDialogError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setEmailDialogBusy(true);
    try {
      const result = await profileApi.requestEmailChange({
        newEmail: nextEmail,
        currentPassword: emailDialogPassword,
        ...(user.mfaEnabled ? { mfaCode: emailDialogCode.trim() } : {}),
      });
      setEmailDialogOpen(false);
      setEmailDialogPassword('');
      setEmailDialogCode('');
      profileForm.reset({ fullName: profileForm.getValues('fullName'), email: user.email });
      toast.success(result.message);
    } catch (error) {
      const parsed = parseApiError(error);
      setEmailDialogError(parsed.code === 'INVALID_CURRENT_PASSWORD' ? 'Your current password is incorrect.' : parsed.message);
    } finally {
      setEmailDialogBusy(false);
    }
  };

  const onPasswordSubmit = async (values: PasswordValues) => {
    setPasswordError(null);
    if (user.mfaEnabled && !/^\d{6}$/.test((values.mfaCode ?? '').trim())) {
      passwordForm.setError('mfaCode', { type: 'manual', message: 'Enter the 6-digit code from your authenticator app.' });
      return;
    }
    try {
      await profileApi.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
        ...(user.mfaEnabled ? { mfaCode: (values.mfaCode ?? '').trim() } : {}),
      });
      toast.success('Password changed. Please sign in again with your new password.');
      clearSession();
      navigate('/login', { replace: true });
    } catch (error) {
      const parsed = parseApiError(error);
      setPasswordError(parsed.message);
      if (parsed.code === 'INVALID_CURRENT_PASSWORD') {
        passwordForm.setError('currentPassword', { type: 'server', message: 'Your current password is incorrect.' });
      }
      for (const detail of parsed.details) {
        if (detail.field === 'currentPassword' || detail.field === 'newPassword' || detail.field === 'confirmPassword' || detail.field === 'mfaCode') {
          passwordForm.setError(detail.field, { type: 'server', message: detail.message });
        }
      }
    }
  };

  const beginMfaSetup = () => {
    setMfaSetupError(null);
    setMfaSetupPassword('');
    setMfaSetupPromptOpen(true);
  };

  const submitMfaSetupPassword = async () => {
    setMfaSetupError(null);
    if (!mfaSetupPassword) {
      setMfaSetupError('Enter your current password.');
      return;
    }
    setMfaSetupBusy(true);
    try {
      const setup = await profileApi.startMfaSetup(mfaSetupPassword);
      setMfaSetup(setup);
      setMfaSetupCode('');
      setMfaEnablePassword('');
      setMfaSetupPassword('');
      setMfaSetupPromptOpen(false);
    } catch (error) {
      const parsed = parseApiError(error);
      setMfaSetupError(parsed.code === 'INVALID_CURRENT_PASSWORD' ? 'Your current password is incorrect.' : parsed.message);
    } finally {
      setMfaSetupBusy(false);
    }
  };

  const enableMfa = async () => {
    setMfaSetupError(null);
    if (!mfaEnablePassword) {
      setMfaSetupError('Enter your current password.');
      return;
    }
    if (!/^\d{6}$/.test(mfaSetupCode.trim())) {
      setMfaSetupError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setMfaSetupBusy(true);
    try {
      const result = await profileApi.enableMfa({ currentPassword: mfaEnablePassword, code: mfaSetupCode.trim() });
      completeAuthentication({ user: result.user, accessToken: result.accessToken });
      setMfaSetup(null);
      setMfaSetupCode('');
      setMfaEnablePassword('');
      setRecoveryCodes(result.recoveryCodes);
      await queryClient.invalidateQueries();
      toast.success('Two-factor authentication enabled. You have been issued a fresh verified session.');
    } catch (error) {
      setMfaSetupError(parseApiError(error).message);
    } finally {
      setMfaSetupBusy(false);
    }
  };

  const openMfaDialog = (kind: 'disable' | 'regenerate') => {
    setMfaDialog(kind);
    setMfaActionPassword('');
    setMfaActionCode('');
    setMfaActionError(null);
  };

  const submitMfaDialog = async () => {
    if (!mfaDialog) return;
    setMfaActionError(null);
    if (!mfaActionPassword) {
      setMfaActionError('Enter your current password.');
      return;
    }
    if (!/^\d{6}$/.test(mfaActionCode.trim())) {
      setMfaActionError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setMfaActionBusy(true);
    try {
      if (mfaDialog === 'disable') {
        await profileApi.disableMfa({ currentPassword: mfaActionPassword, code: mfaActionCode.trim() });
        setMfaDialog(null);
        toast.success('Two-factor authentication disabled. Please sign in again.');
        clearSession();
        navigate('/login', { replace: true });
      } else {
        const result = await profileApi.regenerateRecoveryCodes({ currentPassword: mfaActionPassword, code: mfaActionCode.trim() });
        setRecoveryCodes(result.recoveryCodes);
        setMfaDialog(null);
        toast.success('New recovery codes generated. Store them securely.');
      }
    } catch (error) {
      const parsed = parseApiError(error);
      setMfaActionError(parsed.message);
      if (parsed.code === 'INVALID_CURRENT_PASSWORD') {
        setMfaActionError('Your current password is incorrect.');
      }
    } finally {
      setMfaActionBusy(false);
    }
  };

  const revokeAllSessions = async () => {
    setRevokeBusy(true);
    try {
      await profileApi.revokeSessions();
      setRevokeConfirm(false);
      clearSession();
      toast.success('All active sessions were revoked. Please sign in again.');
      navigate('/login', { replace: true });
    } catch (error) {
      setRevokeConfirm(false);
      toast.error(parseApiError(error).message);
    } finally {
      setRevokeBusy(false);
    }
  };

  const copyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      toast.success('Recovery codes copied.');
    } catch {
      toast.error('Could not copy automatically. Select the codes to copy them manually.');
    }
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes) return;
    const blob = new Blob([`Medora HMS MFA recovery codes\n\n${recoveryCodes.join('\n')}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'medora-recovery-codes.txt';
    link.click();
    URL.revokeObjectURL(url);
  };

  const savePhoto = async () => {
    if (!photoFile && !removePhoto) return;
    setPhotoSaving(true);
    setPhotoError(null);
    try {
      const updated = photoFile ? await profileApi.uploadPhoto(photoFile) : await profileApi.removePhoto();
      updateUser(updated);
      setPhotoFile(null);
      setRemovePhoto(false);
      await queryClient.invalidateQueries();
      toast.success(photoFile ? 'Profile photo updated.' : 'Profile photo removed.');
    } catch (error) {
      setPhotoError(parseApiError(error).message);
    } finally {
      setPhotoSaving(false);
    }
  };

  return (
    <Box className="page-enter">
      <PageHeader eyebrow="Account" title="My profile" subtitle="Keep your contact details current and manage the password used to sign in to Medora HMS." />

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '320px minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
        {/* Identity card */}
        <Card sx={{ p: 2.35, position: { lg: 'sticky' }, top: 84 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', pb: 2.5, borderBottom: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ mb: 1.35 }}>
              <ProfileAvatar fullName={user.fullName} photoPath={user.photoPath} kind="user" entityId={user.id} size={78} ring />
            </Box>
            <Typography variant="h5" component="h2" sx={{ fontSize: '1.15rem' }}>
              {user.fullName}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.35 }}>
              {user.email}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1.25 }}>
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 0.9, py: 0.45, borderRadius: '4px', backgroundColor: user.role === 'admin' ? '#EEF2F7' : user.role === 'doctor' ? '#EAF3FE' : '#E6F6F4', color: user.role === 'admin' ? '#16324F' : user.role === 'doctor' ? '#1D5FA8' : '#0B7C72', fontSize: 11.5, fontWeight: 700 }}>
                {user.role === 'doctor' ? <Stethoscope size={12.5} /> : <ShieldCheck size={12.5} />} {accountRoleLabel(user.role)}
              </Box>
              <StatusChip status={user.status} size="small" />
            </Box>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, pt: 2.25 }}>
            <DetailItem label="Account ID"><span className="mono">#{user.id}</span></DetailItem>
            <DetailItem label="Role">{shortRoleLabel(user.role)}</DetailItem>
            <DetailItem label="Member since">{formatDateTime(user.createdAt, 'd MMM yyyy')}</DetailItem>
            <DetailItem label="Last sign-in">{user.lastLoginAt ? formatDateTime(user.lastLoginAt, 'd MMM yyyy, HH:mm') : 'Not recorded'}</DetailItem>
          </Box>
          {user.doctorId && (
            <Button
              component={RouterLink}
              to={`/doctors/${user.doctorId}`}
              variant="outlined"
              fullWidth
              size="small"
              startIcon={<Stethoscope size={14} />}
              sx={{ mt: 2, minHeight: 34, borderRadius: '7px', fontWeight: 700, fontSize: '0.77rem' }}
            >
              View professional profile{user.doctorCode ? ` · ${user.doctorCode}` : ''}
            </Button>
          )}
          <Box sx={{ mt: 2.25, p: 1.55, borderRadius: '6px', backgroundColor: '#F7F9FC', border: '1px solid', borderColor: 'divider' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em', fontSize: '0.63rem', display: 'block', mb: 1 }}>
              Session security
            </Typography>
            {[
              'Access tokens are kept in memory only — never localStorage.',
              'Refresh token is stored in an HttpOnly, SameSite=Strict cookie.',
              'Signing out or changing your password revokes sessions server-side.',
            ].map((line) => (
              <Box key={line} sx={{ display: 'flex', alignItems: 'flex-start', gap: 0.8, mb: 0.7, '&:last-of-type': { mb: 0 } }}>
                <Check size={13} style={{ color: '#0D9488', marginTop: 2, flexShrink: 0 }} />
                <Typography variant="caption" sx={{ color: 'text.secondary', lineHeight: 1.5, fontSize: '0.72rem' }}>{line}</Typography>
              </Box>
            ))}
          </Box>
        </Card>

        {/* Forms */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <Panel title="Profile photo" subtitle="Shown across Medora HMS wherever your name appears." icon={<UserRound size={16} />}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              {photoError && (
                <Alert severity="error" onClose={() => setPhotoError(null)}>
                  {photoError}
                </Alert>
              )}
              <ProfilePhotoPicker
                fullName={user.fullName}
                kind="user"
                entityId={user.id}
                currentPhotoPath={user.photoPath}
                photo={photoFile}
                removePhoto={removePhoto}
                onPhotoChange={setPhotoFile}
                onRemoveChange={setRemovePhoto}
                disabled={photoSaving}
              />
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  type="button"
                  variant="contained"
                  size="small"
                  disabled={photoSaving || (!photoFile && !removePhoto)}
                  startIcon={photoSaving ? <CircularProgress size={13} color="inherit" /> : <Save size={14} />}
                  onClick={savePhoto}
                  sx={{ minHeight: 34, px: 1.75, borderRadius: '7px', fontWeight: 700, fontSize: '0.77rem' }}
                >
                  {photoSaving ? 'Saving photo…' : 'Save photo changes'}
                </Button>
              </Box>
            </Box>
          </Panel>

          <Panel title="Profile details" subtitle="Used for your account identity and notifications." icon={<UserRound size={16} />}>
            <Box component="form" noValidate onSubmit={profileForm.handleSubmit(onProfileSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {profileError && (
                <Alert severity="error" onClose={() => setProfileError(null)}>
                  {profileError}
                </Alert>
              )}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="Full name"
                  required
                  error={Boolean(profileForm.formState.errors.fullName)}
                  helperText={profileForm.formState.errors.fullName?.message}
                  InputProps={{ startAdornment: <UserRound size={15} style={{ color: '#64748B', marginRight: 8 }} /> }}
                  {...profileForm.register('fullName')}
                />
                <TextField
                  label="Work email"
                  type="email"
                  required
                  error={Boolean(profileForm.formState.errors.email)}
                  helperText={profileForm.formState.errors.email?.message ?? (emailRecoveryEnabled ? 'Changing email requires password/MFA confirmation and verification.' : 'Contact an administrator to change your work email.')}
                  InputProps={{ startAdornment: <Mail size={15} style={{ color: '#64748B', marginRight: 8 }} /> }}
                  {...profileForm.register('email')}
                />
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button type="submit" variant="contained" disabled={profileForm.formState.isSubmitting || !profileForm.formState.isDirty} startIcon={profileForm.formState.isSubmitting ? <CircularProgress size={14} color="inherit" /> : <Save size={15} />}>
                  {profileForm.formState.isSubmitting ? 'Saving…' : 'Save profile'}
                </Button>
              </Box>
            </Box>
          </Panel>

          <Panel title="Change password" subtitle="All active sessions are signed out after a password change." icon={<KeyRound size={16} />}>
            <Box component="form" noValidate onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {passwordError && (
                <Alert severity="error" onClose={() => setPasswordError(null)}>
                  {passwordError}
                </Alert>
              )}
              <TextField
                label="Current password"
                type="password"
                autoComplete="current-password"
                error={Boolean(passwordForm.formState.errors.currentPassword)}
                helperText={passwordForm.formState.errors.currentPassword?.message}
                InputProps={{ startAdornment: <Lock size={15} style={{ color: '#64748B', marginRight: 8 }} /> }}
                {...passwordForm.register('currentPassword')}
              />
              <Divider />
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                <TextField
                  label="New password"
                  type="password"
                  autoComplete="new-password"
                  error={Boolean(passwordForm.formState.errors.newPassword)}
                  helperText={passwordForm.formState.errors.newPassword?.message ?? '8–72 characters with upper, lower, number and special character.'}
                  {...passwordForm.register('newPassword')}
                />
                <TextField
                  label="Confirm new password"
                  type="password"
                  autoComplete="new-password"
                  error={Boolean(passwordForm.formState.errors.confirmPassword)}
                  helperText={passwordForm.formState.errors.confirmPassword?.message}
                  {...passwordForm.register('confirmPassword')}
                />
              </Box>
              {user.mfaEnabled && (
                <TextField
                  label="Authenticator code"
                  autoComplete="one-time-code"
                  placeholder="Required because MFA is enabled"
                  inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
                  error={Boolean(passwordForm.formState.errors.mfaCode)}
                  helperText={passwordForm.formState.errors.mfaCode?.message}
                  {...passwordForm.register('mfaCode')}
                />
              )}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button type="submit" variant="contained" disabled={passwordForm.formState.isSubmitting} startIcon={passwordForm.formState.isSubmitting ? <CircularProgress size={14} color="inherit" /> : <KeyRound size={15} />}>
                  {passwordForm.formState.isSubmitting ? 'Updating…' : 'Change password'}
                </Button>
              </Box>
            </Box>
          </Panel>

          <Panel title="Two-factor authentication & sessions" subtitle="Protect sign-in with an authenticator app and manage active sessions." icon={<ShieldCheck size={16} />} action={<Box component="span" sx={{ px: 1, py: 0.3, borderRadius: '4px', fontSize: '0.68rem', fontWeight: 700, backgroundColor: user.mfaEnabled ? '#DDF7E5' : '#F1F5F9', color: user.mfaEnabled ? '#177A3D' : '#64748B' }}>{user.mfaEnabled ? 'MFA enabled' : 'MFA not enabled'}</Box>}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
              {recoveryCodes && (
                <Alert severity="warning" onClose={() => setRecoveryCodes(null)}>
                  <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.75 }}>Save your new recovery codes — they will not be shown again.</Typography>
                  <RecoveryCodesList codes={recoveryCodes} />
                  <Box sx={{ display: 'flex', gap: 1, mt: 1, flexWrap: 'wrap' }}>
                    <Button type="button" size="small" variant="outlined" startIcon={<Copy size={14} />} onClick={copyRecoveryCodes}>Copy codes</Button>
                    <Button type="button" size="small" variant="outlined" startIcon={<Download size={14} />} onClick={downloadRecoveryCodes}>Download</Button>
                  </Box>
                </Alert>
              )}

              {mfaSetupError && (
                <Alert severity="error" onClose={() => setMfaSetupError(null)}>
                  {mfaSetupError}
                </Alert>
              )}

              {!user.mfaEnabled && !mfaSetup && (
                <>
                  <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
                    Add a second verification step with any TOTP authenticator app. Administrators are required to enroll in production; enrollment is optional for staff and doctors unless configured by the hospital.
                  </Typography>
                  <Box sx={{ display: 'flex', justifyContent: 'flex-start' }}>
                    <Button type="button" variant="contained" size="small" startIcon={<ShieldCheck size={14} />} onClick={beginMfaSetup}>
                      Set up authenticator app
                    </Button>
                  </Box>
                </>
              )}

              {!user.mfaEnabled && mfaSetup && (
                <>
                  <MfaSetupInstructions setup={mfaSetup} />
                  <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.25, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <Button type="button" color="inherit" disabled={mfaSetupBusy} onClick={() => { setMfaSetup(null); setMfaSetupCode(''); setMfaEnablePassword(''); setMfaSetupError(null); }}>Cancel</Button>
                    <TextField
                      label="Current password"
                      type="password"
                      autoComplete="current-password"
                      size="small"
                      value={mfaEnablePassword}
                      onChange={(event) => setMfaEnablePassword(event.target.value)}
                      sx={{ width: { xs: '100%', sm: 190 } }}
                    />
                    <TextField
                      label="Verification code"
                      size="small"
                      autoComplete="one-time-code"
                      placeholder="000000"
                      inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
                      value={mfaSetupCode}
                      onChange={(event) => setMfaSetupCode(event.target.value)}
                      sx={{ width: { xs: '100%', sm: 190 } }}
                    />
                    <Button type="button" variant="contained" disabled={mfaSetupBusy} startIcon={mfaSetupBusy ? <CircularProgress size={13} color="inherit" /> : <Check size={14} />} onClick={enableMfa}>
                      {mfaSetupBusy ? 'Enabling…' : 'Enable MFA'}
                    </Button>
                  </Box>
                </>
              )}

              {user.mfaEnabled && (
                <>
                  <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65 }}>
                    Authenticator app protections are active{user.mfaEnrolledAt ? ` since ${formatDateTime(user.mfaEnrolledAt, 'd MMM yyyy')}` : ''}. Disabling MFA or regenerating recovery codes requires your password and a current authenticator code.
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap' }}>
                    <Button type="button" variant="outlined" size="small" startIcon={<RefreshCw size={14} />} onClick={() => openMfaDialog('regenerate')}>Regenerate recovery codes</Button>
                    <Button type="button" variant="outlined" color="error" size="small" startIcon={<ShieldCheck size={14} />} onClick={() => openMfaDialog('disable')}>Disable MFA</Button>
                  </Box>
                </>
              )}

              <Divider />
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>Active sessions</Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
                    Sign out every browser session and invalidate issued access and refresh tokens.
                  </Typography>
                </Box>
                <Button type="button" variant="outlined" size="small" startIcon={<LogOut size={14} />} onClick={() => setRevokeConfirm(true)}>Sign out all sessions</Button>
              </Box>
            </Box>
          </Panel>
        </Box>
      </Box>

      <Dialog open={mfaSetupPromptOpen} onClose={mfaSetupBusy ? undefined : () => setMfaSetupPromptOpen(false)} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }}>
        <DialogTitle>Confirm your password to begin MFA setup</DialogTitle>
        <DialogContent>
          {mfaSetupError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMfaSetupError(null)}>
              {mfaSetupError}
            </Alert>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            Re-enter your current password before viewing the authenticator setup key. The setup secret expires after 10 minutes.
          </Typography>
          <TextField
            label="Current password"
            type="password"
            autoComplete="current-password"
            autoFocus
            fullWidth
            value={mfaSetupPassword}
            onChange={(event) => setMfaSetupPassword(event.target.value)}
          />
        </DialogContent>
        <DialogActions>
          <Button color="inherit" disabled={mfaSetupBusy} onClick={() => { setMfaSetupPromptOpen(false); setMfaSetupPassword(''); setMfaSetupError(null); }}>Cancel</Button>
          <Button variant="contained" disabled={mfaSetupBusy} onClick={submitMfaSetupPassword}>{mfaSetupBusy ? 'Checking…' : 'Continue'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={emailDialogOpen} onClose={emailDialogBusy ? undefined : () => { setEmailDialogOpen(false); profileForm.reset({ fullName: profileForm.getValues('fullName'), email: user.email }); }} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }}>
        <DialogTitle>Change work email</DialogTitle>
        <DialogContent>
          {emailDialogError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setEmailDialogError(null)}>
              {emailDialogError}
            </Alert>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            We will send a single-use verification link to the new address. Your current email remains active until you open that link, and all sessions will be revoked after confirmation.
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <TextField label="New work email" type="email" autoComplete="email" autoFocus value={emailDialogNewEmail} onChange={(event) => setEmailDialogNewEmail(event.target.value)} />
            <TextField label="Current password" type="password" autoComplete="current-password" value={emailDialogPassword} onChange={(event) => setEmailDialogPassword(event.target.value)} />
            {user.mfaEnabled && (
              <TextField label="Authenticator code" autoComplete="one-time-code" placeholder="000000" inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }} value={emailDialogCode} onChange={(event) => setEmailDialogCode(event.target.value)} />
            )}
          </Box>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" disabled={emailDialogBusy} onClick={() => { setEmailDialogOpen(false); setEmailDialogPassword(''); setEmailDialogCode(''); setEmailDialogError(null); profileForm.reset({ fullName: profileForm.getValues('fullName'), email: user.email }); }}>Cancel</Button>
          <Button variant="contained" disabled={emailDialogBusy} onClick={submitEmailChange}>{emailDialogBusy ? 'Sending…' : 'Send verification link'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(mfaDialog)} onClose={mfaActionBusy ? undefined : () => setMfaDialog(null)} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }}>
        <DialogTitle>{mfaDialog === 'disable' ? 'Disable two-factor authentication?' : 'Regenerate recovery codes'}</DialogTitle>
        <DialogContent>
          {mfaActionError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setMfaActionError(null)}>
              {mfaActionError}
            </Alert>
          )}
          <Typography variant="body2" sx={{ color: 'text.secondary', mb: 2 }}>
            {mfaDialog === 'disable'
              ? 'Confirm your password and a current authenticator code. All sessions will be signed out. If MFA is required for your role, this action will be refused.'
              : 'Confirm your password and a current authenticator code. Existing recovery codes will stop working immediately.'}
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <TextField label="Current password" type="password" autoComplete="current-password" value={mfaActionPassword} onChange={(event) => setMfaActionPassword(event.target.value)} size="small" />
            <TextField label="Authenticator code" autoComplete="one-time-code" placeholder="000000" inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }} value={mfaActionCode} onChange={(event) => setMfaActionCode(event.target.value)} size="small" />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setMfaDialog(null)} disabled={mfaActionBusy}>Cancel</Button>
          <Button variant="contained" color={mfaDialog === 'disable' ? 'error' : 'primary'} onClick={submitMfaDialog} disabled={mfaActionBusy}>
            {mfaActionBusy ? 'Working…' : mfaDialog === 'disable' ? 'Disable MFA' : 'Regenerate codes'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={revokeConfirm}
        title="Sign out all sessions?"
        description="Every active browser session for your account, including this one, will be signed out and must sign in again."
        confirmLabel="Sign out all sessions"
        destructive
        loading={revokeBusy}
        onConfirm={revokeAllSessions}
        onClose={() => setRevokeConfirm(false)}
      />
    </Box>
  );
}
