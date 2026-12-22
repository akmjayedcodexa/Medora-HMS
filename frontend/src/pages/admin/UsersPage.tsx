import { useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Ban,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { StatusChip } from '../../components/common/StatusChip';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { usersApi } from '../../services/auth';
import type { UserPublic, UserRole } from '../../types';
import { formatDate, formatDateTime, formatRelative, initials, titleCase } from '../../utils/format';
import { getErrorMessage, parseApiError } from '../../utils/errors';

type AccountAction = 'approve' | 'reject' | 'block' | 'unblock';

const ACTION_COPY: Record<AccountAction, { title: string; description: (user: UserPublic) => string; confirmLabel: string; destructive: boolean }> = {
  approve: {
    title: 'Approve this account?',
    description: (user) => `${user.fullName} (${user.email}) will be activated as hospital staff and can sign in immediately. They will receive an in-app approval notification.`,
    confirmLabel: 'Approve account',
    destructive: false,
  },
  reject: {
    title: 'Reject this registration?',
    description: (user) => `${user.fullName} (${user.email}) will not be able to sign in. The registration remains visible as rejected for the audit trail.`,
    confirmLabel: 'Reject registration',
    destructive: true,
  },
  block: {
    title: 'Block this account?',
    description: (user) => `${user.fullName} (${user.email}) will lose access immediately. Every access and refresh token already issued to this account is revoked server-side, including open sessions.`,
    confirmLabel: 'Block account',
    destructive: true,
  },
  unblock: {
    title: 'Unblock this account?',
    description: (user) => `${user.fullName} (${user.email}) will be able to sign in again. Previously issued tokens remain invalid, so they must sign in afresh.`,
    confirmLabel: 'Unblock account',
    destructive: false,
  },
};

// ---------------------------------------------------------------------------
// Create / edit account dialogs
// ---------------------------------------------------------------------------
const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

const createSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name.').max(120, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  role: z.enum(['staff', 'admin']),
  password: z.union([z.literal(''), z.string().regex(strongPassword, '8–72 characters with upper, lower, number and special character.')]).optional(),
});
type CreateValues = z.infer<typeof createSchema>;

function AddAccountDialog({ open, onClose, onTemporaryPassword }: { open: boolean; onClose: () => void; onTemporaryPassword: (info: { email: string; password: string }) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { fullName: '', email: '', role: 'staff', password: '' }, mode: 'onTouched' });

  useEffect(() => {
    if (open) {
      setFormError(null);
      reset({ fullName: '', email: '', role: 'staff', password: '' });
    }
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: CreateValues) => usersApi.create({ fullName: values.fullName.trim(), email: values.email.trim(), role: values.role, password: values.password || undefined }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries();
      toast.success(`${result.user.fullName} was added as ${titleCase(result.user.role)}.`);
      if (result.temporaryPassword) onTemporaryPassword({ email: result.user.email, password: result.temporaryPassword });
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        if (detail.field && ['fullName', 'email', 'role', 'password'].includes(detail.field)) setError(detail.field as keyof CreateValues, { type: 'server', message: detail.message });
      }
    },
  });

  return (
    <Dialog open={open} onClose={mutation.isPending ? undefined : onClose} maxWidth="sm" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="add-account-title">
      <DialogTitle id="add-account-title">Add an account</DialogTitle>
      <Box component="form" noValidate onSubmit={handleSubmit((values) => { setFormError(null); mutation.mutate(values); })}>
        <DialogContent sx={{ pt: 1.25 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mt: 0.5 }}>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField label="Full name" required placeholder="e.g. Avery Stone" error={Boolean(errors.fullName)} helperText={errors.fullName?.message} {...register('fullName')} />
            </Box>
            <TextField label="Work email" type="email" required placeholder="name@medora.health" error={Boolean(errors.email)} helperText={errors.email?.message} {...register('email')} />
            <TextField select label="Role" required defaultValue="staff" error={Boolean(errors.role)} helperText={errors.role?.message ?? 'Administrators can approve accounts and view audit logs.'} {...register('role')}>
              <MenuItem value="staff">Hospital staff</MenuItem>
              <MenuItem value="admin">System administrator</MenuItem>
            </TextField>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <TextField
                label="Initial password"
                type="text"
                placeholder="Leave blank to generate a secure temporary password"
                error={Boolean(errors.password)}
                helperText={errors.password?.message ?? 'Optional. If blank, a strong temporary password is shown once after creation.'}
                autoComplete="new-password"
                {...register('password')}
              />
            </Box>
          </Box>
          <Alert severity="info" sx={{ mt: 2 }}>
            Accounts created here are active immediately. For security, share the temporary password through a separate channel and ask the user to change it after signing in.
          </Alert>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : <Plus size={15} />}>
            {mutation.isPending ? 'Creating…' : 'Create account'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

const editSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name.').max(120, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  role: z.enum(['staff', 'admin']),
});
type EditValues = z.infer<typeof editSchema>;

