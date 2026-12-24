import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
  type SelectChangeEvent,
} from '@mui/material';
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Clock,
  Eye,
  KeyRound,
  LockKeyhole,
  LogOut,
  Mail,
  RefreshCw,
  MoreVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, isToday, isYesterday, isValid } from 'date-fns';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DetailItem, MetaLabel } from '../../components/common/DetailItem';
import { SideDrawer } from '../../components/common/SideDrawer';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { ProfilePhotoPicker } from '../../components/common/ProfilePhotoPicker';
import { Link as RouterLink } from 'react-router-dom';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { authApi, usersApi } from '../../services/auth';
import { doctorsApi } from '../../services/clinical';
import type { UserPublic, UserRole, UserStatus } from '../../types';
import { doctorName, formatDateTime, parseDateValue, titleCase } from '../../utils/format';
import { getErrorMessage, parseApiError } from '../../utils/errors';

type AccountAction = 'approve' | 'reject' | 'block' | 'unblock';
type SecurityAction = 'reset-password' | 'reset-mfa' | 'change-email' | 'revoke-sessions';
type DirectoryTab = 'accounts' | 'roles';

/* ------------------------------------------------------------------ */
/* Staff & access design tokens — shared with the redesigned Medora    */
/* HMS operational pages (navy + medical teal, 14px cards, Manrope).   */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const BLUE = '#1A7FD4';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';
const ROWS_PER_PAGE_OPTIONS = [10, 20, 50];

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
} as const;

const addButtonSx = {
  height: 44,
  px: '18px',
  borderRadius: '9px',
  backgroundColor: NAVY,
  color: '#FFFFFF',
  fontWeight: 700,
  fontSize: '0.85rem',
  boxShadow: '0 6px 16px rgba(16, 38, 60, 0.2)',
  '& .MuiButton-startIcon': { mr: '7px', ml: 0 },
  '&:hover': { backgroundColor: '#0B1D31', boxShadow: '0 8px 20px rgba(16, 38, 60, 0.26)' },
} as const;

const toolbarFieldSx = {
  '& .MuiOutlinedInput-root': {
    height: 38,
    borderRadius: '8px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.80rem',
    color: NAVY,
    fontWeight: 500,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: '0', px: '10px' },
  '& .MuiInputBase-input.MuiOutlinedInput-input': { height: 36, boxSizing: 'border-box' },
  '& .MuiSelect-select': { py: '0 !important', pl: '12px !important', pr: '32px !important', display: 'flex', alignItems: 'center', height: 36 },
  '& .MuiSelect-icon': { right: 8, color: '#475569' },
  '& .MuiInputAdornment-root': { color: '#64748B', ml: '3px' },
  '& input::placeholder': { color: '#7B8DA1', opacity: 1 },
} as const;

const rowsPerPageSx = {
  '& .MuiOutlinedInput-root': {
    height: 30,
    borderRadius: '7px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.75rem',
    color: NAVY,
    fontWeight: 600,
    '& fieldset': { borderColor: '#DCE5ED' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiSelect-select': { py: '0 !important', pl: '9px !important', pr: '24px !important', height: 28, display: 'flex', alignItems: 'center' },
  '& .MuiSelect-icon': { right: 5, color: '#475569', fontSize: 18 },
} as const;

const menuPaperSx = {
  mt: '5px',
  minWidth: 208,
  borderRadius: '10px',
  border: `1px solid ${BORDER}`,
  boxShadow: '0 12px 32px rgba(16, 38, 60, 0.16)',
  py: '4px',
  '& .MuiList-root': { py: 0 },
} as const;

const menuItemSx = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  minHeight: 36,
  px: '14px',
  py: '7px',
  fontSize: '0.805rem',
  fontWeight: 600,
  color: '#334155',
  '& svg': { flexShrink: 0, color: '#64748B' },
  '&:hover': { backgroundColor: '#F4FBFA', color: TEAL_DARK, '& svg': { color: TEAL_DARK } },
  '&.Mui-focusVisible': { backgroundColor: '#F4FBFA', color: TEAL_DARK, '& svg': { color: TEAL_DARK } },
} as const;

const menuDangerSx = {
  ...menuItemSx,
  color: '#B91C1C',
  '& svg': { color: '#B91C1C' },
  '&:hover': { backgroundColor: '#FEF2F2', color: '#991B1B', '& svg': { color: '#991B1B' } },
  '&.Mui-focusVisible': { backgroundColor: '#FEF2F2', color: '#991B1B', '& svg': { color: '#991B1B' } },
} as const;

const headerCellSx = {
  fontFamily: FONT,
  fontSize: '0.68rem',
  fontWeight: 700,
  letterSpacing: '0.075em',
  textTransform: 'uppercase',
  color: '#4E6379',
  lineHeight: 1.4,
  py: '11px',
  px: '14px',
  borderBottom: '1px solid #E6EDF4',
  backgroundColor: '#F6F8FB',
  whiteSpace: 'nowrap',
  [compactDesktop]: { fontSize: '0.62rem', letterSpacing: '0.055em', px: '10px', py: '10px' },
} as const;

const bodyCellSx = {
  py: '10px',
  px: '14px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
  [compactDesktop]: { py: '9px', px: '10px' },
} as const;

const rowIconBtnSx = {
  width: 32,
  height: 32,
  p: 0,
  borderRadius: '7px',
  color: '#3E5369',
  transition: 'background-color 140ms ease, color 140ms ease',
  '&:hover': { backgroundColor: '#F1FAF8', color: TEAL_DARK },
  '&.Mui-focusVisible': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.18)' },
  '&[aria-expanded="true"]': { backgroundColor: '#F1FAF8', color: TEAL_DARK },
} as const;

const pageButtonSx = {
  width: 32,
  height: 32,
  borderRadius: '8px',
  border: '1px solid #DCE5ED',
  backgroundColor: '#FFFFFF',
  color: NAVY,
  '&:hover': { backgroundColor: '#F4F8FB', borderColor: '#C4D3E0' },
  '&.Mui-disabled': { color: '#B6C2CF', borderColor: '#E8EEF4', backgroundColor: '#FAFCFD' },
} as const;

const youChipSx = {
  display: 'inline-flex',
  alignItems: 'center',
  px: '6px',
  py: '2px',
  borderRadius: '5px',
  backgroundColor: '#E6F6F4',
  color: TEAL_DARK,
  fontFamily: FONT,
  fontSize: '0.625rem',
  fontWeight: 700,
  letterSpacing: '0.045em',
  lineHeight: 1.35,
} as const;

/* ------------------------------------------------------------------ */
/* Account action confirmations (security copy preserved verbatim)     */
/* ------------------------------------------------------------------ */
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

/* ------------------------------------------------------------------ */
/* Role metadata & presentation helpers                                */
/* ------------------------------------------------------------------ */
const ROLE_META: Record<
  UserRole,
  { label: string; summary: string; scope: string; capabilities: string[]; restrictions: string[] }
> = {
  admin: {
    label: 'Administrator',
    summary: 'Full system administration, staff management and audit visibility.',
    scope: 'All modules, staff administration and audit logs',
    capabilities: [
      'Create, edit, approve and reject staff accounts',
      'Assign administrator or hospital staff roles',
      'Block or unblock accounts and revoke active sessions',
      'Review audit logs and administer hospital systems',
    ],
    restrictions: [
      'Cannot change their own administrator role',
      'Cannot block their own account',
      'The final active administrator cannot be demoted or blocked',
    ],
  },
  doctor: {
    label: 'Doctor',
    summary: 'Clinical workspace scoped to assigned patients, schedules and consultation notes.',
    scope: 'Assigned patients, appointments, admissions, operations and consultation notes',
    capabilities: [
      'Access the dedicated doctor dashboard and assigned schedule',
      'Update permitted statuses of assigned appointments',
      'View authorized patient profiles and medical history',
      'Create, finalize and amend their own consultation notes',
      'View assigned admissions, operations and related cabin information',
      'Manage their own profile photo, availability and password',
    ],
    restrictions: [
      'No access to billing, hospital-wide analytics or financial reports',
      'Cannot view patients outside authorized care relationships',
      'Cannot administer staff accounts, roles or departments',
      'Cannot modify consultation notes authored by another doctor',
      'No access to the system-wide audit log',
    ],
  },
  staff: {
    label: 'Hospital staff',
    summary: 'Clinical, scheduling and billing access without account administration.',
    scope: 'Clinical, scheduling, billing and operational modules',
    capabilities: [
      'Use clinical, scheduling, billing and operational modules',
      'Manage their own profile and change their own password',
      'Sign in once an administrator approves the account',
    ],
    restrictions: [
      'No staff account administration or role changes',
      'No access to audit logs or administrator endpoints',
      'Blocking revokes active sessions immediately; they must sign in again',
    ],
  },
};

