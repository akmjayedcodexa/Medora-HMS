import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Box,
  Button,
  Card,
  FormControl,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  type SelectChangeEvent,
} from '@mui/material';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Lock,
  ScrollText,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DetailItem, MetaLabel } from '../../components/common/DetailItem';
import { SideDrawer } from '../../components/common/SideDrawer';
import { ProfileAvatar } from '../../components/common/ProfileAvatar';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { activityApi, usersApi } from '../../services/auth';
import type { ActivityLog } from '../../types';
import { addDaysISO, formatDate, formatDateTime, titleCase, todayISO } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';

type RangePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
type BadgeTone = 'success' | 'info' | 'warning' | 'error' | 'neutral';

const ROWS_PER_PAGE_OPTIONS = [8, 15, 30, 50];

/* ------------------------------------------------------------------ */
/* Audit log design tokens — shared with the redesigned Medora HMS     */
/* operational pages (navy + medical teal, 14px cards, Manrope).       */
/* ------------------------------------------------------------------ */
const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const TEAL = '#0E9388';
const TEAL_DARK = '#0B7A70';
const BLUE = '#1A7FD4';
const RED = '#C0392B';
const MUTED = '#64748B';
const BORDER = '#E2EAF1';
const CARD_SHADOW = '0 1px 2px rgba(16, 38, 60, 0.03), 0 10px 26px rgba(16, 38, 60, 0.045)';
const compactDesktop = '@media (min-width: 1200px) and (max-width: 1379px)';

const cardSx = {
  borderRadius: '14px',
  border: `1px solid ${BORDER}`,
  backgroundColor: '#FFFFFF',
  boxShadow: CARD_SHADOW,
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

const dateFieldSx = {
  width: { xs: 'calc(50% - 4px)', sm: 148 },
  flexShrink: 0,
  '& .MuiInputBase-root': {
    height: 38,
    borderRadius: '8px',
    backgroundColor: '#FFFFFF',
    fontSize: '0.76rem',
    fontWeight: 500,
    color: NAVY,
    '& fieldset': { borderColor: '#D6E1EA' },
    '&:hover fieldset': { borderColor: '#B7C9D8' },
    '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(14, 147, 136, 0.12)' },
    '&.Mui-focused fieldset': { borderColor: TEAL, borderWidth: '1px' },
  },
  '& .MuiInputBase-input': { py: 0, px: '10px', height: 36, boxSizing: 'border-box' },
  '& .MuiInputLabel-root': { fontSize: '0.72rem', color: '#6B7C90', backgroundColor: '#FFFFFF', px: '4px', ml: '6px', '&.Mui-focused': { color: TEAL_DARK } },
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
  minWidth: 190,
  borderRadius: '10px',
  border: `1px solid ${BORDER}`,
  boxShadow: '0 12px 32px rgba(16, 38, 60, 0.16)',
  py: '4px',
  '& .MuiList-root': { py: 0 },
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
  [compactDesktop]: { fontSize: '0.615rem', letterSpacing: '0.055em', px: '10px', py: '10px' },
} as const;

