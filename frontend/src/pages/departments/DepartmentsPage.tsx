import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
  Baby,
  Bone,
  Brain,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Cross,
  Eye,
  HeartPulse,
  MapPin,
  MoreHorizontal,
  Network,
  Pencil,
  Phone,
  Plus,
  Search,
  Siren,
  Stethoscope,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { DetailItem, MetaLabel } from '../../components/common/DetailItem';
import { DoctorAvatar } from '../../components/common/DoctorAvatar';
import { SideDrawer } from '../../components/common/SideDrawer';
import { EmptyState, ErrorState } from '../../components/common/States';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { departmentsApi, doctorsApi } from '../../services/clinical';
import type { Department, Doctor } from '../../types';
import { getErrorMessage, parseApiError } from '../../utils/errors';
import { doctorName, formatDate, formatDateTime } from '../../utils/format';
import { statusLabel, statusTone, TONE_COLORS } from '../../utils/status';

/* ------------------------------------------------------------------ */
/* Departments design tokens — shared with the redesigned Medora HMS   */
/* operational pages (navy + medical teal, 14px cards, Manrope).       */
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
const PAGE_SIZE = 6;

type DepartmentStatus = 'active' | 'unstaffed';
type StatusFilter = 'all' | DepartmentStatus;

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

const menuPaperSx = {
  mt: '5px',
  minWidth: 196,
  borderRadius: '10px',
  border: `1px solid ${BORDER}`,
  boxShadow: '0 12px 32px rgba(16, 38, 60, 0.16)',
  py: '4px',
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

const menuDeleteSx = {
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
  [compactDesktop]: { fontSize: '0.62rem', letterSpacing: '0.055em', px: '9px', py: '10px' },
} as const;

const bodyCellSx = {
  py: '12px',
  px: '14px',
  borderBottom: '1px solid #EDF2F7',
  verticalAlign: 'middle',
  [compactDesktop]: { py: '10px', px: '9px' },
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

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function departmentStatus(department: Pick<Department, 'doctorCount'>): DepartmentStatus {
  return department.doctorCount > 0 ? 'active' : 'unstaffed';
}

const tileTones = [
  { backgroundColor: '#E6F7F1', color: '#0E9388' },
  { backgroundColor: '#E8F3FE', color: BLUE },
] as const;

/** Pick a department-specific medical icon from its name/code, with a safe clinical fallback. */
function departmentIcon(department: Pick<Department, 'name' | 'code'>): LucideIcon {
  const key = `${department.code} ${department.name}`.toLowerCase();
  if (/cardio|cardiac|heart|card/.test(key)) return HeartPulse;
  if (/ortho|bone|fracture|musculoskel/.test(key)) return Bone;
  if (/neuro|brain|stroke/.test(key)) return Brain;
  if (/pedi|paedi|child|infant|baby|neonat/.test(key)) return Baby;
  if (/emerg|critical|icu|intensive|trauma/.test(key)) return Siren;
  if (/general|internal|medicine|primary|genm/.test(key)) return Cross;
  return Stethoscope;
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

function PageNumbers({
  current,
  totalPages,
  onSelect,
}: {
  current: number;
  totalPages: number;
  onSelect: (page: number) => void;
}) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: '5px' }} role="navigation" aria-label="Departments pagination">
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
              borderColor: item === current ? NAVY : '#DCE5ED',
              backgroundColor: item === current ? NAVY : '#FFFFFF',
              color: item === current ? '#FFFFFF' : '#334155',
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: '0.78rem',
              '&:hover': {
                backgroundColor: item === current ? '#0B1D31' : '#F4F8FB',
                borderColor: item === current ? '#0B1D31' : '#C4D3E0',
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

function DepartmentStatusPill({ status }: { status: DepartmentStatus }) {
  const active = status === 'active';
  return (
    <Box
      component="span"
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        px: '11px',
        py: '3.5px',
        borderRadius: '6px',
        fontFamily: FONT,
        fontWeight: 700,
        fontSize: '0.735rem',
        lineHeight: 1.35,
        whiteSpace: 'nowrap',
        backgroundColor: active ? '#DDF7E5' : '#FFF3E0',
        color: active ? '#177A3D' : '#B45309',
      }}
    >
      {active ? 'Active' : 'Unstaffed'}
    </Box>
  );
}

