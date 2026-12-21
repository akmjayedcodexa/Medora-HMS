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
        subtitle="Keep clinical departments, locations and contact details current. Departments with doctors or appointment history are protected from deletion."
        actions={
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => { setEditing(null); setDialogOpen(true); }}>
            Add department
          </Button>
        }
      />

      <Card sx={{ p: 1.75, mb: 2.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, flexWrap: 'wrap' }}>
        <TextField
          placeholder="Search departments by name, code or description"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          sx={{ width: { xs: '100%', sm: 380 } }}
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
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
          {query.data ? `${departments.length} department${departments.length === 1 ? '' : 's'}${search ? ' matching your search' : ''}` : 'Loading departments…'}
        </Typography>
      </Card>

      {query.isError ? (
        <Card>
          <ErrorState title="Departments could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        </Card>
      ) : query.isLoading ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2.25 }}>
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} variant="rounded" height={214} />
          ))}
        </Box>
      ) : departments.length === 0 ? (
        <Card>
          <EmptyState
            icon={Building2}
            title={search ? 'No departments match your search' : 'No departments yet'}
            description={search ? 'Try a different name, code or keyword.' : 'Create your first clinical department so doctors can be assigned to it.'}
            action={
              search ? (
                <Button variant="outlined" onClick={() => setSearchInput('')}>
                  Clear search
                </Button>
              ) : (
                <Button variant="contained" startIcon={<Plus size={15} />} onClick={() => { setEditing(null); setDialogOpen(true); }}>
                  Add department
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2.25 }}>
          {departments.map((department) => (
            <Card
              key={department.id}
              sx={{
                p: 2.5,
                display: 'flex',
                flexDirection: 'column',
                transition: 'border-color 170ms ease, box-shadow 170ms ease',
                '&:hover': { borderColor: '#CBD5E1', boxShadow: '0 8px 22px rgba(16, 24, 40, 0.06)' },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 42,
                      height: 42,
                      borderRadius: '11px',
                      display: 'grid',
                      placeItems: 'center',
                      backgroundColor: '#EEF3F8',
                      color: '#16324F',
                      flexShrink: 0,
                    }}
                  >
                    <Building2 size={19} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6" component="h2" sx={{ fontSize: '1rem', lineHeight: 1.3 }}>
                      {department.name}
                    </Typography>
                    <Typography variant="caption" className="mono" sx={{ color: 'secondary.dark', fontWeight: 700, letterSpacing: '0.06em', fontSize: '0.71rem' }}>
                      {department.code}
                    </Typography>
                  </Box>
                </Box>
                <Box
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.6,
                    height: 27,
                    px: 1,
                    borderRadius: '7px',
                    backgroundColor: '#F8FAFC',
                    border: '1px solid',
                    borderColor: 'divider',
                    color: 'text.secondary',
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <Stethoscope size={13} />
                  {department.doctorCount} doctor{department.doctorCount === 1 ? '' : 's'}
                </Box>
              </Box>

              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1.9, minHeight: 44, lineHeight: 1.65 }} className="line-clamp-2">
                {department.description || 'No description has been added for this department yet.'}
              </Typography>

              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', mt: 1.75, color: 'text.secondary' }}>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7, fontSize: '0.78rem' }}>
                  <MapPin size={14} />
                  {department.location || 'Location not set'}
                </Box>
                <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7, fontSize: '0.78rem' }}>
                  <Phone size={14} />
                  {department.phone || 'Phone not set'}
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mt: 2.25, pt: 1.6, borderTop: '1px solid', borderColor: 'divider' }}>
                <Typography variant="caption" sx={{ color: 'text.disabled', fontSize: '0.7rem' }}>
                  Added {formatDate(department.createdAt, 'd MMM yyyy')}
                </Typography>
                <Box sx={{ display: 'flex', gap: 0.5 }}>
                  <Button size="small" variant="text" startIcon={<Pencil size={13.5} />} onClick={() => { setEditing(department); setDialogOpen(true); }} sx={{ color: 'text.secondary', minHeight: 30 }}>
                    Edit
                  </Button>
                  <Tooltip title={department.doctorCount > 0 ? 'Reassign doctors before deleting' : 'Delete department'} arrow>
                    <span>
                      <Button
                        size="small"
                        variant="text"
                        startIcon={<Trash2 size={13.5} />}
                        onClick={() => setDeleteTarget(department)}
                        sx={{ color: 'error.main', minHeight: 30, '&:hover': { backgroundColor: '#FEF2F2' } }}
                      >
                        Delete
                      </Button>
                    </span>
                  </Tooltip>
                </Box>
              </Box>
            </Card>
          ))}
        </Box>
      )}

      <DepartmentFormDialog open={dialogOpen} department={editing} onClose={() => setDialogOpen(false)} />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.name ?? 'department'}?`}
        description="This permanently removes the department. It is only allowed when no doctors or appointments reference the department; otherwise the request will be refused to protect clinical records."
        confirmLabel="Delete department"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
      />
    </Box>
  );
}