const bodyCellSx = {
  py: '10px',
  px: '14px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
  [compactDesktop]: { py: '8px', px: '10px' },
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

const RANGE_LABELS: Record<RangePreset, string> = {
  all: 'All dates',
  today: 'Today',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  custom: 'Custom range',
};

/* ------------------------------------------------------------------ */
/* Activity presentation metadata                                       */
/* ------------------------------------------------------------------ */
const ACTION_LABELS: Record<string, string> = {
  created: 'Created',
  registered: 'Registered',
  updated: 'Updated',
  deleted: 'Deleted',
  archived: 'Archived',
  restored: 'Restored',
  paid: 'Payment recorded',
  login: 'Sign in',
  logout: 'Sign out',
  no_show: 'No-show',
  status_changed: 'Status changed',
  availability_changed: 'Availability changed',
  scheduled: 'Scheduled',
  completed: 'Completed',
  cancelled: 'Cancelled',
  discharged: 'Discharged',
  approved: 'Approved',
  rejected: 'Rejected',
  blocked: 'Blocked',
  unblocked: 'Unblocked',
  password_changed: 'Password changed',
  photo_updated: 'Photo updated',
  photo_removed: 'Photo removed',
  role_changed: 'Role changed',
  finalized: 'Finalized',
  amended: 'Amended',
  access_denied: 'Access denied',
  doctor_created: 'Doctor account created',
};

const TONE_STYLES: Record<BadgeTone, { backgroundColor: string; color: string }> = {
  success: { backgroundColor: '#DDF7E5', color: '#177A3D' },
  info: { backgroundColor: '#E4F1FE', color: '#1D5FA8' },
  warning: { backgroundColor: '#FCEFD2', color: '#9A5B00' },
  error: { backgroundColor: '#FDE5E5', color: '#B42318' },
  neutral: { backgroundColor: '#EEF2F6', color: '#475569' },
};

const MODULE_LABELS: Record<string, string> = {
  user: 'Staff & access',
  invoice: 'Billing & invoices',
  appointment: 'Appointments',
  doctor: 'Doctors',
  admission: 'Admissions',
  auth: 'Authentication',
  patient: 'Patients',
  department: 'Departments',
  cabin: 'Cabins & beds',
  operation: 'Surgical operations',
  consultation: 'Consultation notes',
  profile: 'My profile',
};

function actionSuffix(action: string): string {
  const parts = action.split('.');
  return parts[parts.length - 1] ?? action;
}

function actionLabel(action: string): string {
  const suffix = actionSuffix(action);
  return ACTION_LABELS[suffix] ?? titleCase(suffix.replace(/_/g, ' '));
}

function actionTone(action: string): BadgeTone {
  const suffix = actionSuffix(action);
  if (['created', 'registered', 'paid', 'approved', 'completed', 'finalized', 'doctor_created'].includes(suffix)) return 'success';
  if (['updated', 'restored', 'unblocked', 'scheduled', 'status_changed', 'availability_changed', 'discharged', 'amended', 'photo_updated', 'role_changed'].includes(suffix)) return 'info';
  if (['archived', 'deleted', 'cancelled', 'no_show', 'photo_removed'].includes(suffix)) return 'warning';
  if (['blocked', 'rejected', 'access_denied'].includes(suffix)) return 'error';
  return 'neutral';
}

function moduleLabel(resourceType: string | null | undefined): string {
  if (!resourceType) return 'System';
  return MODULE_LABELS[resourceType] ?? titleCase(resourceType.replace(/_/g, ' '));
}

function actionScopeLabel(action: string): string {
  const prefix = action.split('.')[0] ?? action;
  return MODULE_LABELS[prefix] ?? titleCase(prefix.replace(/_/g, ' '));
}

function userRoleLabel(role: string | null | undefined): string {
  if (role === 'admin') return 'System administrator';
  if (role === 'doctor') return 'Doctor';
  if (role === 'staff') return 'Hospital staff';
  if (role) return titleCase(role);
  return 'Automated action';
}

function actorName(entry: ActivityLog): string {
  return entry.userName || 'System';
}

function isSecurityAction(action: string): boolean {
  return (
    action.startsWith('auth.') ||
    action.endsWith('.password_changed') ||
    action.endsWith('.blocked') ||
    action.endsWith('.unblocked') ||
    action.endsWith('.rejected')
  );
}

function eventDateTime(entry: ActivityLog): string {
  return formatDate(entry.createdAt, 'd MMM yyyy, HH:mm');
}

function eventDescription(entry: ActivityLog, action: string, resourceType: string): string {
  return `${action} · ${moduleLabel(resourceType)} · ${eventDateTime(entry)}`;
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
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }} role="navigation" aria-label="Audit log pagination">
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

function ActionBadge({ action }: { action: string }) {
  const tone = TONE_STYLES[actionTone(action)];
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: 24,
        px: '9px',
        borderRadius: '6px',
        backgroundColor: tone.backgroundColor,
        color: tone.color,
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: '0.72rem',
        lineHeight: 1,
        whiteSpace: 'nowrap',
        letterSpacing: '0.005em',
        [compactDesktop]: { fontSize: '0.665rem', px: '7px' },
      }}
    >
      {actionLabel(action)}
    </Box>
  );
}