function DepartmentKpi({
  label,
  value,
  icon,
  tone = 'mint',
  loading,
}: {
  label: string;
  value: string | number;
  icon: ReactNode;
  tone?: 'mint' | 'blue';
  loading?: boolean;
}) {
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
          backgroundColor: tone === 'blue' ? '#E8F3FE' : '#E6F7F1',
          color: tone === 'blue' ? BLUE : TEAL,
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

/* ------------------------------------------------------------------ */
/* Department create/edit dialog (validation and payload unchanged)    */
/* ------------------------------------------------------------------ */
export const schema = z.object({
  name: z.string().trim().min(2, 'Department name must be at least 2 characters.').max(100, 'Name is too long.'),
  code: z
    .string()
    .trim()
    .min(2, 'Code must be at least 2 characters.')
    .max(12, 'Code must be at most 12 characters.')
    .regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and hyphens only.'),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer.').optional(),
  location: z.string().trim().max(120, 'Location must be 120 characters or fewer.').optional(),
  phone: z.union([z.literal(''), z.string().trim().regex(/^[+\d][\d\s\-()]{6,24}$/, 'Enter a valid phone number.')]).optional(),
});

type FormValues = z.infer<typeof schema>;

function DepartmentFormDialog({ open, department, onClose }: { open: boolean; department: Department | null; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const isEdit = Boolean(department);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '', code: '', description: '', location: '', phone: '' }, mode: 'onTouched' });

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    reset({
      name: department?.name ?? '',
      code: department?.code ?? '',
      description: department?.description ?? '',
      location: department?.location ?? '',
      phone: department?.phone ?? '',
    });
  }, [open, department, reset]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = {
        name: values.name.trim(),
        code: values.code.trim().toUpperCase(),
        description: values.description?.trim() || null,
        location: values.location?.trim() || null,
        phone: values.phone?.trim() || null,
      };
      return isEdit && department ? departmentsApi.update(department.id, payload) : departmentsApi.create(payload);
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `${saved.name} was updated.` : `${saved.name} was created.`);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        if (detail.field && detail.field in schema.shape) setError(detail.field as keyof FormValues, { type: 'server', message: detail.message });
      }
    },
  });

  return (
    <Dialog open={open} onClose={mutation.isPending ? undefined : onClose} maxWidth="sm" fullWidth PaperProps={{ className: 'modal-paper' }} aria-labelledby="department-dialog-title">
      <DialogTitle id="department-dialog-title">{isEdit ? 'Edit department' : 'Add a department'}</DialogTitle>
      <Box component="form" noValidate onSubmit={handleSubmit((values) => { setFormError(null); mutation.mutate(values); })}>
        <DialogContent sx={{ pt: 1.25 }}>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 150px' }, gap: 2, mt: 0.5 }}>
            <TextField label="Department name" required placeholder="e.g. Cardiology" error={Boolean(errors.name)} helperText={errors.name?.message} {...register('name')} />
            <TextField
              label="Short code"
              required
              placeholder="CARD"
              error={Boolean(errors.code)}
              helperText={errors.code?.message}
              inputProps={{ style: { textTransform: 'uppercase' } }}
              {...register('code')}
            />
            <Box sx={{ gridColumn: '1 / -1' }}>
              <TextField
                label="Description"
                multiline
                minRows={2.5}
                placeholder="What services does this department provide?"
                error={Boolean(errors.description)}
                helperText={errors.description?.message ?? '500 characters maximum.'}
                {...register('description')}
              />
            </Box>
            <TextField label="Location" placeholder="e.g. Building A · Level 3" error={Boolean(errors.location)} helperText={errors.location?.message} {...register('location')} />
            <TextField label="Phone" placeholder="+86 25 5550 1101" error={Boolean(errors.phone)} helperText={errors.phone?.message} {...register('phone')} />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Create department'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function DepartmentsPage() {
  useDocumentTitle('Departments');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput.trim().toLowerCase(), 250);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [page, setPage] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [actionMenu, setActionMenu] = useState<{ anchorEl: HTMLElement; department: Department } | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['departments'],
    queryFn: () => departmentsApi.list(),
    placeholderData: keepPreviousData,
  });

  const doctorsQuery = useQuery({
    queryKey: ['doctors', 'department-directory'],
    queryFn: () => doctorsApi.list({ limit: 100, page: 1, sortBy: 'doctorCode', sortOrder: 'asc' }),
    staleTime: 60_000,
  });

  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data]);

  const doctorsByDepartment = useMemo(() => {
    const map = new Map<number, Doctor[]>();
    const sorted = [...(doctorsQuery.data?.data ?? [])].sort((a, b) => a.doctorCode.localeCompare(b.doctorCode));
    for (const doctor of sorted) {
      const list = map.get(doctor.departmentId);
      if (list) list.push(doctor);
      else map.set(doctor.departmentId, [doctor]);
    }
    return map;
  }, [doctorsQuery.data]);

  const totalDepartments = departments.length;
  const activeDepartments = departments.filter((department) => department.doctorCount > 0).length;
  const assignedDoctors = departments.reduce((sum, department) => sum + department.doctorCount, 0);

  const filtered = useMemo(() => {
    return departments.filter((department) => {
      const status = departmentStatus(department);
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!search) return true;
      return `${department.name} ${department.code} ${department.description ?? ''}`.toLowerCase().includes(search);
    });
  }, [departments, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);

  useEffect(() => {
    if (page > totalPages - 1) setPage(Math.max(0, totalPages - 1));
  }, [page, totalPages]);

  const pageRows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
  const rangeStart = filtered.length === 0 ? 0 : safePage * PAGE_SIZE + 1;
  const rangeEnd = Math.min((safePage + 1) * PAGE_SIZE, filtered.length);

  const detailDepartment = detailId == null ? null : departments.find((department) => department.id === detailId) ?? null;
  const hasFilters = Boolean(searchInput.trim()) || statusFilter !== 'all';

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };
  const openEdit = (department: Department) => {
    setEditing(department);
    setDialogOpen(true);
  };
  const openDetail = (department: Department) => setDetailId(department.id);
  const closeDetail = () => setDetailId(null);
  const clearFilters = () => {
    setSearchInput('');
    setStatusFilter('all');
    setPage(0);
  };
  const handleSearchChange = (value: string) => {
    setSearchInput(value);
    setPage(0);
  };
  const handleStatusChange = (event: SelectChangeEvent) => {
    setStatusFilter(event.target.value as StatusFilter);
    setPage(0);
  };
  const closeActionMenu = () => setActionMenu(null);

  const deleteMutation = useMutation({
    mutationFn: (id: number) => departmentsApi.remove(id),
    onSuccess: async (_data, id) => {
      const deletedName = deleteTarget?.name ?? 'Department';
      if (detailId === id) setDetailId(null);
      setDeleteTarget(null);
      await queryClient.invalidateQueries();
      toast.success(`${deletedName} was deleted.`);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  const renderRowActions = (department: Department) => {
    const menuOpen = Boolean(actionMenu && actionMenu.department.id === department.id);
    return (
      <>
        <Tooltip title="View department" arrow>
          <IconButton size="small" aria-label={`View ${department.name}`} onClick={() => openDetail(department)} sx={rowIconBtnSx}>
            <Eye size={20} />
          </IconButton>
        </Tooltip>
        <Tooltip title="Edit department" arrow>
          <IconButton size="small" aria-label={`Edit ${department.name}`} onClick={() => openEdit(department)} sx={rowIconBtnSx}>
            <Pencil size={19} />
          </IconButton>
        </Tooltip>
        <Tooltip title="More actions" arrow>
          <IconButton
            size="small"
            aria-label={`More actions for ${department.name}`}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={(event) => setActionMenu({ anchorEl: event.currentTarget, department })}
            sx={rowIconBtnSx}
          >
            <MoreHorizontal size={21} />
          </IconButton>
        </Tooltip>
      </>
    );
  };

  const renderDepartmentIdentity = (department: Department, toneIndex: number, variant: 'table' | 'card' = 'table') => {
    const Icon = departmentIcon(department);
    const tone = tileTones[toneIndex % tileTones.length];
    return (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
        <Box
          aria-hidden
          sx={{
            width: 44,
            height: 44,
            borderRadius: '10px',
            backgroundColor: tone.backgroundColor,
            color: tone.color,
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
            '& svg': { width: 22, height: 22 },
          }}
        >
          <Icon strokeWidth={1.9} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            component="button"
            type="button"
            onClick={() => openDetail(department)}
            title={department.name}
            sx={{
              display: 'block',
              maxWidth: '100%',
              border: 0,
              p: 0,
              background: 'transparent',
              cursor: 'pointer',
              textAlign: 'left',
              fontFamily: FONT,
              fontWeight: 800,
              fontSize: { xs: '0.90rem', lg: '0.92rem' },
              letterSpacing: '-0.012em',
              color: NAVY,
              lineHeight: 1.32,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              '&:hover': { color: TEAL_DARK },
              '&:focus-visible': { outline: `2px solid ${TEAL}`, outlineOffset: 2, borderRadius: '3px' },
            }}
          >
            {department.name}
          </Typography>
          <Typography
            title={department.description ?? undefined}
            sx={{
              fontFamily: FONT,
              fontSize: { xs: '0.755rem', lg: '0.765rem' },
              color: MUTED,
              mt: '2px',
              lineHeight: 1.45,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: variant === 'table' ? 'block' : '-webkit-box',
              WebkitLineClamp: variant === 'table' ? 1 : 2,
              WebkitBoxOrient: 'vertical',
              whiteSpace: variant === 'table' ? 'nowrap' : 'normal',
              [compactDesktop]: { fontSize: '0.705rem' },
            }}
          >
            {department.description || 'No description recorded.'}
          </Typography>
        </Box>
      </Box>
    );
  };

  const renderDepartmentHead = (department: Department) => {
    if (doctorsQuery.isLoading) {
      return <Skeleton variant="rounded" width={112} height={18} sx={{ borderRadius: '5px' }} />;
    }
    const head = doctorsByDepartment.get(department.id)?.[0];
    if (!head) {
      return (
        <Typography component="span" sx={{ fontSize: '0.79rem', color: '#8795A8' }}>
          Not assigned
        </Typography>
      );
    }
    return (
      <Typography
        component="span"
        title={`${doctorName(head.fullName)} · ${head.specialization}`}
        sx={{
          display: 'block',
          fontFamily: FONT,
          fontSize: '0.805rem',
          fontWeight: 600,
          color: '#1E293B',
          lineHeight: 1.45,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          [compactDesktop]: { fontSize: '0.755rem' },
        }}
      >
        {doctorName(head.fullName)}
      </Typography>
    );
  };

  const directoryCountLabel = departmentsQuery.isLoading
    ? 'Loading…'
    : `${filtered.length} department${filtered.length === 1 ? '' : 's'}`;

  const renderSkeletonRows = (rows = 5) => (
    <Box aria-label="Loading departments" role="status">
      {Array.from({ length: rows }).map((_, index) => (
        <Box
          key={index}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            px: { xs: '16px', sm: '22px', lg: '24px' },
            py: '14px',
            borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
          }}
        >
          <Skeleton variant="rounded" width={44} height={44} sx={{ borderRadius: '10px', flexShrink: 0 }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Skeleton variant="rounded" width="30%" height={18} sx={{ borderRadius: '5px' }} />
            <Skeleton variant="rounded" width="62%" height={13} sx={{ mt: '7px', borderRadius: '4px' }} />
          </Box>
          <Skeleton variant="rounded" width={68} height={24} sx={{ borderRadius: '6px', display: { xs: 'none', sm: 'block' } }} />
        </Box>
      ))}
    </Box>
  );

  const renderEmptyState = () => (
    <EmptyState
      icon={hasFilters ? Search : Building2}
      title={hasFilters ? 'No departments match your filters' : 'No departments registered'}
      description={
        hasFilters
          ? 'Try a different department name, code or status filter.'
          : 'Create the first clinical department so doctors can be assigned to it.'
      }
      action={
        hasFilters ? (
          <Button variant="outlined" startIcon={<X size={15} />} onClick={clearFilters}>
            Clear filters
          </Button>
        ) : (
          <Button variant="contained" disableElevation startIcon={<Plus size={16} />} onClick={openCreate} sx={{ ...addButtonSx, height: 40 }}>
            Add department
          </Button>
        )
      }
    />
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
            Departments
          </Typography>
          <Typography sx={{ color: MUTED, fontSize: { xs: '0.86rem', sm: '0.93rem' }, mt: '7px', lineHeight: 1.5 }}>
            Manage clinical departments and their assigned medical staff.
          </Typography>
        </Box>
        <Button variant="contained" disableElevation startIcon={<Plus size={18} />} onClick={openCreate} sx={addButtonSx}>
          Add department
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
        <DepartmentKpi label="Total departments" value={totalDepartments} icon={<Network strokeWidth={1.8} />} loading={departmentsQuery.isLoading} />
        <DepartmentKpi label="Active departments" value={activeDepartments} icon={<Check strokeWidth={2.1} />} loading={departmentsQuery.isLoading} />
        <DepartmentKpi label="Assigned doctors" value={assignedDoctors} icon={<Stethoscope strokeWidth={1.8} />} tone="blue" loading={departmentsQuery.isLoading} />
      </Box>

      {/* Department directory */}
      <Card sx={{ ...cardSx, overflow: 'hidden' }}>
        <Box
          sx={{
            px: { xs: '16px', sm: '22px', lg: '24px' },
            py: { xs: '14px', sm: '16px' },
            display: 'flex',
            alignItems: { xs: 'stretch', md: 'center' },
            justifyContent: 'space-between',
            gap: { xs: '12px', md: '16px' },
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
              alignSelf: 'center',
            }}
          >
            Department directory
          </Typography>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: { xs: '8px', sm: '10px' },
              flexWrap: 'wrap',
              flex: { xs: '1 1 100%', md: '1 1 0%' },
              width: { xs: '100%', md: 'auto' },
              justifyContent: { xs: 'flex-start', md: 'flex-end' },
              minWidth: 0,
            }}
          >
            <TextField
              value={searchInput}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Search department name or code"
              sx={{ ...toolbarFieldSx, width: { xs: '100%', sm: 270, lg: 310 }, [compactDesktop]: { width: 270 } }}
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
              inputProps={{ 'aria-label': 'Search departments' }}
            />

            <FormControl size="small" sx={{ ...toolbarFieldSx, width: { xs: 152, sm: 156 }, flexShrink: 0 }}>
              <Select
                value={statusFilter}
                onChange={handleStatusChange}
                inputProps={{ 'aria-label': 'Filter departments by status' }}
                MenuProps={{ PaperProps: { sx: menuPaperSx } }}
              >
                <MenuItem value="all" sx={{ fontSize: '0.81rem' }}>All statuses</MenuItem>
                <MenuItem value="active" sx={{ fontSize: '0.81rem' }}>Active</MenuItem>
                <MenuItem value="unstaffed" sx={{ fontSize: '0.81rem' }}>Unstaffed</MenuItem>
              </Select>
            </FormControl>

            <Box aria-hidden sx={{ width: '1px', height: 22, backgroundColor: '#E2EAF1', mx: '2px', display: { xs: 'none', sm: 'block' } }} />

            <Typography
              aria-live="polite"
              sx={{
                fontFamily: FONT,
                color: '#4E6379',
                fontSize: '0.80rem',
                fontWeight: 500,
                whiteSpace: 'nowrap',
                ml: { xs: 'auto', sm: 0 },
              }}
            >
              {directoryCountLabel}
            </Typography>
          </Box>
        </Box>

        {departmentsQuery.isError ? (
          <Box sx={{ borderTop: `1px solid ${BORDER}` }}>
            <ErrorState
              title="Departments could not be loaded"
              message={getErrorMessage(departmentsQuery.error)}
              onRetry={() => {
                departmentsQuery.refetch();
                doctorsQuery.refetch();
              }}
            />
          </Box>
        ) : departmentsQuery.isLoading ? (
          <Box sx={{ borderTop: `1px solid ${BORDER}` }}>{renderSkeletonRows(5)}</Box>
        ) : filtered.length === 0 ? (
          <Box sx={{ borderTop: `1px solid ${BORDER}` }}>{renderEmptyState()}</Box>
        ) : (
          <>
            {/* Desktop table */}
            <Box sx={{ display: { xs: 'none', lg: 'block' }, borderTop: `1px solid ${BORDER}` }}>
              <TableContainer>
                <Table aria-label="Departments" sx={{ tableLayout: 'fixed' }}>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ ...headerCellSx, width: '38%' }}>Department</TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '9%' }}>Code</TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '19%' }}>Department head</TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '8%' }}>Doctors</TableCell>
                      <TableCell sx={{ ...headerCellSx, width: '12%' }}>Status</TableCell>
                      <TableCell align="right" sx={{ ...headerCellSx, width: '14%', pr: '18px', [compactDesktop]: { pr: '12px' } }}>
                        Actions
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pageRows.map((department, index) => {
                      const status = departmentStatus(department);
                      return (
                        <TableRow
                          key={department.id}
                          hover
                          sx={{
                            '&:hover': { backgroundColor: '#FAFCFE' },
                            '&:last-of-type td': { borderBottom: 'none' },
                            '& td': { transition: 'background-color 130ms ease' },
                          }}
                        >
                          <TableCell sx={{ ...bodyCellSx, pl: { lg: '24px' }, [compactDesktop]: { pl: '16px' } }}>
                            {renderDepartmentIdentity(department, index)}
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography
                              component="span"
                              sx={{
                                fontFamily: FONT,
                                fontWeight: 600,
                                fontSize: { lg: '0.81rem' },
                                color: '#1E293B',
                                letterSpacing: '0.015em',
                                [compactDesktop]: { fontSize: '0.755rem' },
                              }}
                            >
                              {department.code}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>{renderDepartmentHead(department)}</TableCell>
                          <TableCell sx={bodyCellSx}>
                            <Typography
                              component="span"
                              sx={{
                                fontFamily: FONT,
                                fontWeight: 600,
                                fontSize: { lg: '0.82rem' },
                                color: department.doctorCount > 0 ? NAVY : '#94A3B8',
                                fontVariantNumeric: 'tabular-nums',
                                [compactDesktop]: { fontSize: '0.77rem' },
                              }}
                            >
                              {department.doctorCount}
                            </Typography>
                          </TableCell>
                          <TableCell sx={bodyCellSx}>
                            <DepartmentStatusPill status={status} />
                          </TableCell>
                          <TableCell align="right" sx={{ ...bodyCellSx, pr: '16px', whiteSpace: 'nowrap', [compactDesktop]: { pr: '10px' } }}>
                            <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>{renderRowActions(department)}</Box>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {/* Tablet / mobile cards */}
            <Box
              component="ul"
              sx={{ display: { xs: 'block', lg: 'none' }, listStyle: 'none', m: 0, p: 0, borderTop: `1px solid ${BORDER}` }}
            >
              {pageRows.map((department, index) => {
                const status = departmentStatus(department);
                return (
                  <Box
                    component="li"
                    key={department.id}
                    aria-label={department.name}
                    sx={{
                      px: { xs: '16px', sm: '22px' },
                      py: { xs: '14px', sm: '16px' },
                      borderTop: index === 0 ? 'none' : '1px solid #EDF2F7',
                      transition: 'background-color 130ms ease',
                      '&:hover': { backgroundColor: '#FAFCFE' },
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
                      <Box sx={{ flex: 1, minWidth: 0 }}>{renderDepartmentIdentity(department, index, 'card')}</Box>
                      <Box sx={{ pt: '2px', flexShrink: 0 }}>
                        <DepartmentStatusPill status={status} />
                      </Box>
                    </Box>

                    <Box
                      sx={{
                        mt: '10px',
                        ml: { xs: 0, sm: '56px' },
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 0.85fr) minmax(0, 1.4fr) minmax(0, 0.6fr)',
                        gap: '8px',
                        px: '2px',
                        py: '9px',
                        borderTop: '1px dashed #E6EDF4',
                        borderBottom: '1px dashed #E6EDF4',
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <MetaLabel>Code</MetaLabel>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 600, fontSize: '0.79rem', color: '#1E293B', mt: '2px' }}>{department.code}</Typography>
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <MetaLabel>Department head</MetaLabel>
                        <Box sx={{ mt: '1px', minWidth: 0 }}>{renderDepartmentHead(department)}</Box>
                      </Box>
                      <Box sx={{ minWidth: 0 }}>
                        <MetaLabel>Doctors</MetaLabel>
                        <Typography sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.79rem', color: NAVY, mt: '2px', fontVariantNumeric: 'tabular-nums' }}>
                          {department.doctorCount}
                        </Typography>
                      </Box>
                    </Box>

                    <Box sx={{ mt: '6px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '4px' }}>
                      {renderRowActions(department)}
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {/* Footer pagination */}
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px 16px',
                flexWrap: 'wrap',
                px: { xs: '16px', sm: '22px', lg: '24px' },
                py: '11px',
                borderTop: '1px solid #EDF2F7',
                backgroundColor: '#FFFFFF',
              }}
            >
              <Typography sx={{ color: MUTED, fontSize: '0.785rem' }} aria-live="polite">
                Showing{' '}
                <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                  {rangeStart}–{rangeEnd}
                </Box>{' '}
                of{' '}
                <Box component="span" sx={{ color: NAVY, fontWeight: 700 }}>
                  {filtered.length}
                </Box>{' '}
                department{filtered.length === 1 ? '' : 's'}
              </Typography>
              <PageNumbers current={safePage} totalPages={totalPages} onSelect={setPage} />
            </Box>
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
        MenuListProps={{ 'aria-label': actionMenu ? `Actions for ${actionMenu.department.name}` : 'Department actions' }}
        PaperProps={{ sx: menuPaperSx }}
      >
        {actionMenu
          ? [
              <MenuItem
                key="view"
                onClick={() => {
                  const target = actionMenu.department;
                  closeActionMenu();
                  openDetail(target);
                }}
                sx={menuItemSx}
              >
                <Eye size={15} /> View department
              </MenuItem>,
              <MenuItem
                key="edit"
                onClick={() => {
                  const target = actionMenu.department;
                  closeActionMenu();
                  openEdit(target);
                }}
                sx={menuItemSx}
              >
                <Pencil size={15} /> Edit department
              </MenuItem>,
              <Divider key="divider" sx={{ my: '4px', borderColor: '#EDF2F7' }} />,
              <MenuItem
                key="delete"
                onClick={() => {
                  const target = actionMenu.department;
                  closeActionMenu();
                  setDeleteTarget(target);
                }}
                sx={menuDeleteSx}
              >
                <Trash2 size={15} /> Delete department
              </MenuItem>,
            ]
          : []}
      </Menu>

      {/* Department detail drawer */}
      <SideDrawer
        open={Boolean(detailDepartment)}
        title={detailDepartment?.name ?? 'Department'}
        subtitle={detailDepartment ? `${detailDepartment.code} · Department record` : undefined}
        onClose={closeDetail}
        width={540}
        footer={
          detailDepartment ? (
            <>
              <Button
                color="error"
                variant="outlined"
                startIcon={<Trash2 size={15} />}
                onClick={() => setDeleteTarget(detailDepartment)}
                sx={{ mr: 'auto', fontWeight: 600 }}
              >
                Delete department
              </Button>
              <Button variant="contained" disableElevation startIcon={<Pencil size={15} />} onClick={() => openEdit(detailDepartment)}>
                Edit department
              </Button>
            </>
          ) : undefined
        }
      >
        {detailDepartment &&
          (() => {
            const status = departmentStatus(detailDepartment);
            const departmentDoctors = doctorsByDepartment.get(detailDepartment.id) ?? [];
            const head = departmentDoctors[0];
            return (
              <>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', mb: '14px' }}>
                  <DepartmentStatusPill status={status} />
                  <Box
                    component="span"
                    sx={{
                      px: '9px',
                      py: '3.5px',
                      borderRadius: '6px',
                      backgroundColor: '#F1F5F9',
                      color: '#475569',
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.70rem',
                      letterSpacing: '0.04em',
                      lineHeight: 1.35,
                    }}
                  >
                    {detailDepartment.code}
                  </Box>
                  <Typography component="span" sx={{ fontSize: '0.75rem', color: MUTED }}>
                    Added {formatDate(detailDepartment.createdAt, 'd MMM yyyy')}
                  </Typography>
                </Box>

                <MetaLabel>Overview</MetaLabel>
                <Typography sx={{ mt: '6px', fontSize: '0.83rem', color: '#334155', lineHeight: 1.65 }}>
                  {detailDepartment.description || 'No description has been recorded for this department.'}
                </Typography>

                <Divider sx={{ my: '18px', borderColor: '#EDF2F7' }} />

                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: '16px 18px' }}>
                  <DetailItem label="Department head">
                    {head ? (
                      <Box component="span" sx={{ display: 'inline-flex', flexDirection: 'column', gap: '1px' }}>
                        <Box component="span" sx={{ fontWeight: 600, color: '#1E293B' }}>{doctorName(head.fullName)}</Box>
                        <Box component="span" sx={{ fontSize: '0.72rem', color: MUTED, fontWeight: 400 }}>{head.specialization}</Box>
                      </Box>
                    ) : doctorsQuery.isLoading ? (
                      <Skeleton variant="rounded" width={120} height={20} />
                    ) : (
                      <Box component="span" sx={{ color: '#8795A8' }}>Not assigned</Box>
                    )}
                  </DetailItem>
                  <DetailItem label="Doctors">
                    {detailDepartment.doctorCount} active doctor{detailDepartment.doctorCount === 1 ? '' : 's'}
                  </DetailItem>
                  <DetailItem label="Location">
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <MapPin size={14} style={{ color: '#64748B', flexShrink: 0 }} />
                      {detailDepartment.location || 'Not recorded'}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Phone">
                    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Phone size={14} style={{ color: '#64748B', flexShrink: 0 }} />
                      {detailDepartment.phone || 'Not recorded'}
                    </Box>
                  </DetailItem>
                  <DetailItem label="Created">{formatDate(detailDepartment.createdAt, 'd MMM yyyy')}</DetailItem>
                  <DetailItem label="Last updated">{formatDateTime(detailDepartment.updatedAt)}</DetailItem>
                </Box>

                <Divider sx={{ my: '18px', borderColor: '#EDF2F7' }} />

                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', mb: '10px' }}>
                  <MetaLabel>Assigned doctors</MetaLabel>
                  <Box
                    component="span"
                    sx={{
                      minWidth: 22,
                      height: 22,
                      px: '7px',
                      borderRadius: '6px',
                      backgroundColor: '#F1F5F9',
                      color: '#475569',
                      fontFamily: FONT,
                      fontWeight: 700,
                      fontSize: '0.70rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {departmentDoctors.length}
                  </Box>
                </Box>

                {doctorsQuery.isLoading ? (
                  <Box aria-label="Loading assigned doctors" role="status">
                    {[0, 1].map((item) => (
                      <Box key={item} sx={{ display: 'flex', alignItems: 'center', gap: '10px', p: '10px 12px', border: '1px solid #E7EDF4', borderRadius: '10px', '& + &': { mt: '8px' } }}>
                        <Skeleton variant="circular" width={36} height={36} />
                        <Box sx={{ flex: 1 }}>
                          <Skeleton variant="rounded" width="46%" height={15} />
                          <Skeleton variant="rounded" width="34%" height={12} sx={{ mt: '5px' }} />
                        </Box>
                      </Box>
                    ))}
                  </Box>
                ) : doctorsQuery.isError ? (
                  <ErrorState
                    compact
                    title="Assigned doctors could not be loaded"
                    message={getErrorMessage(doctorsQuery.error)}
                    onRetry={() => doctorsQuery.refetch()}
                  />
                ) : departmentDoctors.length === 0 ? (
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      px: '12px',
                      py: '12px',
                      borderRadius: '10px',
                      border: '1px dashed #D7E2EC',
                      backgroundColor: '#F9FBFD',
                      color: MUTED,
                    }}
                  >
                    <UserRound size={17} />
                    <Typography sx={{ fontSize: '0.78rem' }}>No doctors are currently assigned to this department.</Typography>
                  </Box>
                ) : (
                  <Box component="ul" aria-label="Assigned doctors" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                    {departmentDoctors.map((doctor) => {
                      const tone = TONE_COLORS[statusTone(doctor.availabilityStatus)];
                      return (
                        <Box
                          component="li"
                          key={doctor.id}
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            px: '12px',
                            py: '9px',
                            border: '1px solid #E7EDF4',
                            borderRadius: '10px',
                            backgroundColor: '#FFFFFF',
                            '& + &': { mt: '8px' },
                          }}
                        >
                          <DoctorAvatar fullName={doctor.fullName} photoPath={doctor.photoPath} size={36} />
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              sx={{
                                fontFamily: FONT,
                                fontWeight: 700,
                                fontSize: '0.81rem',
                                color: NAVY,
                                lineHeight: 1.35,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {doctorName(doctor.fullName)}
                            </Typography>
                            <Typography
                              sx={{
                                fontSize: '0.71rem',
                                color: MUTED,
                                lineHeight: 1.4,
                                mt: '1px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {doctor.specialization}
                            </Typography>
                          </Box>
                          <Box
                            component="span"
                            sx={{
                              px: '8px',
                              py: '2.5px',
                              borderRadius: '6px',
                              border: `1px solid ${tone.border}`,
                              backgroundColor: tone.bg,
                              color: tone.color,
                              fontFamily: FONT,
                              fontWeight: 700,
                              fontSize: '0.67rem',
                              lineHeight: 1.4,
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {statusLabel(doctor.availabilityStatus)}
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>
                )}
              </>
            );
          })()}
      </SideDrawer>

      <DepartmentFormDialog open={dialogOpen} department={editing} onClose={() => setDialogOpen(false)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? 'department'}?`}
        description="This permanently removes the department. It is only allowed when no doctors or appointments reference the department; otherwise the request is refused to protect clinical records."
        confirmLabel="Delete department"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