const STATUS_BADGE: Record<UserStatus, { label: string; backgroundColor: string; color: string }> = {
  active: { label: 'Active', backgroundColor: '#DDF7E5', color: '#177A3D' },
  pending: { label: 'Pending', backgroundColor: '#FCEFD2', color: '#9A5B00' },
  blocked: { label: 'Blocked', backgroundColor: '#FDE5E5', color: '#B42318' },
  rejected: { label: 'Rejected', backgroundColor: '#EEF2F6', color: '#475569' },
};

/** Human-friendly "last active" label derived from the account's last sign-in timestamp. */
function formatLastActive(value: string | null | undefined): string {
  if (!value) return 'Never';
  const date = parseDateValue(value);
  if (!isValid(date)) return 'Never';
  const diff = Date.now() - date.getTime();
  if (diff >= 0 && diff < 60_000) return 'Just now';
  if (isToday(date)) return `Today ${format(date, 'h:mm a')}`;
  if (isYesterday(date)) return 'Yesterday';
  return format(date, 'd MMM yyyy');
}

function securityNote(user: UserPublic, isSelf: boolean): { title: string; body: string } {
  if (user.status === 'active') {
    if (isSelf) {
      return {
        title: 'This is your signed-in account',
        body: 'You cannot block your own account or change your own administrator role. Ask another administrator to make those changes.',
      };
    }
    return {
      title: 'Session revocation is immediate',
      body: 'Blocking this account revokes every access and refresh token already issued, including open sessions. The account cannot sign in until it is unblocked.',
    };
  }
  if (user.status === 'pending') {
    return {
      title: 'Awaiting administrator review',
      body: 'Approving activates the account immediately and sends an in-app notification. Rejecting prevents sign-in and keeps the registration for the audit trail.',
    };
  }
  if (user.status === 'blocked') {
    return {
      title: 'Access is currently revoked',
      body: 'Unblocking restores sign-in and notifies the account holder, but previously issued tokens stay invalid. They must sign in again.',
    };
  }
  return {
    title: 'Registration was not approved',
    body: 'Rejected accounts cannot sign in. The record remains visible for the audit trail and account details can still be corrected.',
  };
}

function getPageItems(current: number, total: number): (number | 'start-ellipsis' | 'end-ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index);
  const items: (number | 'start-ellipsis' | 'end-ellipsis')[] = [0];
  const windowStart = Math.max(1, current - 1);
  const windowEnd = Math.min(total - 2, current + 1);
  if (windowStart > 2) {
    items.push('start-ellipsis');
  } else {
    for (let page = 1; page < windowStart; page += 1) items.push(page);
  }
  for (let page = windowStart; page <= windowEnd; page += 1) items.push(page);
  if (windowEnd < total - 3) {
    items.push('end-ellipsis');
  } else {
    for (let page = windowEnd + 1; page < total - 1; page += 1) items.push(page);
  }
  items.push(total - 1);
  return items;
}

function PageNumbers({ current, totalPages, onSelect }: { current: number; totalPages: number; onSelect: (page: number) => void }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }} role="navigation" aria-label="Staff accounts pagination">
      <IconButton size="small" aria-label="Previous page" disabled={current === 0} onClick={() => onSelect(Math.max(0, current - 1))} sx={pageButtonSx}>
        <ChevronLeft size={16} />
      </IconButton>
      {getPageItems(current, totalPages).map((item) =>
        typeof item === 'number' ? (
          <Button
            key={item}
            size="small"
            aria-label={`Page ${item + 1}`}
            aria-current={item === current ? 'page' : undefined}
            onClick={() => onSelect(item)}
            sx={{
              minWidth: 32,
              width: 32,
              height: 32,
              p: 0,
              borderRadius: '8px',
              border: '1px solid',
              borderColor: item === current ? TEAL : '#DCE5ED',
              backgroundColor: item === current ? '#0E9187' : '#FFFFFF',
              color: item === current ? '#FFFFFF' : '#334155',
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: '0.78rem',
              boxShadow: item === current ? '0 4px 10px rgba(14, 145, 135, 0.24)' : 'none',
              '&:hover': {
                backgroundColor: item === current ? TEAL_DARK : '#F4F8FB',
                borderColor: item === current ? TEAL_DARK : '#C4D3E0',
              },
            }}
          >
            {item + 1}
          </Button>
        ) : (
          <Typography key={item} component="span" sx={{ color: '#8A99AC', px: '2px', fontSize: '0.78rem', userSelect: 'none' }}>
            …
          </Typography>
        ),
      )}
      <IconButton
        size="small"
        aria-label="Next page"
        disabled={current >= totalPages - 1}
        onClick={() => onSelect(Math.min(totalPages - 1, current + 1))}
        sx={pageButtonSx}
      >
        <ChevronRight size={16} />
      </IconButton>
    </Box>
  );
}

function AccountStatusBadge({ status }: { status: UserStatus }) {
  const meta = STATUS_BADGE[status];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 76,
        minWidth: 76,
        height: 24,
        px: '8px',
        borderRadius: '6px',
        backgroundColor: meta.backgroundColor,
        color: meta.color,
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: '0.735rem',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        letterSpacing: '0.005em',
      }}
    >
      {meta.label}
    </Box>
  );
}

function AccountKpi({
  label,
  value,
  icon,
  tone = 'mint',
  loading,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone?: 'mint' | 'amber';
  loading?: boolean;
}) {
  const amber = tone === 'amber';
  return (
    <Card
      sx={{
        ...cardSx,
        display: 'flex',
        alignItems: 'center',
        gap: { xs: '12px', sm: '14px', lg: '16px' },
        px: { xs: '16px', sm: '18px', lg: '22px' },
        py: { xs: '14px', sm: '16px' },
        minWidth: 0,
        minHeight: { xs: 88, lg: 104 },
        [compactDesktop]: { px: '16px', py: '14px', minHeight: 94, gap: '13px' },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: { xs: 46, sm: 50, lg: 56 },
          height: { xs: 46, sm: 50, lg: 56 },
          borderRadius: '12px',
          backgroundColor: amber ? '#FFF4E1' : '#E6F7F1',
          color: amber ? '#C2740C' : TEAL,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
          '& svg': { width: { xs: 24, sm: 26, lg: 29 }, height: { xs: 24, sm: 26, lg: 29 } },
          [compactDesktop]: { width: 48, height: 48, '& svg': { width: 25, height: 25 } },
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="div"
          sx={{
            fontFamily: FONT,
            fontSize: { xs: '0.605rem', lg: '0.65rem' },
            fontWeight: 700,
            letterSpacing: { xs: '0.06em', lg: '0.08em' },
            textTransform: 'uppercase',
            color: '#4E6379',
            lineHeight: 1.4,
            [compactDesktop]: { fontSize: '0.61rem' },
          }}
        >
          {label}
        </Typography>
        {loading ? (
          <Skeleton variant="rounded" width={46} height={28} sx={{ mt: '4px', borderRadius: '6px' }} />
        ) : (
          <Typography
            component="div"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.5rem', sm: '1.6rem', lg: '1.78rem' },
              lineHeight: 1.12,
              letterSpacing: '-0.03em',
              color: NAVY,
              mt: '3px',
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
              [compactDesktop]: { fontSize: '1.58rem' },
            }}
          >
            {value}
          </Typography>
        )}
      </Box>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Create / edit account dialogs (validation, payload and security unchanged)
// ---------------------------------------------------------------------------
const strongPassword = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

export const createSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name.').max(120, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  role: z.enum(['staff', 'admin', 'doctor']),
  password: z.union([z.literal(''), z.string().regex(strongPassword, '8–72 characters with upper, lower, number and special character.')]).optional(),
});
type CreateValues = z.infer<typeof createSchema>;