function EditAccountDialog({ user, onClose }: { user: UserPublic | null; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: currentUser, updateUser } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const isSelf = Boolean(user && currentUser && user.id === currentUser.id);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<EditValues>({ resolver: zodResolver(editSchema), defaultValues: { fullName: '', email: '', role: 'staff' }, mode: 'onTouched' });

  useEffect(() => {
    if (user) {
      setFormError(null);
      reset({ fullName: user.fullName, email: user.email, role: user.role });
    }
  }, [user, reset]);

  const mutation = useMutation({
    mutationFn: (values: EditValues) => usersApi.update(user!.id, { fullName: values.fullName.trim(), email: values.email.trim(), role: values.role }),
    onSuccess: async (updated) => {
      // Keep the signed-in header/sidebar identity in sync when an admin edits their own account.
      if (updated.id === currentUser?.id) updateUser(updated);
      await queryClient.invalidateQueries();
      toast.success(`${updated.fullName}'s account was updated.`);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        if (detail.field && ['fullName', 'email', 'role'].includes(detail.field)) setError(detail.field as keyof EditValues, { type: 'server', message: detail.message });
      }
    },
  });

  return (
    <Dialog open={Boolean(user)} onClose={mutation.isPending ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="edit-account-title">
      <DialogTitle id="edit-account-title">Edit account</DialogTitle>
      <Box component="form" noValidate onSubmit={handleSubmit((values) => { setFormError(null); mutation.mutate(values); })}>
        <DialogContent sx={{ pt: 1.25 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 0.5 }}>
            <TextField label="Full name" required error={Boolean(errors.fullName)} helperText={errors.fullName?.message} {...register('fullName')} />
            <TextField label="Work email" type="email" required error={Boolean(errors.email)} helperText={errors.email?.message} {...register('email')} />
            <TextField
              select
              label="Role"
              required
              disabled={isSelf}
              error={Boolean(errors.role)}
              helperText={errors.role?.message ?? (isSelf ? 'You cannot change your own administrator role.' : 'Changing a role takes effect immediately on the next request.')}
              {...register('role')}
            >
              <MenuItem value="staff">Hospital staff</MenuItem>
              <MenuItem value="admin">System administrator</MenuItem>
            </TextField>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function TemporaryPasswordDialog({ info, onClose }: { info: { email: string; password: string } | null; onClose: () => void }) {
  const toast = useToast();
  if (!info) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Email: ${info.email}\nTemporary password: ${info.password}`);
      toast.success('Credentials copied to the clipboard.');
    } catch {
      toast.error('Could not copy automatically. Select and copy the credentials manually.');
    }
  };
  return (
    <Dialog open={Boolean(info)} onClose={onClose} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="temp-password-title">
      <DialogTitle id="temp-password-title" sx={{ display: 'flex', alignItems: 'center', gap: 1.1 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: '6px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F6F4', color: '#0B7C72' }}>
          <ShieldCheck size={17} />
        </Box>
        Temporary credentials
      </DialogTitle>
      <DialogContent>
        <Alert severity="warning" sx={{ mb: 2 }}>
          This temporary password is shown only once. Copy it now and share it securely with the account holder.
        </Alert>
        <Box sx={{ p: 2, borderRadius: '6px', backgroundColor: '#16324F', color: '#FFFFFF', fontFamily: 'monospace', fontSize: '0.8125rem', lineHeight: 1.8 }}>
          <div>Email: {info.email}</div>
          <div>Password: <strong>{info.password}</strong></div>
        </Box>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose}>Close</Button>
        <Button variant="contained" startIcon={<ClipboardCopy size={15} />} onClick={copy}>Copy credentials</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------
export default function UsersPage() {
  useDocumentTitle('Staff & access');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserPublic | null>(null);
  const [actionTarget, setActionTarget] = useState<{ user: UserPublic; action: AccountAction } | null>(null);
  const [tempCredentials, setTempCredentials] = useState<{ email: string; password: string } | null>(null);

  const pendingQuery = useQuery({
    queryKey: ['users', 'pending-queue'],
    queryFn: () => usersApi.list({ status: 'pending', page: 1, limit: 50, sortBy: 'createdAt', sortOrder: 'asc' }),
    staleTime: 15_000,
  });

  const params = { search: search || undefined, status: statusFilter || undefined, role: roleFilter || undefined, page: page + 1, limit, sortBy: 'createdAt', sortOrder: 'desc' };
  const query = useQuery({
    queryKey: ['users', 'accounts', params],
    queryFn: () => usersApi.list(params),
    placeholderData: keepPreviousData,
  });

  const actionMutation = useMutation({
    mutationFn: async ({ user, action }: { user: UserPublic; action: AccountAction }) => {
      if (action === 'approve') return usersApi.approve(user.id);
      if (action === 'reject') return usersApi.reject(user.id);
      if (action === 'block') return usersApi.block(user.id);
      return usersApi.unblock(user.id);
    },
    onSuccess: async (updated, variables) => {
      await queryClient.invalidateQueries();
      const verb: Record<AccountAction, string> = { approve: 'approved', reject: 'rejected', block: 'blocked', unblock: 'unblocked' };
      toast.success(`${updated.fullName} was ${verb[variables.action]}.`);
      setActionTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setActionTarget(null);
    },
  });

  const pending = pendingQuery.data?.data ?? [];
  const accounts = query.data?.data ?? [];
  const meta = query.data?.meta;
  const counts = meta?.counts ?? pendingQuery.data?.meta.counts ?? { pending: 0, active: 0, blocked: 0, rejected: 0 };
  const hasFilters = Boolean(searchInput || statusFilter || roleFilter);
  const copy = actionTarget ? ACTION_COPY[actionTarget.action] : null;

  const resetFilters = () => {
    setSearchInput('');
    setStatusFilter('');
    setRoleFilter('');
    setPage(0);
  };

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Administration"
        title="Staff & access"
        subtitle="Review access requests, manage account roles and block compromised accounts. Blocking revokes all active sessions immediately."
        actions={
          <Button variant="contained" startIcon={<UserPlus size={15} />} onClick={() => setAddOpen(true)}>
            Add account
          </Button>
        }
      />

      {/* Pending approval queue */}
      <Card sx={{ mb: 1.75, overflow: 'hidden', borderLeft: `3px solid ${pending.length > 0 ? '#C2740C' : '#16803C'}` }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2.1, py: 1.3, backgroundColor: pending.length > 0 ? '#FFFBF3' : '#F7FAF8', borderBottom: pending.length > 0 ? '1px solid #F1DDBA' : 'none' }}>
          <Box component="span" sx={{ display: 'inline-grid', placeItems: 'center', color: pending.length > 0 ? '#B45309' : '#16803C' }}>
            {pending.length > 0 ? <UserPlus size={16} /> : <CheckCircle2 size={16} />}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1, flexWrap: 'wrap' }}>
            <Typography variant="h6" component="h2" sx={{ fontSize: '0.875rem', lineHeight: 1.35 }}>
              {pending.length > 0 ? `Pending access requests (${pending.length})` : 'Access requests'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
              {pending.length > 0 ? 'Review each request before granting access to hospital systems.' : 'No pending registrations. New staff sign-ups appear here for review.'}
            </Typography>
          </Box>
        </Box>
        {pendingQuery.isLoading ? (
          <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Skeleton variant="rounded" height={52} />
            <Skeleton variant="rounded" height={52} />
          </Box>
        ) : pending.length > 0 ? (
          pending.map((user, index) => (
            <Box
              key={user.id}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                flexWrap: 'wrap',
                px: 2.1,
                py: 1.15,
                borderBottom: index === pending.length - 1 ? 'none' : '1px solid',
                borderColor: 'divider',
              }}
            >
              <Avatar sx={{ width: 30, height: 30, fontSize: 10.5, borderRadius: '5px', backgroundColor: '#FFF6E8', color: '#9A4A06' }}>{initials(user.fullName)}</Avatar>
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>{user.fullName}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
                  {user.email} · requested {formatRelative(user.createdAt)}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Button size="small" variant="outlined" color="error" startIcon={<X size={14} />} onClick={() => setActionTarget({ user, action: 'reject' })} sx={{ minHeight: 28, fontSize: '0.74rem' }}>
                  Reject
                </Button>
                <Button size="small" variant="contained" startIcon={<Check size={14} />} onClick={() => setActionTarget({ user, action: 'approve' })} sx={{ minHeight: 28, fontSize: '0.74rem' }}>
                  Approve
                </Button>
              </Box>
            </Box>
          ))
        ) : null}
      </Card>

      {/* Accounts */}
      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ px: 1.75, py: 1.3, borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1.15, flexWrap: 'wrap', backgroundColor: '#FCFDFE' }}>
          <TextField
            placeholder="Search accounts"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
            sx={{ width: { xs: '100%', sm: 250 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={15} style={{ color: '#64748B' }} />
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="Clear search" onClick={() => { setSearchInput(''); setPage(0); }}>
                    <X size={14} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
          <TextField
            select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(0);
            }}
            sx={{ width: { xs: 'calc(50% - 8px)', sm: 200 } }}
            SelectProps={{ displayEmpty: true }}
            inputProps={{ 'aria-label': 'Filter by account status' }}
          >
            <MenuItem value="">All statuses ({counts.pending + counts.active + counts.blocked + counts.rejected})</MenuItem>
            <MenuItem value="active">Active ({counts.active})</MenuItem>
            <MenuItem value="pending">Pending ({counts.pending})</MenuItem>
            <MenuItem value="blocked">Blocked ({counts.blocked})</MenuItem>
            <MenuItem value="rejected">Rejected ({counts.rejected})</MenuItem>
          </TextField>
          <TextField
            select
            value={roleFilter}
            onChange={(event) => {
              setRoleFilter(event.target.value);
              setPage(0);
            }}
            sx={{ width: { xs: 'calc(50% - 8px)', sm: 165 } }}
            SelectProps={{ displayEmpty: true }}
            inputProps={{ 'aria-label': 'Filter by role' }}
          >
            <MenuItem value="">All roles</MenuItem>
            <MenuItem value="admin">Administrator</MenuItem>
            <MenuItem value="staff">Hospital staff</MenuItem>
          </TextField>
          {hasFilters && (
            <Button size="small" color="inherit" startIcon={<RotateCcw size={13} />} onClick={resetFilters} sx={{ ml: { sm: 'auto' }, color: 'text.secondary' }}>
              Reset filters
            </Button>
          )}
        </Box>

        {query.isError ? (
          <ErrorState title="Accounts could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 940 }} aria-label="User accounts">
                <TableHead>
                  <TableRow>
                    <TableCell>Account</TableCell>
                    <TableCell>Role</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>Last sign-in</TableCell>
                    <TableCell>Created</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.isLoading ? (
                    <TableSkeletonRows rows={6} columns={6} />
                  ) : accounts.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={6} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={Users}
                          title={hasFilters ? 'No accounts match these filters' : 'No accounts found'}
                          description={hasFilters ? 'Try clearing the search or choosing another status or role.' : 'Create an account to get started.'}
                          action={hasFilters ? <Button variant="outlined" onClick={resetFilters}>Clear filters</Button> : undefined}
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    accounts.map((user) => {
                      const isSelf = currentUser?.id === user.id;
                      return (
                        <TableRow key={user.id} hover>
                          <TableCell>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                              <Avatar sx={{ width: 34, height: 34, fontSize: 11.5, backgroundColor: user.role === 'admin' ? '#16324F' : '#EEF3F8', color: user.role === 'admin' ? '#FFFFFF' : '#16324F' }}>
                                {initials(user.fullName)}
                              </Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>
                                  {user.fullName}
                                  {isSelf && (
                                    <Box component="span" sx={{ ml: 0.75, fontSize: 10.5, fontWeight: 700, color: 'secondary.dark', backgroundColor: '#E6F6F4', px: 0.6, py: 0.15, borderRadius: '5px' }}>
                                      YOU
                                    </Box>
                                  )}
                                </Typography>
                                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>{user.email}</Typography>
                              </Box>
                            </Box>
                          </TableCell>
                          <TableCell>
                            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.55, fontSize: '0.8rem', fontWeight: 500, color: user.role === 'admin' ? 'primary.main' : 'text.primary' }}>
                              {user.role === 'admin' ? <ShieldCheck size={14} /> : <UserRound size={14} />}
                              {user.role === 'admin' ? 'Administrator' : 'Hospital staff'}
                            </Box>
                          </TableCell>
                          <TableCell><StatusChip status={user.status} /></TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                              {user.lastLoginAt ? formatRelative(user.lastLoginAt) : 'Never'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                              {formatDate(user.createdAt, 'd MMM yyyy')}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.15 }}>
                              {user.status === 'pending' && (
                                <>
                                  <Tooltip title="Approve registration" arrow>
                                    <IconButton size="small" aria-label={`Approve ${user.fullName}`} onClick={() => setActionTarget({ user, action: 'approve' })} sx={{ color: 'success.dark' }}>
                                      <Check size={17} />
                                    </IconButton>
                                  </Tooltip>
                                  <Tooltip title="Reject registration" arrow>
                                    <IconButton size="small" aria-label={`Reject ${user.fullName}`} onClick={() => setActionTarget({ user, action: 'reject' })} sx={{ color: 'error.main' }}>
                                      <X size={17} />
                                    </IconButton>
                                  </Tooltip>
                                </>
                              )}
                              {user.status === 'active' && (
                                <Tooltip title={isSelf ? 'You cannot block your own account' : 'Block account and revoke sessions'} arrow>
                                  <span>
                                    <IconButton size="small" aria-label={`Block ${user.fullName}`} disabled={isSelf} onClick={() => setActionTarget({ user, action: 'block' })} sx={{ color: isSelf ? undefined : 'error.main' }}>
                                      <Ban size={16} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                              )}
                              {user.status === 'blocked' && (
                                <Tooltip title="Unblock account" arrow>
                                  <IconButton size="small" aria-label={`Unblock ${user.fullName}`} onClick={() => setActionTarget({ user, action: 'unblock' })} sx={{ color: 'success.dark' }}>
                                    <RotateCcw size={16} />
                                  </IconButton>
                                </Tooltip>
                              )}
                              <Tooltip title="Edit account" arrow>
                                <IconButton size="small" aria-label={`Edit ${user.fullName}`} onClick={() => setEditTarget(user)}>
                                  <Pencil size={15.5} />
                                </IconButton>
                              </Tooltip>
                            </Box>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            {meta && meta.total > 0 && (
              <TablePagination
                component="div"
                count={meta.total}
                page={page}
                rowsPerPage={limit}
                onPageChange={(_event, nextPage) => setPage(nextPage)}
                onRowsPerPageChange={(event) => {
                  setLimit(Number(event.target.value));
                  setPage(0);
                }}
                rowsPerPageOptions={[10, 20, 50]}
              />
            )}
          </>
        )}
      </Card>

      <AddAccountDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onTemporaryPassword={(info) => setTempCredentials(info)}
      />
      <EditAccountDialog user={editTarget} onClose={() => setEditTarget(null)} />
      <TemporaryPasswordDialog info={tempCredentials} onClose={() => setTempCredentials(null)} />

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={copy?.title ?? ''}
        description={actionTarget && copy ? copy.description(actionTarget.user) : ''}
        confirmLabel={copy?.confirmLabel}
        destructive={copy?.destructive}
        loading={actionMutation.isPending}
        onConfirm={() => actionTarget && actionMutation.mutate(actionTarget)}
        onClose={() => setActionTarget(null)}
      />
    </Box>
  );
}
