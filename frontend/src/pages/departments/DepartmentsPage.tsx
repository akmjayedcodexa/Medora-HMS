import { useEffect, useState } from 'react';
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
  IconButton,
  InputAdornment,
  Skeleton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Building2, MapPin, Pencil, Phone, Plus, Search, Stethoscope, Trash2, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { EmptyState, ErrorState } from '../../components/common/States';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { useToast } from '../../contexts/ToastContext';
import { departmentsApi } from '../../services/clinical';
import type { Department } from '../../types';
import { getErrorMessage, parseApiError } from '../../utils/errors';
import { formatDate } from '../../utils/format';

const schema = z.object({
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
                helperText={errors.description?.message ?? `${(errors.description ? '' : '')}${500} characters maximum.`}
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

export default function DepartmentsPage() {
  useDocumentTitle('Departments');
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Department | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);

  const query = useQuery({
    queryKey: ['departments', search],
    queryFn: () => departmentsApi.list(search || undefined),
    placeholderData: keepPreviousData,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => departmentsApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success(`${deleteTarget?.name ?? 'Department'} was deleted.`);
      setDeleteTarget(null);
    },
    onError: (error) => {
      toast.error(getErrorMessage(error));
      setDeleteTarget(null);
    },
  });

  const departments = query.data ?? [];

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Administration"
        title="Departments"
        subtitle="Clinical departments, locations and doctor assignments. Departments referenced by doctors or appointment history are protected from deletion."
        actions={
          <Button variant="contained" startIcon={<Plus size={15} />} onClick={() => { setEditing(null); setDialogOpen(true); }}>
            Add department
          </Button>
        }
      />

      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ px: 1.75, py: 1.3, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.25, flexWrap: 'wrap', borderBottom: '1px solid', borderColor: 'divider', backgroundColor: '#FCFDFE' }}>
          <TextField
            placeholder="Search name, code or description"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            sx={{ width: { xs: '100%', sm: 340 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={15} style={{ color: '#64748B' }} />
                </InputAdornment>
              ),
              endAdornment: searchInput ? (
                <InputAdornment position="end">
                  <IconButton size="small" aria-label="Clear search" onClick={() => setSearchInput('')}>
                    <X size={14} />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            }}
          />
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500, fontSize: '0.72rem' }}>
            {query.data ? `${departments.length} department${departments.length === 1 ? '' : 's'}${search ? ' matching search' : ''}` : 'Loading departments…'}
          </Typography>
        </Box>

        {query.isError ? (
          <ErrorState title="Departments could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : query.isLoading ? (
          <Box>
            {Array.from({ length: 6 }).map((_, index) => (
              <Box key={index} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.25, py: 1.65, borderTop: index === 0 ? 'none' : '1px solid #EDF1F5' }}>
                <Skeleton variant="rounded" width={44} height={44} />
                <Box sx={{ flex: 1 }}>
                  <Skeleton variant="text" width="32%" height={22} />
                  <Skeleton variant="text" width="68%" height={17} />
                </Box>
                <Skeleton variant="rounded" width={70} height={24} />
              </Box>
            ))}
          </Box>
        ) : departments.length === 0 ? (
          <EmptyState
            icon={Building2}
            title={search ? 'No departments match your search' : 'No departments registered'}
            description={search ? 'Try a different name, code or keyword.' : 'Create the first clinical department so doctors can be assigned to it.'}
            action={
              search ? (
                <Button variant="outlined" onClick={() => setSearchInput('')}>Clear search</Button>
              ) : (
                <Button variant="contained" startIcon={<Plus size={15} />} onClick={() => { setEditing(null); setDialogOpen(true); }}>Add department</Button>
              )
            }
          />
        ) : (
          <Box>
            {departments.map((department, index) => (
              <Box
                component="li"
                key={department.id}
                sx={{
                  listStyle: 'none',
                  display: 'grid',
                  gridTemplateColumns: { xs: '44px minmax(0, 1fr) auto', md: '48px minmax(0, 1.45fr) minmax(0, 1fr) 96px auto' },
                  alignItems: 'center',
                  columnGap: { xs: 1.35, md: 1.75 },
                  rowGap: { xs: 0.45, md: 0 },
                  px: { xs: 1.75, md: 2.25 },
                  py: { xs: 1.4, md: 1.45 },
                  borderTop: index === 0 ? 'none' : '1px solid #EDF1F5',
                  transition: 'background-color 130ms ease',
                  '&:hover': { backgroundColor: '#FAFCFE' },
                }}
              >
                <Box
                  sx={{
                    gridColumn: { xs: '1', md: 'auto' },
                    gridRow: { xs: '1 / span 2', md: 'auto' },
                    alignSelf: 'center',
                    width: { xs: 42, md: 46 },
                    height: 42,
                    borderRadius: '6px',
                    border: '1px solid #DEE6EF',
                    backgroundColor: '#F5F8FB',
                    display: 'grid',
                    placeItems: 'center',
                    textAlign: 'center',
                    px: 0.4,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: '0.625rem',
                    fontWeight: 700,
                    color: '#16324F',
                    letterSpacing: '0.025em',
                    lineHeight: 1.2,
                    wordBreak: 'break-word',
                  }}
                >
                  {department.code}
                </Box>

                <Box sx={{ gridColumn: { xs: '2', md: 'auto' }, minWidth: 0 }}>
                  <Typography component="h2" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 700, fontSize: '0.875rem', color: 'text.primary', lineHeight: 1.35 }}>
                    {department.name}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', mt: 0.25, lineHeight: 1.5, fontSize: '0.75rem' }}>
                    {department.description || 'No description recorded.'}
                  </Typography>
                </Box>

                <Box sx={{ gridColumn: { xs: '2 / 4', md: 'auto' }, gridRow: { xs: 2, md: 'auto' }, display: 'flex', flexDirection: { xs: 'row', md: 'column' }, flexWrap: 'wrap', alignItems: { xs: 'center', md: 'flex-start' }, gap: { xs: '3px 14px', md: '2px' }, color: 'text.secondary', minWidth: 0 }}>
                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, fontSize: '0.75rem', minWidth: 0 }}>
                    <MapPin size={13} style={{ flexShrink: 0 }} />
                    <Box component="span" className="truncate">{department.location || 'Location not set'}</Box>
                  </Box>
                  <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, fontSize: '0.75rem' }}>
                    <Phone size={13} style={{ flexShrink: 0 }} />
                    <Box component="span">{department.phone || 'Phone not set'}</Box>
                  </Box>
                </Box>

                <Box sx={{ gridColumn: { xs: '2', md: 'auto' }, gridRow: { xs: 3, md: 'auto' }, display: 'inline-flex', alignItems: 'baseline', gap: 0.5, whiteSpace: 'nowrap' }}>
                  <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '0.9375rem', color: department.doctorCount > 0 ? 'text.primary' : 'text.disabled', lineHeight: 1 }}>
                    {department.doctorCount}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.7rem' }}>
                    doctor{department.doctorCount === 1 ? '' : 's'}
                  </Typography>
                </Box>

                <Box sx={{ gridColumn: { xs: '3', md: 'auto' }, gridRow: { xs: 3, md: 'auto' }, justifySelf: 'end', display: 'inline-flex', alignItems: 'center', gap: 0.15 }}>
                  <Tooltip title="Edit department" arrow>
                    <IconButton size="small" aria-label={`Edit ${department.name}`} onClick={() => { setEditing(department); setDialogOpen(true); }}>
                      <Pencil size={15} />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title={department.doctorCount > 0 ? 'Reassign doctors before deleting' : 'Delete department'} arrow>
                    <span>
                      <IconButton size="small" aria-label={`Delete ${department.name}`} onClick={() => setDeleteTarget(department)} sx={{ color: 'error.main' }}>
                        <Trash2 size={15} />
                      </IconButton>
                    </span>
                  </Tooltip>
                </Box>
              </Box>
            ))}
          </Box>
        )}
      </Card>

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