function AuditKpi({
  label,
  value,
  icon,
  tone,
  loading,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone: 'mint' | 'blue' | 'red';
  loading?: boolean;
}) {
  const palette =
    tone === 'blue'
      ? { backgroundColor: '#E8F3FE', color: BLUE }
      : tone === 'red'
        ? { backgroundColor: '#FDECEA', color: RED }
        : { backgroundColor: '#E6F7F1', color: TEAL };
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
        minHeight: { xs: 84, lg: 104 },
        [compactDesktop]: { px: '16px', py: '14px', minHeight: 94, gap: '13px' },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: { xs: 46, sm: 50, lg: 56 },
          height: { xs: 46, sm: 50, lg: 56 },
          borderRadius: '12px',
          backgroundColor: palette.backgroundColor,
          color: palette.color,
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
            fontSize: { xs: '0.79rem', lg: '0.835rem' },
            fontWeight: 600,
            color: '#334155',
            lineHeight: 1.4,
            [compactDesktop]: { fontSize: '0.78rem' },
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

function ActorAvatar({ entry, size = 32 }: { entry: ActivityLog; size?: number }) {
  const system = !entry.userName || !entry.userId;
  return (
    <ProfileAvatar
      fullName={entry.userName || 'System'}
      photoPath={entry.userPhotoPath ?? null}
      kind={system ? undefined : 'user'}
      entityId={entry.userId}
      size={size}
      sx={system ? { backgroundColor: '#EEF2F6', color: '#475569' } : undefined}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function AuditLogsPage() {
  useDocumentTitle('Audit log');
  const today = todayISO();

  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [action, setAction] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [rangePreset, setRangePreset] = useState<RangePreset>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(8);
  const [detailEntry, setDetailEntry] = useState<ActivityLog | null>(null);

  const params = {
    search: search || undefined,
    action: action || undefined,
    resourceType: resourceType || undefined,
    from: from || undefined,
    to: to || undefined,
    page: page + 1,
    limit,
  };

  const query = useQuery({
    queryKey: ['activity-logs', params],
    queryFn: () => activityApi.list(params),
    placeholderData: keepPreviousData,
  });

  // Summary cards derived from existing admin-only endpoints and the audit trail itself.
  const statsQuery = useQuery({
    queryKey: ['activity-logs', 'summary', today],
    queryFn: async () => {
      const facetsRes = await activityApi.list({ page: 1, limit: 1 });
      const securityActions = facetsRes.meta.facets.actions.filter(isSecurityAction);
      const [todayRes, activeUsersRes, securityResults] = await Promise.all([
        activityApi.list({ from: today, to: today, page: 1, limit: 1 }),
        usersApi.list({ status: 'active', page: 1, limit: 1 }),
        Promise.all(securityActions.map((securityAction) => activityApi.list({ action: securityAction, page: 1, limit: 1 }))),
      ]);
      return {
        eventsToday: todayRes.meta.total,
        activeUsers: activeUsersRes.meta.total,
        securityEvents: securityResults.reduce((sum, result) => sum + result.meta.total, 0),
      };
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const logs = query.data?.data ?? [];
  const meta = query.data?.meta;
  const facets = meta?.facets ?? { actions: [], resourceTypes: [] };
  const hasFilters = Boolean(searchInput || action || resourceType || from || to);
  const stats = statsQuery.data;
  const statsLoading = statsQuery.isLoading && !stats;

  const totalPages = meta?.totalPages ?? 1;
  const safePage = Math.min(page, Math.max(0, totalPages - 1));

  useEffect(() => {
    if (meta && page > Math.max(0, meta.totalPages - 1)) {
      setPage(Math.max(0, meta.totalPages - 1));
    }
  }, [meta, page]);

  const rangeStart = meta && meta.total > 0 ? safePage * limit + 1 : 0;
  const rangeEnd = meta ? Math.min((safePage + 1) * limit, meta.total) : 0;

  const sortedActions = useMemo(() => {
    return [...facets.actions].sort((a, b) => {
      const labelCompare = actionLabel(a).localeCompare(actionLabel(b));
      return labelCompare !== 0 ? labelCompare : a.localeCompare(b);
    });
  }, [facets.actions]);

  const resetFilters = () => {
    setSearchInput('');
    setAction('');
    setResourceType('');
    setRangePreset('all');
    setFrom('');
    setTo('');
    setPage(0);
  };

  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    setPage(0);
  };
  const handleActionChange = (event: SelectChangeEvent) => {
    setAction(event.target.value);
    setPage(0);
  };
  const handleModuleChange = (event: SelectChangeEvent) => {
    setResourceType(event.target.value);
    setPage(0);
  };
  const handleRangeChange = (event: SelectChangeEvent) => {
    const next = event.target.value as RangePreset;
    setRangePreset(next);
    if (next === 'all') {
      setFrom('');
      setTo('');
    } else if (next === 'today') {
      setFrom(today);
      setTo(today);
    } else if (next === '7d') {
      setFrom(addDaysISO(today, -6));
      setTo(today);
    } else if (next === '30d') {
      setFrom(addDaysISO(today, -29));
      setTo(today);
    }
    setPage(0);
  };
  const handleFromChange = (value: string) => {
    setFrom(value);
    if (value && to && value > to) setTo('');
    setPage(0);
  };
  const handleToChange = (value: string) => {
    setTo(value);
    if (value && from && value < from) setFrom('');
    setPage(0);
  };

  const renderActor = (entry: ActivityLog, variant: 'table' | 'drawer' = 'table') => {
    const name = actorName(entry);
    const role = userRoleLabel(entry.userRole);
    const avatarSize = variant === 'drawer' ? 44 : 32;
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: variant === 'drawer' ? '11px' : '9px', minWidth: 0 }}>
        <ActorAvatar entry={entry} size={avatarSize} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            title={name}
            sx={{
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: variant === 'drawer' ? '0.9rem' : { lg: '0.84rem' },
              color: NAVY,
              lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              [compactDesktop]: { fontSize: '0.775rem' },
            }}
          >
            {name}
          </Typography>
          <Typography
            title={entry.userEmail && !entry.userRole ? entry.userEmail : role}
            sx={{
              fontFamily: FONT,
              fontSize: variant === 'drawer' ? '0.76rem' : { lg: '0.70rem' },
              fontWeight: 500,
              color: MUTED,
              lineHeight: 1.35,
              mt: '1px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              [compactDesktop]: { fontSize: '0.655rem' },
            }}
          >
            {entry.userRole ? role : entry.userEmail || 'Automated action'}
          </Typography>
        </Box>
      </Box>
    );
  };

  const renderDateTime = (entry: ActivityLog) => (
    <Typography
      component="span"
      title={formatDateTime(entry.createdAt, 'd MMM yyyy, HH:mm:ss')}
      sx={{
        display: 'block',
        fontFamily: FONT,
        fontWeight: 600,
        fontSize: { lg: '0.795rem' },
        color: '#1E293B',
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        fontVariantNumeric: 'tabular-nums',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        [compactDesktop]: { fontSize: '0.715rem' },
      }}
    >
      {eventDateTime(entry)}
    </Typography>
  );

  const renderModule = (entry: ActivityLog) => (
    <Typography
      component="span"
      title={entry.resourceType ? `${moduleLabel(entry.resourceType)} (${entry.resourceType})` : 'System'}
      sx={{
        display: 'block',
        fontFamily: FONT,
        fontWeight: 500,
        fontSize: { lg: '0.795rem' },
        color: '#1E293B',
        lineHeight: 1.4,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        [compactDesktop]: { fontSize: '0.725rem' },
      }}
    >
      {moduleLabel(entry.resourceType)}
    </Typography>
  );

  const renderDescription = (entry: ActivityLog) => (
    <Typography
      component="span"
      title={entry.description}
      sx={{
        display: 'block',
        fontFamily: FONT,
        fontWeight: 400,
        fontSize: { lg: '0.785rem' },
        color: '#334155',
        lineHeight: 1.5,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        [compactDesktop]: { fontSize: '0.725rem' },
      }}
    >
      {entry.description}
    </Typography>
  );

  const renderDetailsButton = (entry: ActivityLog) => (
    <Tooltip title="View details" arrow>
      <IconButton
        size="small"
        aria-label={`View details for ${actorName(entry)} (${actionLabel(entry.action)})`}
        onClick={() => setDetailEntry(entry)}
        sx={rowIconBtnSx}
      >
        <Eye size={20} />
      </IconButton>
    </Tooltip>
  );

  const renderTableHead = () => (
    <TableHead>
      <TableRow>
        <TableCell sx={{ ...headerCellSx, width: '17%', pl: { lg: '24px' }, [compactDesktop]: { pl: '16px' } }}>Date &amp; time</TableCell>
        <TableCell sx={{ ...headerCellSx, width: '21%' }}>User</TableCell>
        <TableCell sx={{ ...headerCellSx, width: '17%' }}>Action</TableCell>
        <TableCell sx={{ ...headerCellSx, width: '15%' }}>Module</TableCell>
        <TableCell sx={{ ...headerCellSx, width: '23%' }}>Description</TableCell>
        <TableCell align="right" sx={{ ...headerCellSx, width: '7%', pr: { lg: '20px' }, [compactDesktop]: { pr: '14px' } }}>
          Details
        </TableCell>
      </TableRow>
    </TableHead>
  );

  const renderSkeletonCards = (rows = 5) => (
    <Box aria-label="Loading audit entries" role="status">
      {Array.from({ length: rows }).map((_, index) => (
        <Box
          key={index}
          sx={{
            px: { xs: '16px', sm: '22px' },
            py: '14px',
            borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <Skeleton variant="circular" width={32} height={32} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="rounded" width="36%" height={15} sx={{ borderRadius: '5px' }} />
              <Skeleton variant="rounded" width="52%" height={12} sx={{ mt: '5px', borderRadius: '4px' }} />
            </Box>
            <Skeleton variant="rounded" width={74} height={24} sx={{ borderRadius: '6px' }} />
          </Box>
          <Skeleton variant="rounded" width="88%" height={13} sx={{ mt: '10px', borderRadius: '4px' }} />
        </Box>
      ))}
    </Box>
  );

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
            Audit log
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.93rem' }, mt: '7px', lineHeight: 1.5 }}>
            Review system activity and changes across Medora HMS.
          </Typography>
        </Box>
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '7px',
            height: 38,
            px: '13px',
            borderRadius: '9px',
            border: `1px solid ${BORDER}`,
            backgroundColor: '#FFFFFF',
            color: '#4E6379',
            fontFamily: FONT,
            fontSize: '0.755rem',
            fontWeight: 700,
            whiteSpace: 'nowrap',
            boxShadow: '0 1px 2px rgba(16, 38, 60, 0.03)',
          }}
        >
          <Lock size={14} />
          Read-only · Admin only
        </Box>
      </Box>

      {/* Summary cards */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
          gap: { xs: '10px', sm: '14px', lg: '18px' },
          mb: { xs: '14px', sm: '16px' },
        }}
      >
        <AuditKpi
          label="Events today"
          value={statsLoading ? '' : stats ? stats.eventsToday : '—'}
          icon={<CalendarDays strokeWidth={1.85} />}
          tone="mint"
          loading={statsLoading}
        />
        <AuditKpi
          label="Active users"
          value={statsLoading ? '' : stats ? stats.activeUsers : '—'}
          icon={<Users strokeWidth={1.85} />}
          tone="blue"
          loading={statsLoading}
        />
        <AuditKpi
          label="Security events"
          value={statsLoading ? '' : stats ? stats.securityEvents : '—'}
          icon={<ShieldAlert strokeWidth={1.85} />}
          tone="red"
          loading={statsLoading}
        />
      </Box>

      {/* Activity history */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box
          sx={{
            px: { xs: '16px', sm: '22px', lg: '24px' },
            pt: { xs: '15px', sm: '17px' },
            pb: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <Typography
            component="h2"
            sx={{
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '1.18rem', lg: '1.34rem' },
              letterSpacing: '-0.025em',
              color: NAVY,
              lineHeight: 1.25,
            }}
          >
            Activity history
          </Typography>
        </Box>

        {/* Filters */}
        <Box
          sx={{
            px: { xs: '16px', sm: '22px', lg: '24px' },
            pb: '12px',
            display: 'flex',
            alignItems: 'center',
            gap: { xs: '8px', sm: '10px' },
            flexWrap: 'wrap',
          }}
        >
          <TextField
            value={searchInput}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Search activity or user"
            sx={{ ...toolbarFieldSx, width: { xs: '100%', sm: 260, lg: 300 }, [compactDesktop]: { width: 250 } }}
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
            inputProps={{ 'aria-label': 'Search audit activity' }}
          />

          <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 'calc(50% - 4px)', sm: 150 }, flexShrink: 0, [compactDesktop]: { width: 140 } }}>
            <Select
              displayEmpty
              value={resourceType}
              onChange={handleModuleChange}
              renderValue={(value) => (value ? moduleLabel(String(value)) : 'All modules')}
              inputProps={{ 'aria-label': 'Filter by module' }}
              MenuProps={{ PaperProps: { sx: menuPaperSx } }}
            >
              <MenuItem value="" sx={{ fontSize: '0.81rem' }}>All modules</MenuItem>
              {facets.resourceTypes.map((option) => (
                <MenuItem key={option} value={option} sx={{ fontSize: '0.81rem' }}>
                  {moduleLabel(option)}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 'calc(50% - 4px)', sm: 184 }, flexShrink: 0, [compactDesktop]: { width: 170 } }}>
            <Select
              displayEmpty
              value={action}
              onChange={handleActionChange}
              renderValue={(value) => (value ? actionLabel(String(value)) : 'All actions')}
              inputProps={{ 'aria-label': 'Filter by action' }}
              MenuProps={{ PaperProps: { sx: { ...menuPaperSx, minWidth: 248 } } }}
            >
              <MenuItem value="" sx={{ fontSize: '0.81rem' }}>All actions</MenuItem>
              {sortedActions.map((option) => (
                <MenuItem
                  key={option}
                  value={option}
                  sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '14px', minHeight: 34, fontSize: '0.80rem' }}
                >
                  <Box component="span" sx={{ fontWeight: 600, color: '#334155' }}>
                    {actionLabel(option)}
                  </Box>
                  <Box component="span" sx={{ fontSize: '0.68rem', fontWeight: 500, color: '#7B8DA1', whiteSpace: 'nowrap' }}>
                    {actionScopeLabel(option)}
                  </Box>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 148, sm: 164 }, flexShrink: 0 }}>
            <Select
              value={rangePreset}
              onChange={handleRangeChange}
              renderValue={(value) => (
                <Box component="span" sx={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                  <CalendarDays size={15} style={{ color: '#475569', flexShrink: 0 }} />
                  <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {RANGE_LABELS[value as RangePreset]}
                  </Box>
                </Box>
              )}
              inputProps={{ 'aria-label': 'Filter by date range' }}
              MenuProps={{ PaperProps: { sx: { ...menuPaperSx, minWidth: 176 } } }}
            >
              {(['all', 'today', '7d', '30d', 'custom'] as RangePreset[]).map((option) => (
                <MenuItem key={option} value={option} sx={{ fontSize: '0.81rem' }}>
                  {RANGE_LABELS[option]}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Button
            size="small"
            onClick={resetFilters}
            aria-label="Clear filters"
            sx={{
              ml: 'auto',
              minHeight: 32,
              px: '8px',
              color: '#3E5369',
              fontWeight: 700,
              fontSize: '0.775rem',
              whiteSpace: 'nowrap',
              '&:hover': { color: TEAL_DARK, backgroundColor: '#F1FAF8' },
            }}
          >
            Clear filters
          </Button>

          {rangePreset === 'custom' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%' }}>
              <TextField
                type="date"
                label="From date"
                value={from}
                onChange={(event) => handleFromChange(event.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ max: to || undefined, 'aria-label': 'From date' }}
                sx={dateFieldSx}
              />
              <TextField
                type="date"
                label="To date"
                value={to}
                onChange={(event) => handleToChange(event.target.value)}
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: from || undefined, 'aria-label': 'To date' }}
                sx={dateFieldSx}
              />
            </Box>
          )}
        </Box>

        {query.isError ? (
          <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
            <ErrorState
              title="Audit trail could not be loaded"
              message={getErrorMessage(query.error)}
              onRetry={() => {
                query.refetch();
                statsQuery.refetch();
              }}
            />
          </Box>
        ) : (
          <>
            {query.isLoading ? (
              <>
                <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: `1px solid ${BORDER}` }}>
                  <TableContainer>
                    <Table aria-label="Audit log entries" sx={{ tableLayout: 'fixed' }}>
                      {renderTableHead()}
                      <TableBody>
                        <TableSkeletonRows rows={6} columns={6} />
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>
                <Box sx={{ display: { xs: 'block', lg: 'none' }, borderTop: `1px solid ${BORDER}` }}>{renderSkeletonCards(5)}</Box>
              </>
            ) : logs.length === 0 ? (
              <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
                <EmptyState
                  icon={hasFilters ? Search : ScrollText}
                  title={hasFilters ? 'No audit entries match these filters' : 'No activity recorded yet'}
                  description={
                    hasFilters
                      ? 'Try a different search term, module, action or date range.'
                      : 'Sign-ins, record changes and payments will be recorded here automatically.'
                  }
                  action={hasFilters ? <Button variant="outlined" onClick={resetFilters}>Reset filters</Button> : undefined}
                />
              </Box>
            ) : (
              <>
                {/* Desktop table */}
                <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: `1px solid ${BORDER}` }}>
                  <TableContainer>
                    <Table aria-label="Audit log entries" sx={{ tableLayout: 'fixed' }}>
                      {renderTableHead()}
                      <TableBody>
                        {logs.map((entry) => (
                          <TableRow
                            key={entry.id}
                            hover
                            sx={{
                              '&:hover': { backgroundColor: '#FAFCFE' },
                              '&:last-of-type td': { borderBottom: 'none' },
                            }}
                          >
                            <TableCell sx={{ ...bodyCellSx, pl: { lg: '24px' }, [compactDesktop]: { pl: '16px' } }}>{renderDateTime(entry)}</TableCell>
                            <TableCell sx={bodyCellSx}>{renderActor(entry)}</TableCell>
                            <TableCell sx={bodyCellSx}>
                              <ActionBadge action={entry.action} />
                            </TableCell>
                            <TableCell sx={bodyCellSx}>{renderModule(entry)}</TableCell>
                            <TableCell sx={bodyCellSx}>{renderDescription(entry)}</TableCell>
                            <TableCell align="right" sx={{ ...bodyCellSx, pr: { lg: '20px' }, whiteSpace: 'nowrap', [compactDesktop]: { pr: '14px' } }}>
                              {renderDetailsButton(entry)}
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
                  {logs.map((entry, index) => (
                    <Box
                      component="li"
                      key={entry.id}
                      aria-label={eventDescription(entry, entry.action, entry.resourceType)}
                      sx={{
                        px: { xs: '16px', sm: '22px' },
                        py: { xs: '13px', sm: '15px' },
                        borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
                        transition: 'background-color 130ms ease',
                        '&:hover': { backgroundColor: '#FAFCFE' },
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                        <Box sx={{ flex: 1, minWidth: 0 }}>{renderActor(entry)}</Box>
                        <Box sx={{ pt: '2px', flexShrink: 0 }}>
                          <ActionBadge action={entry.action} />
                        </Box>
                      </Box>

                      <Typography
                        sx={{
                          mt: '8px',
                          fontFamily: FONT,
                          fontSize: '0.785rem',
                          color: '#334155',
                          lineHeight: 1.55,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {entry.description}
                      </Typography>

                      <Box
                        sx={{
                          mt: '9px',
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
                          gap: '8px',
                          px: '2px',
                          py: '8px',
                          borderTop: '1px dashed #E6EDF4',
                          borderBottom: '1px dashed #E6EDF4',
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <MetaLabel>Date &amp; time</MetaLabel>
                          <Box sx={{ mt: '2px' }}>{renderDateTime(entry)}</Box>
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <MetaLabel>Module</MetaLabel>
                          <Box sx={{ mt: '2px' }}>{renderModule(entry)}</Box>
                        </Box>
                      </Box>

                      <Box sx={{ mt: '4px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end' }}>
                        {renderDetailsButton(entry)}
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
                    Showing{' '}
                    <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                      {rangeStart}–{rangeEnd}
                    </Box>{' '}
                    of{' '}
                    <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                      {meta.total}
                    </Box>{' '}
                    event{meta.total === 1 ? '' : 's'}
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
                <PageNumbers current={safePage} totalPages={Math.max(1, totalPages)} onSelect={setPage} />
              </Box>
            )}
          </>
        )}
      </Card>

      {/* Read-only event detail drawer */}
      <SideDrawer
        open={Boolean(detailEntry)}
        title="Event details"
        subtitle={detailEntry ? `Event #${detailEntry.id} · ${formatDateTime(detailEntry.createdAt, 'd MMM yyyy, HH:mm:ss')}` : undefined}
        onClose={() => setDetailEntry(null)}
        width={540}
        footer={
          <Button variant="outlined" onClick={() => setDetailEntry(null)} sx={{ fontWeight: 600 }}>
            Close
          </Button>
        }
      >
        {detailEntry &&
          (() => {
            const entry = detailEntry;
            const name = actorName(entry);
            const role = userRoleLabel(entry.userRole);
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
                  <ActorAvatar entry={entry} size={44} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.88rem', color: NAVY, lineHeight: 1.3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {name}
                    </Typography>
                    <Typography sx={{ fontSize: '0.745rem', color: MUTED, mt: '2px', lineHeight: 1.4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {entry.userEmail || 'Automated system action'}
                    </Typography>
                    <Typography sx={{ fontSize: '0.72rem', color: '#4E6379', mt: '1px', fontWeight: 600 }}>
                      {entry.userRole ? role : 'No user account'}
                    </Typography>
                  </Box>
                  <Box sx={{ flexShrink: 0, alignSelf: 'flex-start' }}>
                    <ActionBadge action={entry.action} />
                  </Box>
                </Box>

                <MetaLabel>Recorded activity</MetaLabel>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: '16px 18px', mt: '10px' }}>
                  <DetailItem label="Date & time">{formatDateTime(entry.createdAt, 'd MMM yyyy, HH:mm:ss')}</DetailItem>
                  <DetailItem label="Action">
                    <Box component="span" sx={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}>
                      <Box component="span" sx={{ fontWeight: 600, color: '#1E293B' }}>{actionLabel(entry.action)}</Box>
                      <Box component="span" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.69rem', color: MUTED, fontWeight: 400 }}>
                        {entry.action}
                      </Box>
                    </Box>
                  </DetailItem>
                  <DetailItem label="Module">
                    {moduleLabel(entry.resourceType)}
                    <Box component="span" sx={{ display: 'block', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.69rem', color: MUTED, fontWeight: 400, mt: '1px' }}>
                      {entry.resourceType}
                      {entry.resourceId ? ` #${entry.resourceId}` : ''}
                    </Box>
                  </DetailItem>
                  <DetailItem label="User role">{entry.userRole ? role : 'Automated action'}</DetailItem>
                  <DetailItem label="Client IP">
                    <Box component="span" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.77rem' }}>
                      {entry.ipAddress || '—'}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Event ID">
                    <Box component="span" sx={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.77rem' }}>
                      #{entry.id}
                    </Box>
                  </DetailItem>
                </Box>

                <Box sx={{ mt: '18px' }}>
                  <MetaLabel>Description</MetaLabel>
                  <Box
                    sx={{
                      mt: '7px',
                      p: '12px 13px',
                      borderRadius: '10px',
                      border: `1px solid ${BORDER}`,
                      backgroundColor: '#F8FAFC',
                    }}
                  >
                    <Typography sx={{ fontSize: '0.82rem', color: '#334155', lineHeight: 1.65, wordBreak: 'break-word' }}>
                      {entry.description}
                    </Typography>
                  </Box>
                </Box>

                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    mt: '16px',
                    p: '12px 13px',
                    borderRadius: '10px',
                    border: `1px solid ${BORDER}`,
                    backgroundColor: '#F8FAFC',
                  }}
                >
                  <Box aria-hidden sx={{ width: 28, height: 28, borderRadius: '7px', backgroundColor: '#E6F7F1', color: TEAL, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                    <Lock size={15} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.77rem', color: NAVY, lineHeight: 1.4 }}>Read-only audit record</Typography>
                    <Typography sx={{ fontSize: '0.76rem', color: MUTED, lineHeight: 1.55, mt: '2px' }}>
                      Audit entries are immutable. They cannot be edited or deleted from the application and are retained for accountability.
                    </Typography>
                  </Box>
                </Box>
              </>
            );
          })()}
      </SideDrawer>
    </Box>
  );
}