function AddAccountDialog({ open, onClose, onTemporaryPassword }: { open: boolean; onClose: () => void; onTemporaryPassword: (info: { email: string; password: string }) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [doctorId, setDoctorId] = useState<number | ''>('');
  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    setError,
    formState: { errors },
  } = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { fullName: '', email: '', role: 'staff', password: '' }, mode: 'onTouched' });
  const roleValue = watch('role');
  const watchedName = watch('fullName');

  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'account-linking'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'fullName', sortOrder: 'asc' }),
    enabled: open && roleValue === 'doctor',
    staleTime: 30_000,
  });
  const linkableDoctors = doctorsQuery.data?.data ?? [];

  useEffect(() => {
    if (open) {
      setFormError(null);
      setSelectedPhoto(null);
      setDoctorId('');
      reset({ fullName: '', email: '', role: 'staff', password: '' });
    }
  }, [open, reset]);

  const mutation = useMutation({
    mutationFn: (values: CreateValues) => {
      const payload: Parameters<typeof usersApi.create>[0] = {
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        role: values.role,
        password: values.password || undefined,
      };
      if (values.role === 'doctor') payload.doctorId = Number(doctorId);
      return usersApi.create(payload, { photo: selectedPhoto });
    },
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
      <Box
        component="form"
        noValidate
        onSubmit={handleSubmit((values) => {
          if (values.role === 'doctor' && doctorId === '') {
            setFormError('Select the clinical doctor record to link to this Doctor account.');
            return;
          }
          setFormError(null);
          mutation.mutate(values);
        })}
      >
        <DialogContent sx={{ pt: 1.25 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}
          <Box sx={{ mb: 2 }}>
            <ProfilePhotoPicker
              fullName={watchedName || 'New staff account'}
              kind="user"
              photo={selectedPhoto}
              removePhoto={false}
              onPhotoChange={setSelectedPhoto}
              onRemoveChange={() => undefined}
              disabled={mutation.isPending}
              size={60}
            />
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2, mt: 0.5 }}>
            <Box sx={{ gridColumn: { sm: 'span 2' } }}>
              <Controller
                name="fullName"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Full name"
                    required
                    placeholder="e.g. Avery Stone"
                    error={Boolean(errors.fullName)}
                    helperText={errors.fullName?.message ?? (roleValue === 'doctor' ? 'Taken from the linked doctor record.' : undefined)}
                    disabled={roleValue === 'doctor'}
                  />
                )}
              />
            </Box>
            <TextField label="Work email" type="email" required placeholder="name@medora.health" error={Boolean(errors.email)} helperText={errors.email?.message} {...register('email')} />
            <TextField
              select
              label="Role"
              required
              defaultValue="staff"
              error={Boolean(errors.role)}
              helperText={errors.role?.message ?? (roleValue === 'doctor' ? 'Linked to one clinical doctor record.' : 'Administrators can approve accounts and view audit logs.')}
              {...register('role')}
            >
              <MenuItem value="staff">Hospital staff</MenuItem>
              <MenuItem value="doctor">Doctor</MenuItem>
              <MenuItem value="admin">System administrator</MenuItem>
            </TextField>
            {roleValue === 'doctor' && (
              <Box sx={{ gridColumn: { sm: 'span 2' } }}>
                <TextField
                  select
                  label="Linked doctor"
                  required
                  value={doctorId}
                  onChange={(event) => {
                    const nextId = event.target.value === '' ? '' : Number(event.target.value);
                    setDoctorId(nextId);
                    setFormError(null);
                    const selected = linkableDoctors.find((doctor) => doctor.id === nextId);
                    if (selected) setValue('fullName', selected.fullName, { shouldValidate: true });
                  }}
                  error={Boolean(formError && /doctor/i.test(formError))}
                  helperText={
                    roleValue === 'doctor' && watchedName === ''
                      ? 'The doctor’s name becomes the account name automatically.'
                      : 'Each clinical doctor record can be linked to at most one user account.'
                  }
                  InputLabelProps={{ shrink: true }}
                  SelectProps={{ displayEmpty: true }}
                  inputProps={{ 'aria-label': 'Linked doctor' }}
                >
                  <MenuItem value="" disabled>
                    {doctorsQuery.isLoading ? 'Loading doctors…' : 'Select a doctor record'}
                  </MenuItem>
                  {linkableDoctors.map((doctor) => (
                    <MenuItem key={doctor.id} value={doctor.id}>
                      {doctorName(doctor.fullName)} · {doctor.specialization} ({doctor.doctorCode})
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
            )}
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
            {roleValue === 'doctor'
              ? 'Doctor accounts are active immediately and can only access their assigned patients, schedule and own consultation notes. Share the temporary password through a separate channel.'
              : 'Accounts created here are active immediately. For security, share the temporary password through a separate channel and ask the user to change it after signing in.'}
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

export const editSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name.').max(120, 'Name is too long.'),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  role: z.enum(['staff', 'admin', 'doctor']),
});
type EditValues = z.infer<typeof editSchema>;

function EditAccountDialog({ user, onClose, onSaved }: { user: UserPublic | null; onClose: () => void; onSaved?: (user: UserPublic) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: currentUser, updateUser } = useAuth();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [adminMfaCode, setAdminMfaCode] = useState('');
  const isSelf = Boolean(user && currentUser && user.id === currentUser.id);
  const linkedDoctor = Boolean(user?.doctorId);
  const roleLocked = isSelf || linkedDoctor;
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors },
  } = useForm<EditValues>({ resolver: zodResolver(editSchema), defaultValues: { fullName: '', email: '', role: 'staff' }, mode: 'onTouched' });
  const selectedRole = watch('role');
  const requiresRoleStepUp = Boolean(user && selectedRole !== user.role);

  useEffect(() => {
    if (user) {
      setFormError(null);
      setSelectedPhoto(null);
      setRemovePhoto(false);
      setAdminPassword('');
      setAdminMfaCode('');
      reset({ fullName: user.fullName, email: user.email, role: user.role });
    }
  }, [user, reset]);

  const mutation = useMutation({
    mutationFn: (values: EditValues) =>
      usersApi.update(
        user!.id,
        {
          fullName: values.fullName.trim(),
          email: values.email.trim(),
          role: values.role,
          ...(requiresRoleStepUp ? { currentPassword: adminPassword, mfaCode: currentUser?.mfaEnabled ? adminMfaCode.trim() : undefined } : {}),
        },
        { photo: selectedPhoto, removePhoto: removePhoto && !selectedPhoto },
      ),
    onSuccess: async (updated) => {
      // Keep the signed-in header/sidebar identity in sync when an admin edits their own account.
      if (updated.id === currentUser?.id) updateUser(updated);
      await queryClient.invalidateQueries();
      onSaved?.(updated);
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

  const roleHelper = linkedDoctor
    ? 'Linked Doctor accounts keep the Doctor role. Manage professional details from the doctor profile.'
    : isSelf
      ? 'You cannot change your own administrator role.'
      : 'Changing a role takes effect immediately on the next request.';

  return (
    <Dialog open={Boolean(user)} onClose={mutation.isPending ? undefined : onClose} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="edit-account-title">
      <DialogTitle id="edit-account-title">Edit account</DialogTitle>
      <Box component="form" noValidate onSubmit={handleSubmit((values) => {
        setFormError(null);
        if (requiresRoleStepUp) {
          if (!adminPassword) {
            setFormError('Enter your administrator password to change an account role.');
            return;
          }
          if (currentUser?.mfaEnabled && !/^\d{6}$/.test(adminMfaCode.trim())) {
            setFormError('Enter the 6-digit code from your authenticator app to change an account role.');
            return;
          }
        }
        mutation.mutate(values);
      })}>
        <DialogContent sx={{ pt: 1.25 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}
          <Box sx={{ mb: 2 }}>
            <ProfilePhotoPicker
              fullName={user?.fullName ?? ''}
              kind="user"
              entityId={user?.id}
              currentPhotoPath={user?.photoPath}
              photo={selectedPhoto}
              removePhoto={removePhoto}
              onPhotoChange={setSelectedPhoto}
              onRemoveChange={setRemovePhoto}
              disabled={mutation.isPending}
              size={60}
            />
          </Box>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 0.5 }}>
            <TextField
              label="Full name"
              required
              disabled={linkedDoctor}
              error={Boolean(errors.fullName)}
              helperText={errors.fullName?.message ?? (linkedDoctor ? 'Managed from the linked clinical doctor profile.' : undefined)}
              {...register('fullName')}
            />
            <TextField label="Work email" type="email" required disabled error={Boolean(errors.email)} helperText={errors.email?.message ?? 'Use the Change email account action to update a work email.'} {...register('email')} />
            <TextField select label="Role" required disabled={roleLocked} error={Boolean(errors.role)} helperText={errors.role?.message ?? roleHelper} {...register('role')}>
              {linkedDoctor && <MenuItem value="doctor">Doctor</MenuItem>}
              {!linkedDoctor && <MenuItem value="staff">Hospital staff</MenuItem>}
              {!linkedDoctor && <MenuItem value="admin">System administrator</MenuItem>}
            </TextField>
            {requiresRoleStepUp && (
              <>
                <TextField
                  label="Your administrator password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  helperText="Re-enter your password to confirm this sensitive role change."
                />
                {currentUser?.mfaEnabled && (
                  <TextField
                    label="Authenticator code"
                    autoComplete="one-time-code"
                    required
                    placeholder="000000"
                    inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
                    value={adminMfaCode}
                    onChange={(event) => setAdminMfaCode(event.target.value)}
                  />
                )}
              </>
            )}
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
          This temporary password is shown only once. Copy it now and share it securely with the account holder. They must change it at first sign-in before opening the workspace.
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

function AccountSecurityDialog({
  target,
  onClose,
  onTemporaryPassword,
}: {
  target: { user: UserPublic; action: SecurityAction } | null;
  onClose: () => void;
  onTemporaryPassword: (info: { email: string; password: string }) => void;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { user: currentUser } = useAuth();
  const [adminPassword, setAdminPassword] = useState('');
  const [adminMfaCode, setAdminMfaCode] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const action = target?.action;
  const isSessions = action === 'revoke-sessions';
  const needsPassword = !isSessions;
  const needsMfa = Boolean(currentUser?.mfaEnabled) && !isSessions;

  useEffect(() => {
    setAdminPassword('');
    setAdminMfaCode('');
    setNewEmail('');
    setError(null);
  }, [target?.user.id, target?.action]);

  const closeDialog = () => {
    if (mutation.isPending) return;
    setError(null);
    setAdminPassword('');
    setAdminMfaCode('');
    setNewEmail('');
    onClose();
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('No account selected.');
      const mfaCode = currentUser?.mfaEnabled ? adminMfaCode.trim() : undefined;
      if (target.action === 'reset-password') return usersApi.resetPassword(target.user.id, adminPassword, mfaCode);
      if (target.action === 'reset-mfa') return usersApi.resetMfa(target.user.id, adminPassword, mfaCode);
      if (target.action === 'change-email') return usersApi.changeEmail(target.user.id, { newEmail: newEmail.trim().toLowerCase(), currentPassword: adminPassword, mfaCode });
      return usersApi.revokeSessions(target.user.id);
    },
    onSuccess: async (result) => {
      if (!target) return;
      if (target.action === 'reset-password' && 'temporaryPassword' in result) {
        onTemporaryPassword({ email: target.user.email, password: result.temporaryPassword });
        toast.success(`A temporary password was issued for ${target.user.fullName}.`);
      } else if (target.action === 'reset-mfa') {
        toast.success(`MFA was reset for ${target.user.fullName}. Their active sessions were revoked.`);
      } else if (target.action === 'change-email') {
        toast.success(`Email address updated for ${target.user.fullName}. Their active sessions were revoked.`);
      } else {
        toast.success(`Active sessions were revoked for ${target.user.fullName}.`);
      }
      await queryClient.invalidateQueries();
      onClose();
    },
    onError: (err) => {
      const parsed = parseApiError(err);
      setError(parsed.code === 'INVALID_ADMIN_PASSWORD' ? 'Your administrator password is incorrect.' : parsed.message);
    },
  });

  const open = Boolean(target);
  const title = action === 'reset-password'
    ? 'Issue a temporary password'
    : action === 'reset-mfa'
      ? 'Reset MFA enrollment'
      : action === 'change-email'
        ? 'Change account email'
        : 'Revoke active sessions?';
  const confirmLabel = action === 'reset-password'
    ? 'Issue temporary password'
    : action === 'reset-mfa'
      ? 'Reset MFA'
      : action === 'change-email'
        ? 'Change email'
        : 'Revoke sessions';
  const description = action === 'reset-password'
    ? `A new one-time temporary password will be generated for ${target?.user.fullName}. All active sessions will be revoked and the account holder must change the password at first sign-in.`
    : action === 'reset-mfa'
      ? `MFA and recovery codes will be cleared for ${target?.user.fullName}, and all active sessions will be revoked. They must enroll again at next sign-in.`
      : action === 'change-email'
        ? `This controlled administrator-assisted change is available only while email delivery is disabled. It updates ${target?.user.fullName}'s sign-in email (and linked doctor email), invalidates pending recovery links and revokes all sessions.`
        : `Every active session and refresh token for ${target?.user.fullName} will be invalidated immediately. They can sign in again with their existing credentials.`;
  const missingMfa = needsMfa && !/^\d{6}$/.test(adminMfaCode.trim());
  const disabledConfirm = mutation.isPending || (needsPassword && !adminPassword) || missingMfa || (action === 'change-email' && !newEmail.trim());

  return (
    <Dialog open={open} onClose={closeDialog} maxWidth="xs" fullWidth PaperProps={{ className: 'modal-paper' }}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}
        <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.65, mb: needsPassword ? 2 : 0 }}>
          {description}
        </Typography>
        {needsPassword && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {action === 'change-email' && (
              <TextField
                label="New work email"
                type="email"
                autoComplete="email"
                autoFocus
                fullWidth
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
              />
            )}
            <TextField
              label="Your administrator password"
              type="password"
              autoComplete="current-password"
              autoFocus={action !== 'change-email'}
              fullWidth
              value={adminPassword}
              onChange={(event) => setAdminPassword(event.target.value)}
              helperText="Re-enter your password to confirm this security-sensitive action."
              error={Boolean(error)}
            />
            {needsMfa && (
              <TextField
                label="Authenticator code"
                autoComplete="one-time-code"
                fullWidth
                placeholder="000000"
                inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 6 }}
                value={adminMfaCode}
                onChange={(event) => setAdminMfaCode(event.target.value)}
                helperText="Required because MFA is enabled on your administrator account."
              />
            )}
          </Box>
        )}
      </DialogContent>
      <DialogActions>
        <Button color="inherit" disabled={mutation.isPending} onClick={closeDialog}>Cancel</Button>
        <Button
          variant="contained"
          color={action === 'revoke-sessions' || action === 'change-email' ? 'primary' : 'error'}
          disabled={disabledConfirm}
          onClick={() => { setError(null); mutation.mutate(); }}
        >
          {mutation.isPending ? 'Working…' : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Roles & permissions tab
// ---------------------------------------------------------------------------
function RolesPanel({
  roleTotals,
  loading,
  onViewRole,
}: {
  roleTotals: { admin: number; staff: number; doctor: number } | null;
  loading: boolean;
  onViewRole: (role: UserRole) => void;
}) {
  const roles: UserRole[] = ['admin', 'doctor', 'staff'];
  return (
    <Box sx={{ px: { xs: '16px', sm: '22px', lg: '24px' }, py: { xs: '16px', sm: '18px', lg: '20px' } }}>
      <Box sx={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', mb: '14px' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h3" sx={{ fontFamily: FONT, fontWeight: 800, fontSize: { xs: '1.02rem', lg: '1.1rem' }, letterSpacing: '-0.02em', color: NAVY, lineHeight: 1.3 }}>
            Roles &amp; permissions
          </Typography>
          <Typography sx={{ fontSize: { xs: '0.78rem', lg: '0.805rem' }, color: MUTED, mt: '4px', lineHeight: 1.5 }}>
            Two account roles are supported. Permissions are enforced on the server for every request.
          </Typography>
        </Box>
        <Box
          component="span"
          sx={{
            px: '10px',
            py: '4px',
            borderRadius: '6px',
            backgroundColor: '#F1F5F9',
            color: '#475569',
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: '0.70rem',
            letterSpacing: '0.03em',
            whiteSpace: 'nowrap',
          }}
        >
          {roles.length} roles
        </Box>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: '14px' }}>
        {roles.map((role) => {
          const meta = ROLE_META[role];
          const isAdmin = role === 'admin';
          const isDoctor = role === 'doctor';
          const count = roleTotals ? roleTotals[role] : null;
          const RoleIcon = isAdmin ? ShieldCheck : isDoctor ? Stethoscope : UserRound;
          return (
            <Box
              key={role}
              component="section"
              aria-label={`${meta.label} role`}
              sx={{
                display: 'flex',
                flexDirection: 'column',
                border: `1px solid ${BORDER}`,
                borderRadius: '12px',
                backgroundColor: '#FFFFFF',
                p: { xs: '14px', sm: '16px' },
                minWidth: 0,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
                <Box
                  aria-hidden
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: '10px',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                    backgroundColor: isAdmin ? '#EEF3F8' : isDoctor ? '#EAF3FE' : '#E6F7F1',
                    color: isAdmin ? NAVY : isDoctor ? BLUE : TEAL,
                    '& svg': { width: 21, height: 21 },
                  }}
                >
                  <RoleIcon strokeWidth={1.9} />
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontFamily: FONT, fontWeight: 800, fontSize: '0.93rem', color: NAVY, lineHeight: 1.3 }}>{meta.label}</Typography>
                  <Typography sx={{ fontSize: '0.735rem', color: MUTED, mt: '1px', lineHeight: 1.4 }}>{meta.summary}</Typography>
                </Box>
                {loading && !roleTotals ? (
                  <Skeleton variant="rounded" width={64} height={22} sx={{ borderRadius: '6px', flexShrink: 0 }} />
                ) : (
                  <Box
                    component="span"
                    sx={{
                      px: '8px',
                      py: '3px',
                      borderRadius: '6px',
                      backgroundColor: isAdmin ? '#EEF3F8' : isDoctor ? '#EAF3FE' : '#E6F7F1',
                      color: isAdmin ? NAVY : isDoctor ? '#1D5FA8' : TEAL_DARK,
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.69rem',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    {count === null ? '—' : `${count} account${count === 1 ? '' : 's'}`}
                  </Box>
                )}
              </Box>

              <Divider sx={{ my: '13px', borderColor: '#EDF2F7' }} />

              <MetaLabel>Can do</MetaLabel>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mt: '7px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {meta.capabilities.map((item) => (
                  <Box component="li" key={item} sx={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                    <Box aria-hidden sx={{ color: TEAL, mt: '2px', flexShrink: 0 }}>
                      <Check size={14} strokeWidth={2.4} />
                    </Box>
                    <Typography sx={{ fontSize: '0.775rem', color: '#334155', lineHeight: 1.5 }}>{item}</Typography>
                  </Box>
                ))}
              </Box>

              <Box sx={{ mt: '12px' }}>
                <MetaLabel>Safeguards</MetaLabel>
              </Box>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, mt: '7px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {meta.restrictions.map((item) => (
                  <Box component="li" key={item} sx={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                    <Box aria-hidden sx={{ color: '#94A3B8', mt: '2px', flexShrink: 0 }}>
                      <LockKeyhole size={13} strokeWidth={2} />
                    </Box>
                    <Typography sx={{ fontSize: '0.765rem', color: '#5B6E84', lineHeight: 1.5 }}>{item}</Typography>
                  </Box>
                ))}
              </Box>

              <Box sx={{ mt: 'auto', pt: '13px' }}>
                <Button
                  size="small"
                  variant="outlined"
                  endIcon={<ChevronRight size={15} />}
                  onClick={() => onViewRole(role)}
                  aria-label={`View ${meta.label} accounts`}
                  sx={{
                    minHeight: 32,
                    px: '12px',
                    borderRadius: '8px',
                    borderColor: '#D6E1EA',
                    color: NAVY,
                    fontWeight: 700,
                    fontSize: '0.775rem',
                    '&:hover': { borderColor: '#B7C9D8', backgroundColor: '#F4F8FB' },
                  }}
                >
                  View accounts
                </Button>
              </Box>
            </Box>
          );
        })}
      </Box>

      <Box
        sx={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '11px',
          mt: '14px',
          p: '12px 14px',
          borderRadius: '10px',
          border: `1px solid ${BORDER}`,
          backgroundColor: '#F8FAFC',
        }}
      >
        <Box aria-hidden sx={{ width: 30, height: 30, borderRadius: '8px', display: 'grid', placeItems: 'center', backgroundColor: '#E6F7F1', color: TEAL, flexShrink: 0 }}>
          <LockKeyhole size={16} />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.785rem', color: NAVY, lineHeight: 1.4 }}>Server-side access control</Typography>
          <Typography sx={{ fontSize: '0.765rem', color: MUTED, lineHeight: 1.55, mt: '2px' }}>
            Staff administration and audit endpoints require an authenticated administrator. Passwords are stored as hashes, and blocking an account
            increments its token version so every issued session is revoked immediately.
          </Typography>
        </Box>
      </Box>
    </Box>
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

  const [tab, setTab] = useState<DirectoryTab>('accounts');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);

  const [addOpen, setAddOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserPublic | null>(null);
  const [detailUser, setDetailUser] = useState<UserPublic | null>(null);
  const [actionMenu, setActionMenu] = useState<{ anchorEl: HTMLElement; user: UserPublic } | null>(null);
  const [actionTarget, setActionTarget] = useState<{ user: UserPublic; action: AccountAction } | null>(null);
  const [securityTarget, setSecurityTarget] = useState<{ user: UserPublic; action: SecurityAction } | null>(null);
  const [tempCredentials, setTempCredentials] = useState<{ email: string; password: string } | null>(null);

  const params = {
    search: search.trim() || undefined,
    status: statusFilter || undefined,
    role: roleFilter || undefined,
    page: page + 1,
    limit,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  };
  const query = useQuery({
    queryKey: ['users', 'accounts', params],
    queryFn: () => usersApi.list(params),
    placeholderData: keepPreviousData,
  });

  const authConfigQuery = useQuery({
    queryKey: ['auth-config'],
    queryFn: () => authApi.getConfig(),
    staleTime: 60_000,
  });
  const emailRecoveryEnabled = Boolean(authConfigQuery.data?.emailPasswordRecoveryEnabled);

  const rolesQuery = useQuery({
    queryKey: ['users', 'role-totals'],
    queryFn: async () => {
      const [admins, staff, doctors] = await Promise.all([
        usersApi.list({ role: 'admin', page: 1, limit: 1 }),
        usersApi.list({ role: 'staff', page: 1, limit: 1 }),
        usersApi.list({ role: 'doctor', page: 1, limit: 1 }),
      ]);
      return { admin: admins.meta.total, staff: staff.meta.total, doctor: doctors.meta.total };
    },
    staleTime: 15_000,
  });

  const accounts = query.data?.data ?? [];
  const meta = query.data?.meta;
  const counts = meta?.counts ?? { pending: 0, active: 0, blocked: 0, rejected: 0 };
  const hasCounts = Boolean(meta?.counts);
  const kpiLoading = query.isLoading && !hasCounts;
  const totalAccounts = counts.pending + counts.active + counts.blocked + counts.rejected;
  const hasFilters = Boolean(searchInput.trim() || statusFilter || roleFilter);

  const totalPages = meta?.totalPages ?? Math.max(1, Math.ceil((meta?.total ?? 0) / limit));
  const safePage = Math.min(page, totalPages - 1);

  useEffect(() => {
    if (meta && page > Math.max(0, meta.totalPages - 1)) {
      setPage(Math.max(0, meta.totalPages - 1));
    }
  }, [meta, page]);

  const rangeStart = meta && meta.total > 0 ? safePage * limit + 1 : 0;
  const rangeEnd = meta ? Math.min((safePage + 1) * limit, meta.total) : 0;

  const resetFilters = () => {
    setSearchInput('');
    setStatusFilter('');
    setRoleFilter('');
    setPage(0);
  };
  const closeActionMenu = () => setActionMenu(null);
  const openAction = (user: UserPublic, action: AccountAction) => {
    closeActionMenu();
    setActionTarget({ user, action });
  };
  const handleTabChange = (_event: SyntheticEvent, next: DirectoryTab) => {
    closeActionMenu();
    setTab(next);
  };
  const showRoleAccounts = (role: UserRole) => {
    setSearchInput('');
    setStatusFilter('');
    setRoleFilter(role);
    setPage(0);
    setTab('accounts');
  };

  const actionMutation = useMutation({
    mutationFn: async ({ user, action }: { user: UserPublic; action: AccountAction }) => {
      if (action === 'approve') return usersApi.approve(user.id);
      if (action === 'reject') return usersApi.reject(user.id);
      if (action === 'block') return usersApi.block(user.id);
      return usersApi.unblock(user.id);
    },
    onSuccess: async (updated, variables) => {
      setDetailUser((current) => (current && current.id === updated.id ? updated : current));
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

  const copy = actionTarget ? ACTION_COPY[actionTarget.action] : null;
  const detailSelf = Boolean(detailUser && currentUser && detailUser.id === currentUser.id);

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    setPage(0);
  };
  const handleStatusChange = (event: SelectChangeEvent) => {
    setStatusFilter(event.target.value);
    setPage(0);
  };
  const handleRoleChange = (event: SelectChangeEvent) => {
    setRoleFilter(event.target.value);
    setPage(0);
  };

  const renderRowActions = (user: UserPublic) => {
    const menuOpen = Boolean(actionMenu && actionMenu.user.id === user.id);
    return (
      <>
        <Tooltip title="View account" arrow>
          <IconButton size="small" aria-label={`View ${user.fullName}`} onClick={() => setDetailUser(user)} sx={rowIconBtnSx}>
            <Eye size={20} />
          </IconButton>
        </Tooltip>
        <Tooltip title="More actions" arrow>
          <IconButton
            size="small"
            aria-label={`More actions for ${user.fullName}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, user })}
            sx={rowIconBtnSx}
          >
            <MoreVertical size={20} />
          </IconButton>
        </Tooltip>
      </>
    );
  };

  const renderStaffIdentity = (user: UserPublic, size = 38, clampEmail = true) => {
    const isSelf = currentUser?.id === user.id;
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '11px', minWidth: 0 }}>
        <ProfileAvatar fullName={user.fullName} photoPath={user.photoPath} kind="user" entityId={user.id} size={size} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <Typography
              component="button"
              type="button"
              aria-label={user.fullName}
              title={user.fullName}
              onClick={() => setDetailUser(user)}
              sx={{
                display: 'block',
                minWidth: 0,
                maxWidth: '100%',
                border: 0,
                p: 0,
                background: 'transparent',
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: { xs: '0.87rem', lg: '0.885rem' },
                letterSpacing: '-0.01em',
                color: NAVY,
                lineHeight: 1.35,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                '&:hover': { color: TEAL_DARK },
                '&:focus-visible': { outline: `2px solid ${TEAL}`, outlineOffset: 2, borderRadius: '3px' },
                [compactDesktop]: { fontSize: '0.83rem' },
              }}
            >
              {user.fullName}
            </Typography>
            {isSelf && (
              <Box component="span" sx={{ ...youChipSx, flexShrink: 0 }}>
                YOU
              </Box>
            )}
          </Box>
          <Typography
            title={user.email}
            sx={{
              display: 'block',
              fontFamily: FONT,
              fontSize: { xs: '0.735rem', lg: '0.755rem' },
              color: MUTED,
              mt: '1px',
              lineHeight: 1.45,
              overflow: 'hidden',
              textOverflow: clampEmail ? 'ellipsis' : 'visible',
              whiteSpace: clampEmail ? 'nowrap' : 'normal',
              wordBreak: clampEmail ? 'normal' : 'break-word',
              [compactDesktop]: { fontSize: '0.71rem' },
            }}
          >
            {user.email}
          </Typography>
        </Box>
      </Box>
    );
  };

  const renderRoleCell = (user: UserPublic) => (
    <Box component="span" sx={{ display: 'inline-flex', flexDirection: 'column', minWidth: 0 }}>
      <Typography
        component="span"
        sx={{
          fontFamily: FONT,
          fontWeight: 500,
          fontSize: { lg: '0.81rem' },
          color: '#1E293B',
          lineHeight: 1.45,
          whiteSpace: 'nowrap',
          [compactDesktop]: { fontSize: '0.755rem' },
        }}
      >
        {ROLE_META[user.role].label}
      </Typography>
      {user.role === 'doctor' && user.doctorCode && (
        <Typography
          component="span"
          title={user.doctorName ? `Linked to ${user.doctorName} (${user.doctorCode})` : undefined}
          sx={{ fontSize: '0.68rem', color: MUTED, lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', mt: '1px' }}
        >
          {user.doctorCode}
        </Typography>
      )}
    </Box>
  );

  const renderLastActive = (user: UserPublic, labelStyle = false) => {
    const label = formatLastActive(user.lastLoginAt);
    return (
      <Typography
        component="span"
        title={user.lastLoginAt ? formatDateTime(user.lastLoginAt) : 'No sign-in recorded'}
        sx={{
          fontFamily: FONT,
          fontSize: labelStyle ? '0.79rem' : { lg: '0.805rem' },
          fontWeight: 500,
          color: label === 'Never' ? MUTED : '#1E293B',
          lineHeight: 1.45,
          whiteSpace: 'nowrap',
          [compactDesktop]: { fontSize: '0.755rem' },
        }}
      >
        {label}
      </Typography>
    );
  };

  const directoryCountLabel = query.isLoading
    ? 'Loading…'
    : meta
      ? `${meta.total} account${meta.total === 1 ? '' : 's'}`
      : '—';

  const kpiValues = {
    total: kpiLoading ? '' : hasCounts ? totalAccounts : '—',
    active: kpiLoading ? '' : hasCounts ? counts.active : '—',
    pending: kpiLoading ? '' : hasCounts ? counts.pending : '—',
  };

  const actionMenuItems: ReactNode[] = [];
  if (actionMenu) {
    const menuUser = actionMenu.user;
    const menuSelf = currentUser?.id === menuUser.id;
    actionMenuItems.push(
      <MenuItem
        key="view"
        onClick={() => {
          const target = menuUser;
          closeActionMenu();
          setDetailUser(target);
        }}
        sx={menuItemSx}
      >
        <Eye size={15} /> View account
      </MenuItem>,
      <MenuItem
        key="edit"
        onClick={() => {
          const target = menuUser;
          closeActionMenu();
          setEditTarget(target);
        }}
        sx={menuItemSx}
      >
        <Pencil size={15} /> Edit account
      </MenuItem>,
    );
    if (menuUser.status === 'pending') {
      actionMenuItems.push(
        <Divider key="divider" sx={{ my: '4px', borderColor: '#EDF2F7' }} />,
        <MenuItem key="approve" onClick={() => openAction(menuUser, 'approve')} sx={{ ...menuItemSx, '& svg': { color: TEAL } }}>
          <Check size={15} /> Approve account
        </MenuItem>,
        <MenuItem key="reject" onClick={() => openAction(menuUser, 'reject')} sx={menuDangerSx}>
          <X size={15} /> Reject registration
        </MenuItem>,
      );
    } else if (menuUser.status === 'active') {
      actionMenuItems.push(<Divider key="security-divider" sx={{ my: '4px', borderColor: '#EDF2F7' }} />);
      if (!menuSelf) {
        actionMenuItems.push(
          <MenuItem
            key="reset-password"
            onClick={() => {
              const target = menuUser;
              closeActionMenu();
              setSecurityTarget({ user: target, action: 'reset-password' });
            }}
            sx={menuItemSx}
          >
            <KeyRound size={15} /> Reset password
          </MenuItem>,
        );
        if (menuUser.mfaEnabled) {
          actionMenuItems.push(
            <MenuItem
              key="reset-mfa"
              onClick={() => {
                const target = menuUser;
                closeActionMenu();
                setSecurityTarget({ user: target, action: 'reset-mfa' });
              }}
              sx={menuItemSx}
            >
              <RefreshCw size={15} /> Reset MFA
            </MenuItem>,
          );
        }
        if (!emailRecoveryEnabled) {
          actionMenuItems.push(
            <MenuItem
              key="change-email"
              onClick={() => {
                const target = menuUser;
                closeActionMenu();
                setSecurityTarget({ user: target, action: 'change-email' });
              }}
              sx={menuItemSx}
            >
              <Mail size={15} /> Change email
            </MenuItem>,
          );
        }
        actionMenuItems.push(
          <MenuItem
            key="revoke-sessions"
            onClick={() => {
              const target = menuUser;
              closeActionMenu();
              setSecurityTarget({ user: target, action: 'revoke-sessions' });
            }}
            sx={menuItemSx}
          >
            <LogOut size={15} /> Revoke sessions
          </MenuItem>,
        );
      }
      actionMenuItems.push(
        <Divider key="divider" sx={{ my: '4px', borderColor: '#EDF2F7' }} />,
        <MenuItem
          key="block"
          disabled={menuSelf}
          onClick={() => openAction(menuUser, 'block')}
          sx={{ ...menuDangerSx, '&.Mui-disabled': { opacity: 0.62 } }}
        >
          <Ban size={15} />
          <Box component="span" sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.3 }}>
            Block account
            {menuSelf && (
              <Box component="span" sx={{ fontSize: '0.66rem', fontWeight: 500, color: '#8A99AC', mt: '1px' }}>
                You cannot block your own account
              </Box>
            )}
          </Box>
        </MenuItem>,
      );
    } else if (menuUser.status === 'blocked') {
      actionMenuItems.push(
        <Divider key="divider" sx={{ my: '4px', borderColor: '#EDF2F7' }} />,
        <MenuItem key="unblock" onClick={() => openAction(menuUser, 'unblock')} sx={{ ...menuItemSx, '& svg': { color: TEAL } }}>
          <RotateCcw size={15} /> Unblock account
        </MenuItem>,
      );
    }
  }

  return (
    <Box className="page-enter">
      {/* Page heading */}
      <Box
        component="header"
        sx={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '14px 24px',
          flexWrap: 'wrap',
          mb: { xs: '16px', sm: '20px' },
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            component="h1"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.85rem', md: '2.15rem' },
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              color: NAVY,
            }}
          >
            Staff &amp; access
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.93rem' }, mt: '7px', lineHeight: 1.5 }}>
            Manage staff accounts, roles and system access.
          </Typography>
        </Box>
        <Button variant="contained" disableElevation startIcon={<Plus size={18} />} onClick={() => setAddOpen(true)} sx={addButtonSx}>
          Add staff
        </Button>
      </Box>

      {/* KPI cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '14px', sm: '16px' },
        }}
      >
        <AccountKpi label="Total accounts" value={kpiValues.total} icon={<Users strokeWidth={1.8} />} loading={kpiLoading} />
        <AccountKpi label="Active accounts" value={kpiValues.active} icon={<Check strokeWidth={2.1} />} loading={kpiLoading} />
        <AccountKpi label="Pending access" value={kpiValues.pending} icon={<Clock strokeWidth={1.9} />} tone="amber" loading={kpiLoading} />
      </Box>

      {/* Directory card */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box sx={{ px: { xs: '16px', sm: '22px', lg: '24px' }, pt: '2px', borderBottom: '1px solid #E7EDF4' }}>
          <Tabs
            value={tab}
            onChange={handleTabChange}
            aria-label="Staff and access sections"
            sx={{
              minHeight: 52,
              '& .MuiTabs-indicator': { backgroundColor: TEAL, height: 2.5, borderRadius: 2 },
              '& .MuiTab-root': {
                textTransform: 'none',
                fontFamily: FONT,
                fontWeight: 700,
                fontSize: { xs: '0.84rem', sm: '0.89rem' },
                color: '#586B80',
                minHeight: 52,
                minWidth: 0,
                px: { xs: '2px', sm: '3px' },
                mr: { xs: '20px', sm: '28px' },
                '&.Mui-selected': { color: NAVY },
                '&:hover': { color: NAVY },
              },
            }}
          >
            <Tab value="accounts" label="Staff accounts" />
            <Tab value="roles" label="Roles & permissions" />
          </Tabs>
        </Box>

        {tab === 'roles' ? (
          <RolesPanel
            roleTotals={rolesQuery.data ?? null}
            loading={rolesQuery.isLoading}
            onViewRole={showRoleAccounts}
          />
        ) : (
          <>
            {/* Toolbar */}
            <Box
              sx={{
                px: { xs: '16px', sm: '22px', lg: '24px' },
                py: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: { xs: '8px', sm: '10px' },
                flexWrap: 'wrap',
              }}
            >
              <TextField
                value={searchInput}
                onChange={(event) => handleSearchChange(event.target.value)}
                placeholder="Search name or email"
                sx={{ ...toolbarFieldSx, width: { xs: '100%', sm: 300, lg: 420 }, [compactDesktop]: { width: 300 } }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={15} />
                    </InputAdornment>
                  ),
                  endAdornment: searchInput ? (
                    <InputAdornment position="end">
                      <IconButton size="small" aria-label="Clear search" onClick={() => handleSearchChange('')} sx={{ p: '2px', mr: '-2px' }}>
                        <X size={14} />
                      </IconButton>
                    </InputAdornment>
                  ) : undefined,
                }}
                inputProps={{ 'aria-label': 'Search staff accounts' }}
              />

              <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 136, sm: 148 }, flexShrink: 0 }}>
                <Select
                  displayEmpty
                  value={roleFilter}
                  onChange={handleRoleChange}
                  inputProps={{ 'aria-label': 'Filter by role' }}
                  MenuProps={{ PaperProps: { sx: menuPaperSx } }}
                >
                  <MenuItem value="" sx={{ fontSize: '0.81rem' }}>All roles</MenuItem>
                  <MenuItem value="admin" sx={{ fontSize: '0.81rem' }}>Administrator</MenuItem>
                  <MenuItem value="doctor" sx={{ fontSize: '0.81rem' }}>Doctor</MenuItem>
                  <MenuItem value="staff" sx={{ fontSize: '0.81rem' }}>Hospital staff</MenuItem>
                </Select>
              </FormControl>

              <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 148, sm: 158 }, flexShrink: 0 }}>
                <Select
                  displayEmpty
                  value={statusFilter}
                  onChange={handleStatusChange}
                  inputProps={{ 'aria-label': 'Filter by account status' }}
                  MenuProps={{ PaperProps: { sx: menuPaperSx } }}
                >
                  <MenuItem value="" sx={{ fontSize: '0.81rem' }}>All statuses</MenuItem>
                  <MenuItem value="active" sx={{ fontSize: '0.81rem' }}>Active</MenuItem>
                  <MenuItem value="pending" sx={{ fontSize: '0.81rem' }}>Pending</MenuItem>
                  <MenuItem value="blocked" sx={{ fontSize: '0.81rem' }}>Blocked</MenuItem>
                  <MenuItem value="rejected" sx={{ fontSize: '0.81rem' }}>Rejected</MenuItem>
                </Select>
              </FormControl>

              {hasFilters && (
                <Button
                  size="small"
                  color="inherit"
                  startIcon={<RotateCcw size={13} />}
                  onClick={resetFilters}
                  sx={{
                    minHeight: 32,
                    px: '8px',
                    color: '#51657B',
                    fontWeight: 700,
                    fontSize: '0.76rem',
                    '&:hover': { color: TEAL_DARK, backgroundColor: '#F1FAF8' },
                  }}
                >
                  Reset
                </Button>
              )}

              <Typography
                aria-live="polite"
                sx={{
                  fontFamily: FONT,
                  color: '#4E6379',
                  fontSize: '0.80rem',
                  fontWeight: 500,
                  whiteSpace: 'nowrap',
                  ml: 'auto',
                }}
              >
                {directoryCountLabel}
              </Typography>
            </Box>

            {query.isError ? (
              <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
                <ErrorState
                  title="Accounts could not be loaded"
                  message={getErrorMessage(query.error)}
                  onRetry={() => query.refetch()}
                />
              </Box>
            ) : (
              <>
                {query.isLoading ? (
                  <>
                    <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: `1px solid ${BORDER}` }}>
                      <TableContainer>
                        <Table aria-label="Staff accounts" sx={{ tableLayout: 'fixed' }}>
                          <TableHead>
                            <TableRow>
                              <TableCell sx={{ ...headerCellSx, width: '37%' }}>Staff member</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '16%' }}>Role</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '14%' }}>Status</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '19%' }}>Last active</TableCell>
                              <TableCell align="right" sx={{ ...headerCellSx, width: '14%', pr: '18px', [compactDesktop]: { pr: '12px' } }}>
                                Actions
                              </TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            <TableSkeletonRows rows={6} columns={5} />
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </Box>
                    <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: `1px solid ${BORDER}` }} aria-label="Loading staff accounts" role="status">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Box
                          key={index}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px',
                            px: { xs: '16px', sm: '22px' },
                            py: '13px',
                            borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
                          }}
                        >
                          <Skeleton variant="circular" width={38} height={38} />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Skeleton variant="rounded" width="34%" height={16} sx={{ borderRadius: '5px' }} />
                            <Skeleton variant="rounded" width="58%" height={12} sx={{ mt: '6px', borderRadius: '4px' }} />
                          </Box>
                          <Skeleton variant="rounded" width={64} height={24} sx={{ borderRadius: '6px' }} />
                        </Box>
                      ))}
                    </Box>
                  </>
                ) : accounts.length === 0 ? (
                  <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
                    <EmptyState
                      icon={hasFilters ? Search : Users}
                      title={hasFilters ? 'No staff accounts match these filters' : 'No staff accounts yet'}
                      description={
                        hasFilters
                          ? 'Try a different name, email, role or account status.'
                          : 'Add the first staff account to grant access to Medora HMS.'
                      }
                      action={
                        hasFilters ? (
                          <Button variant="outlined" startIcon={<X size={15} />} onClick={resetFilters}>
                            Clear filters
                          </Button>
                        ) : (
                          <Button variant="contained" disableElevation startIcon={<Plus size={16} />} onClick={() => setAddOpen(true)} sx={{ ...addButtonSx, height: 40 }}>
                            Add staff
                          </Button>
                        )
                      }
                    />
                  </Box>
                ) : (
                  <>
                    {/* Desktop table */}
                    <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: `1px solid ${BORDER}` }}>
                      <TableContainer>
                        <Table aria-label="Staff accounts" sx={{ tableLayout: 'fixed' }}>
                          <TableHead>
                            <TableRow>
                              <TableCell sx={{ ...headerCellSx, width: '37%' }}>Staff member</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '16%' }}>Role</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '14%' }}>Status</TableCell>
                              <TableCell sx={{ ...headerCellSx, width: '19%' }}>Last active</TableCell>
                              <TableCell align="right" sx={{ ...headerCellSx, width: '14%', pr: '18px', [compactDesktop]: { pr: '12px' } }}>
                                Actions
                              </TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {accounts.map((user) => (
                              <TableRow
                                key={user.id}
                                hover
                                sx={{
                                  '&:hover': { backgroundColor: '#FAFCFE' },
                                  '&:last-of-type td': { borderBottom: 'none' },
                                }}
                              >
                                <TableCell sx={{ ...bodyCellSx, pl: { lg: '24px' }, [compactDesktop]: { pl: '16px' } }}>
                                  {renderStaffIdentity(user, 38)}
                                </TableCell>
                                <TableCell sx={bodyCellSx}>{renderRoleCell(user)}</TableCell>
                                <TableCell sx={bodyCellSx}>
                                  <AccountStatusBadge status={user.status} />
                                </TableCell>
                                <TableCell sx={bodyCellSx}>{renderLastActive(user)}</TableCell>
                                <TableCell align="right" sx={{ ...bodyCellSx, pr: '16px', whiteSpace: 'nowrap', [compactDesktop]: { pr: '10px' } }}>
                                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>{renderRowActions(user)}</Box>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </Box>

                    {/* Tablet / mobile cards */}
                    <Box
                      component="ul"
                      sx={{ display: { xs: 'block', lg: 'none' }, listStyle: 'none', m: 0, p: 0, borderTop: `1px solid ${BORDER}` }}
                    >
                      {accounts.map((user, index) => (
                        <Box
                          component="li"
                          key={user.id}
                          aria-label={user.fullName}
                          sx={{
                            px: { xs: '16px', sm: '22px' },
                            py: { xs: '14px', sm: '16px' },
                            borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
                            transition: 'background-color 130ms ease',
                            '&:hover': { backgroundColor: '#FAFCFE' },
                          }}
                        >
                          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                            <Box sx={{ flex: 1, minWidth: 0 }}>{renderStaffIdentity(user, 38)}</Box>
                            <Box sx={{ pt: '2px', flexShrink: 0 }}>
                              <AccountStatusBadge status={user.status} />
                            </Box>
                          </Box>

                          <Box
                            sx={{
                              mt: '10px',
                              ml: { xs: 0, sm: '49px' },
                              display: 'grid',
                              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                              gap: '8px',
                              px: '2px',
                              py: '9px',
                              borderTop: '1px dashed #E6EDF4',
                              borderBottom: '1px dashed #E6EDF4',
                            }}
                          >
                            <Box sx={{ minWidth: 0 }}>
                              <MetaLabel>Role</MetaLabel>
                              <Box sx={{ mt: '2px' }}>{renderRoleCell(user)}</Box>
                            </Box>
                            <Box sx={{ minWidth: 0 }}>
                              <MetaLabel>Last active</MetaLabel>
                              <Box sx={{ mt: '1px' }}>{renderLastActive(user, true)}</Box>
                            </Box>
                          </Box>

                          <Box sx={{ mt: '6px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                            {renderRowActions(user)}
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  </>
                )}

                {/* Footer */}
                {meta && meta.total > 0 && (
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px 16px',
                      flexWrap: 'wrap',
                      px: { xs: '16px', sm: '22px', lg: '24px' },
                      py: '10px',
                      borderTop: '1px solid #EDF2F7',
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: '8px', sm: '14px' }, flexWrap: 'wrap' }}>
                      <Typography sx={{ color: MUTED, fontSize: '0.785rem' }} aria-live="polite">
                        <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                          {rangeStart}–{rangeEnd}
                        </Box>{' '}
                        of{' '}
                        <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                          {meta.total}
                        </Box>{' '}
                        account{meta.total === 1 ? '' : 's'}
                      </Typography>
                      <FormControl size="small" sx={{ flexDirection: 'row', alignItems: 'center', gap: '6px' }}>
                        <Select
                          value={limit}
                          onChange={(event) => {
                            setLimit(Number(event.target.value));
                            setPage(0);
                          }}
                          inputProps={{ 'aria-label': 'Rows per page' }}
                          MenuProps={{ PaperProps: { sx: { ...menuPaperSx, minWidth: 90 } } }}
                          sx={rowsPerPageSx}
                        >
                          {ROWS_PER_PAGE_OPTIONS.map((option) => (
                            <MenuItem key={option} value={option} sx={{ fontSize: '0.78rem', minHeight: 32 }}>
                              {option}
                            </MenuItem>
                          ))}
                        </Select>
                        <Typography component="span" sx={{ fontSize: '0.74rem', color: MUTED, whiteSpace: 'nowrap' }}>
                          per page
                        </Typography>
                      </FormControl>
                    </Box>
                    <PageNumbers current={safePage} totalPages={totalPages} onSelect={setPage} />
                  </Box>
                )}
              </>
            )}
          </>
        )}
      </Card>

      {/* Row action menu */}
      <Menu
        anchorEl={actionMenu?.anchorEl ?? null}
        open={Boolean(actionMenu)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        MenuListProps={{ 'aria-label': actionMenu ? `Actions for ${actionMenu.user.fullName}` : 'Staff account actions' }}
        PaperProps={{ sx: menuPaperSx }}
      >
        {actionMenuItems}
      </Menu>

      {/* Account detail drawer */}
      <SideDrawer
        open={Boolean(detailUser)}
        title={detailUser?.fullName ?? 'Account details'}
        subtitle={detailUser?.email}
        onClose={() => setDetailUser(null)}
        width={540}
        footer={
          detailUser ? (
            <>
              <Button
                variant="outlined"
                startIcon={<Pencil size={15} />}
                onClick={() => setEditTarget(detailUser)}
                sx={{ mr: 'auto', fontWeight: 600 }}
              >
                Edit account
              </Button>
              {detailUser.status === 'pending' && (
                <>
                  <Button
                    color="error"
                    variant="outlined"
                    startIcon={<X size={15} />}
                    onClick={() => setActionTarget({ user: detailUser, action: 'reject' })}
                  >
                    Reject registration
                  </Button>
                  <Button
                    variant="contained"
                    disableElevation
                    startIcon={<Check size={15} />}
                    onClick={() => setActionTarget({ user: detailUser, action: 'approve' })}
                  >
                    Approve account
                  </Button>
                </>
              )}
              {detailUser.status === 'active' && (
                <Tooltip title={detailSelf ? 'You cannot block your own account' : ''} arrow>
                  <span>
                    <Button
                      color="error"
                      variant="outlined"
                      startIcon={<Ban size={15} />}
                      disabled={detailSelf}
                      onClick={() => setActionTarget({ user: detailUser, action: 'block' })}
                    >
                      Block account
                    </Button>
                  </span>
                </Tooltip>
              )}
              {detailUser.status === 'blocked' && (
                <Button
                  variant="contained"
                  disableElevation
                  startIcon={<RotateCcw size={15} />}
                  onClick={() => setActionTarget({ user: detailUser, action: 'unblock' })}
                >
                  Unblock account
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {detailUser &&
          (() => {
            const roleMeta = ROLE_META[detailUser.role];
            const note = securityNote(detailUser, detailSelf);
            return (
              <>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    p: '12px 14px',
                    border: `1px solid ${BORDER}`,
                    borderRadius: '12px',
                    backgroundColor: '#F8FAFC',
                    mb: '16px',
                  }}
                >
                  <ProfileAvatar fullName={detailUser.fullName} photoPath={detailUser.photoPath} kind="user" entityId={detailUser.id} size={44} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.84rem', color: NAVY, lineHeight: 1.35 }}>{roleMeta.label}</Typography>
                    <Typography sx={{ fontSize: '0.73rem', color: MUTED, mt: '2px', lineHeight: 1.45 }}>{roleMeta.summary}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                    <AccountStatusBadge status={detailUser.status} />
                    {detailSelf && (
                      <Box component="span" sx={youChipSx}>
                        This is you
                      </Box>
                    )}
                  </Box>
                </Box>

                <MetaLabel>Account details</MetaLabel>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: '16px 18px', mt: '10px' }}>
                  <DetailItem label="Role">{roleMeta.label}</DetailItem>
                  <DetailItem label="Account status">{STATUS_BADGE[detailUser.status].label}</DetailItem>
                  <DetailItem label="Last active">
                    <Box component="span" sx={{ fontWeight: 600, color: '#1E293B' }}>
                      {formatLastActive(detailUser.lastLoginAt)}
                    </Box>
                    <Box component="span" sx={{ display: 'block', fontSize: '0.72rem', color: MUTED, fontWeight: 400, mt: '2px' }}>
                      {detailUser.lastLoginAt ? formatDateTime(detailUser.lastLoginAt) : 'No sign-in recorded'}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Account created">{formatDateTime(detailUser.createdAt)}</DetailItem>
                  <DetailItem label="Approval">
                    {detailUser.approvedAt
                      ? formatDateTime(detailUser.approvedAt)
                      : detailUser.status === 'pending'
                        ? 'Awaiting administrator review'
                        : detailUser.status === 'rejected'
                          ? 'Not approved'
                          : 'Not recorded'}
                  </DetailItem>
                  {detailUser.doctorId && (
                    <DetailItem label="Linked doctor">
                      <Box
                        component={RouterLink}
                        to={`/doctors/${detailUser.doctorId}`}
                        sx={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: TEAL_DARK, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                      >
                        <Stethoscope size={14} /> {detailUser.doctorName ?? 'Clinical record'}
                        {detailUser.doctorCode ? ` · ${detailUser.doctorCode}` : ''}
                      </Box>
                    </DetailItem>
                  )}
                  <DetailItem label="Access scope">{roleMeta.scope}</DetailItem>
                </Box>

                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    mt: '18px',
                    p: '12px 13px',
                    borderRadius: '10px',
                    border: `1px solid ${BORDER}`,
                    backgroundColor: '#F8FAFC',
                  }}
                >
                  <Box aria-hidden sx={{ width: 28, height: 28, borderRadius: '7px', backgroundColor: '#E6F7F1', color: TEAL, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <LockKeyhole size={15} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.77rem', color: NAVY, lineHeight: 1.4 }}>{note.title}</Typography>
                    <Typography sx={{ fontSize: '0.76rem', color: MUTED, lineHeight: 1.55, mt: '2px' }}>{note.body}</Typography>
                  </Box>
                </Box>
              </>
            );
          })()}
      </SideDrawer>

      <AddAccountDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onTemporaryPassword={(info) => setTempCredentials(info)}
      />
      <EditAccountDialog
        user={editTarget}
        onClose={() => setEditTarget(null)}
        onSaved={(updated) => setDetailUser((current) => (current && current.id === updated.id ? updated : current))}
      />
      <TemporaryPasswordDialog info={tempCredentials} onClose={() => setTempCredentials(null)} />
      <AccountSecurityDialog target={securityTarget} onClose={() => setSecurityTarget(null)} onTemporaryPassword={(info) => setTempCredentials(info)} />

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
