import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, TextField, Typography } from '@mui/material';
import { Check, KeyRound, Lock, Mail, Save, ShieldCheck, Stethoscope, UserRound } from 'lucide-react';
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
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { useDocumentTitle } from '../../hooks';
import { profileApi } from '../../services/auth';
import { formatDateTime } from '../../utils/format';
import { accountRoleLabel, shortRoleLabel } from '../../utils/roles';
import { parseApiError } from '../../utils/errors';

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
  })
  .refine((values) => values.newPassword === values.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' })
  .refine((values) => values.newPassword !== values.currentPassword, { path: ['newPassword'], message: 'New password must differ from the current password.' });
type PasswordValues = z.infer<typeof passwordSchema>;

export default function ProfilePage() {
  useDocumentTitle('My profile');
  const { user, updateUser, clearSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [profileError, setProfileError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const profileForm = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { fullName: '', email: '' }, mode: 'onTouched' });
  const passwordForm = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' }, mode: 'onTouched' });

  useEffect(() => {
    if (user) profileForm.reset({ fullName: user.fullName, email: user.email });
    setPhotoFile(null);
    setRemovePhoto(false);
    setPhotoError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  if (!user) return null;

  const onProfileSubmit = async (values: ProfileValues) => {
    setProfileError(null);
    try {
      const updated = await profileApi.update({ fullName: values.fullName.trim(), email: values.email.trim() });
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

  const onPasswordSubmit = async (values: PasswordValues) => {
    setPasswordError(null);
    try {
      await profileApi.changePassword(values);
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
        if (detail.field === 'currentPassword' || detail.field === 'newPassword' || detail.field === 'confirmPassword') {
          passwordForm.setError(detail.field, { type: 'server', message: detail.message });
        }
      }
    }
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
                  helperText={profileForm.formState.errors.email?.message}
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
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button type="submit" variant="contained" disabled={passwordForm.formState.isSubmitting} startIcon={passwordForm.formState.isSubmitting ? <CircularProgress size={14} color="inherit" /> : <KeyRound size={15} />}>
                  {passwordForm.formState.isSubmitting ? 'Updating…' : 'Change password'}
                </Button>
              </Box>
            </Box>
          </Panel>
        </Box>
      </Box>
    </Box>
  );
}
