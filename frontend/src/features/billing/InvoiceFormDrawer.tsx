import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Skeleton,
  TextField,
  Typography,
} from '@mui/material';
import { Plus, Trash2, Info } from 'lucide-react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SideDrawer } from '../../components/common/SideDrawer';
import { PatientAutocomplete, type PatientOption } from '../../components/forms/PatientAutocomplete';
import { useToast } from '../../contexts/ToastContext';
import { admissionsApi } from '../../services/clinical';
import { invoicesApi as billingApi } from '../../services/billing';
import type { InvoiceDetail, InvoiceItemPayload } from '../../types';
import {
  addDaysISO,
  billableStayDays,
  cabinTypeLabel,
  formatDate,
  todayISO,
} from '../../utils/format';
import { centsToMoney, formatMoney, lineTotalCents, moneyToCents } from '../../utils/money';
import { parseApiError } from '../../utils/errors';

export const itemSchema = z.object({
  category: z.enum(['cabin', 'operation', 'additional_service']),
  description: z.string().trim().min(2, 'Describe this charge.').max(255, 'Description is too long.'),
  quantity: z.coerce.number<number>().int('Whole number').min(1, 'Minimum 1').max(9999, 'Maximum 9999'),
  unitPrice: z.string().trim().regex(/^\d{1,8}(\.\d{1,2})?$/, 'Amount, e.g. 150.00'),
});

export const schema = z.object({
  patientId: z.number().int().positive('Select a patient.'),
  admissionId: z.number().int().min(0),
  dueDate: z.string().min(1, 'Due date is required.'),
  notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer.').optional(),
  includeCabinCharge: z.boolean(),
  includeOperationCharges: z.boolean(),
  items: z.array(itemSchema).max(50, 'An invoice can contain at most 50 custom lines.'),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  invoiceId?: number | null;
  presetPatientId?: number | null;
  onSaved: (invoice: InvoiceDetail) => void;
}

const categoryOptions = [
  { value: 'additional_service', label: 'Additional service' },
  { value: 'cabin', label: 'Cabin charge' },
  { value: 'operation', label: 'Operation charge' },
];

export function InvoiceFormDrawer({ open, onClose, invoiceId, presetPatientId, onSaved }: Props) {
  const isEdit = Boolean(invoiceId);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PatientOption | null>(null);

  const editQuery = useQuery({
    queryKey: ['invoice', invoiceId],
    queryFn: () => billingApi.get(invoiceId as number),
    enabled: open && isEdit,
  });
  const editData = editQuery.data;

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    setValue,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      patientId: 0,
      admissionId: 0,
      dueDate: addDaysISO(todayISO(), 14),
      notes: '',
      includeCabinCharge: true,
      includeOperationCharges: false,
      items: [],
    },
    mode: 'onTouched',
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });

  // Layout effect runs before the child PatientAutocomplete's passive preset effect.
  useLayoutEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editData) {
      setSelectedPatient({
        id: editData.patientId,
        patientCode: editData.patientCode,
        fullName: editData.patientName,
        phone: editData.patientPhone,
        status: 'active',
      });
      reset({
        patientId: editData.patientId,
        admissionId: 0,
        dueDate: editData.dueDate,
        notes: editData.notes ?? '',
        includeCabinCharge: false,
        includeOperationCharges: false,
        items: editData.items.map((item) => ({
          category: item.category,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      });
    } else if (!isEdit) {
      setSelectedPatient(null);
      reset({
        patientId: 0,
        admissionId: 0,
        dueDate: addDaysISO(todayISO(), 14),
        notes: '',
        includeCabinCharge: true,
        includeOperationCharges: false,
        items: [],
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isEdit, editData?.id, presetPatientId, reset]);

  const admissionId = watch('admissionId');
  const includeCabinCharge = watch('includeCabinCharge');
  const includeOperationCharges = watch('includeOperationCharges');
  const watchedItems = useWatch({ control, name: 'items' });

  const admissionsQuery = useQuery({
    queryKey: ['admissions', 'billable', selectedPatient?.id],
    queryFn: () => admissionsApi.list({ patientId: selectedPatient?.id, status: 'discharged', page: 1, limit: 100, sortBy: 'dischargedAt', sortOrder: 'desc' }),
    enabled: open && !isEdit && Boolean(selectedPatient?.id),
    staleTime: 10_000,
  });
  const billableAdmissions = (admissionsQuery.data?.data ?? []).filter((admission) => !admission.invoiceId);
  const selectedAdmission = billableAdmissions.find((admission) => admission.id === admissionId) ?? null;
  const selectedDailyRate = selectedAdmission?.dailyRate;

  // Reset linked admission if the patient changes to someone without that admission.
  useEffect(() => {
    if (isEdit) return;
    if (admissionId && selectedPatient && admissionsQuery.isSuccess && !billableAdmissions.some((admission) => admission.id === admissionId)) {
      setValue('admissionId', 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPatient?.id, admissionsQuery.isSuccess]);

  const preview = useMemo(() => {
    let cents = 0n;
    let valid = true;
    for (const item of watchedItems ?? []) {
      const line = lineTotalCents(Number(item.quantity), String(item.unitPrice ?? ''));
      if (line === null) {
        valid = false;
        continue;
      }
      cents += line;
    }
    return { total: centsToMoney(cents), valid };
  }, [watchedItems]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) => {
      const items: InvoiceItemPayload[] = values.items.map((item) => ({
        category: item.category,
        description: item.description.trim(),
        quantity: item.quantity,
        unitPrice: item.unitPrice.trim(),
      }));
      if (isEdit && invoiceId) {
        return billingApi.update(invoiceId, { dueDate: values.dueDate, notes: values.notes?.trim() || null, items });
      }
      return billingApi.create({
        patientId: values.patientId,
        admissionId: values.admissionId > 0 ? values.admissionId : null,
        dueDate: values.dueDate,
        notes: values.notes?.trim() || null,
        includeCabinCharge: values.admissionId > 0 ? values.includeCabinCharge : false,
        includeOperationCharges: values.admissionId > 0 ? values.includeOperationCharges : false,
        items,
      });
    },
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries();
      toast.success(isEdit ? `Invoice ${saved.invoiceNumber} was updated (total ${formatMoney(saved.totalAmount)}).` : `Invoice ${saved.invoiceNumber} issued for ${formatMoney(saved.totalAmount)}.`);
      onSaved(saved);
      onClose();
    },
    onError: (error) => {
      const parsed = parseApiError(error);
      setFormError(parsed.message);
      for (const detail of parsed.details) {
        if (!detail.field) continue;
        if (['patientId', 'admissionId', 'dueDate', 'notes'].includes(detail.field)) {
          setError(detail.field as 'patientId' | 'admissionId' | 'dueDate' | 'notes', { type: 'server', message: detail.message });
        } else if (/^items(\.\d+(\.[a-zA-Z]+)?)?$/.test(detail.field)) {
          setError(detail.field as never, { type: 'server', message: detail.message });
        }
      }
    },
  });

  const onSubmit = (values: FormValues) => {
    setFormError(null);
    if (!selectedPatient) {
      setError('patientId', { type: 'manual', message: 'Select a patient for this invoice.' });
      return;
    }
    if (isEdit && values.items.length === 0) {
      setFormError('An invoice must contain at least one charge line.');
      return;
    }
    if (!isEdit) {
      const hasAuto =
        values.admissionId > 0 && (values.includeCabinCharge || values.includeOperationCharges);
      if (!hasAuto && values.items.length === 0) {
        setFormError('Add at least one custom charge line or link a discharged admission with automatic charges.');
        return;
      }
      if (values.admissionId > 0 && values.includeOperationCharges && !values.includeCabinCharge && values.items.length === 0) {
        // Operation charges are still auto-generated by the server; this branch is valid only if the stay has completed operations.
      }
    }
    mutation.mutate(values);
  };

  const selectedDays = selectedAdmission ? billableStayDays(selectedAdmission.admittedAt, selectedAdmission.dischargedAt) : 0;
  const editLoading = isEdit && editQuery.isLoading;
  const editError = isEdit && editQuery.isError;
  const minDueDate = isEdit && editData ? editData.issuedDate : todayISO();

  return (
    <SideDrawer
      open={open}
      onClose={onClose}
      disableClose={mutation.isPending}
      title={isEdit ? `Edit invoice ${editData?.invoiceNumber ?? ''}` : 'Create an invoice'}
      subtitle={isEdit ? 'Update the due date, notes and charge lines. Totals are recalculated with exact decimal arithmetic.' : 'Combine automatic cabin and operation charges from a discharged stay with custom service lines.'}
      width={690}
      footer={
        <>
          <Button color="inherit" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="invoice-form" variant="contained" disabled={mutation.isPending || editLoading || editError} startIcon={mutation.isPending ? <CircularProgress size={14} color="inherit" /> : undefined}>
            {mutation.isPending ? 'Saving…' : isEdit ? 'Save changes' : 'Issue invoice'}
          </Button>
        </>
      }
    >
      {editError ? (
        <Alert severity="error">The invoice could not be loaded for editing. Close this panel and try again.</Alert>
      ) : editLoading ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Skeleton variant="rounded" height={54} />
          <Skeleton variant="rounded" height={54} />
          <Skeleton variant="rounded" height={130} />
        </Box>
      ) : (
        <Box component="form" id="invoice-form" noValidate onSubmit={handleSubmit(onSubmit)} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
          {formError && (
            <Alert severity="error" onClose={() => setFormError(null)}>
              {formError}
            </Alert>
          )}

          {isEdit && editData && (
            <Alert severity="info" icon={<Info size={16} />}>
              Editing unpaid invoice <strong>{editData.invoiceNumber}</strong> ({editData.patientName}). Existing automatic lines are shown below and can be edited, added to or removed; saving replaces the charge lines.
            </Alert>
          )}

          <Box>
            <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block', mb: 1.25 }}>
              Patient & stay
            </Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: editData ? '1fr' : '1fr 1fr' }, gap: 2 }}>
              <PatientAutocomplete
                value={selectedPatient}
                onChange={(patient) => {
                  setSelectedPatient(patient);
                  setValue('patientId', patient?.id ?? 0, { shouldValidate: true });
                  setValue('admissionId', 0);
                  if (patient) clearErrors('patientId');
                }}
                presetPatientId={!isEdit ? presetPatientId : null}
                disabled={isEdit}
                required
                error={Boolean(errors.patientId)}
                helperText={errors.patientId?.message ?? (isEdit ? undefined : 'Search by name, patient ID or phone number.')}
              />
              {!isEdit && (
                <Box>
                  <Controller
                    name="admissionId"
                    control={control}
                    render={({ field }) => (
                      <TextField
                        select
                        label="Link discharged admission (optional)"
                        value={field.value > 0 ? field.value : ''}
                        onChange={(event) => field.onChange(event.target.value === '' ? 0 : Number(event.target.value))}
                        disabled={!selectedPatient || admissionsQuery.isFetching}
                        error={Boolean(errors.admissionId)}
                        helperText={
                          errors.admissionId?.message ??
                          (!selectedPatient
                            ? 'Select a patient first'
                            : admissionsQuery.isFetching
                              ? 'Checking unbilled admissions…'
                              : billableAdmissions.length === 0
                                ? 'No unbilled discharged admissions for this patient'
                                : 'Only discharged, uninvoiced stays can be linked')
                        }
                        SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 300 } } } }}
                      >
                        <MenuItem value="">No linked admission (outpatient)</MenuItem>
                        {billableAdmissions.map((admission) => (
                          <MenuItem key={admission.id} value={admission.id}>
                            {admission.admissionCode} · {admission.cabinNumber} ({cabinTypeLabel(admission.cabinType)}) · {formatDate(admission.dischargedAt, 'd MMM yyyy')}
                          </MenuItem>
                        ))}
                      </TextField>
                    )}
                  />
                </Box>
              )}
            </Box>

            {!isEdit && selectedAdmission && selectedDailyRate && (
              <Box sx={{ mt: 2, p: 2, borderRadius: '6px', border: '1px solid #CDEAE6', backgroundColor: '#F1FAF9' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.9 }}>
                  Automatic charges from {selectedAdmission.admissionCode}
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary', lineHeight: 1.6 }}>
                  Stay: {formatDate(selectedAdmission.admittedAt, 'd MMM yyyy')} → {formatDate(selectedAdmission.dischargedAt, 'd MMM yyyy')} ·{' '}
                  <strong style={{ color: '#162337' }}>{selectedDays} billable day{selectedDays === 1 ? '' : 's'}</strong> (inclusive) at {formatMoney(selectedDailyRate)}/day for cabin {selectedAdmission.cabinNumber}.
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, mt: 1.25 }}>
                  <FormControlLabel
                    control={<Checkbox size="small" checked={includeCabinCharge} onChange={(event) => setValue('includeCabinCharge', event.target.checked)} />}
                    label={
                      <Typography variant="body2">
                        Include cabin charge — <strong>{formatMoney(centsToMoney(moneyToCents(selectedDailyRate) * BigInt(selectedDays)))}</strong>
                      </Typography>
                    }
                    sx={{ m: 0 }}
                  />
                  <FormControlLabel
                    control={<Checkbox size="small" checked={includeOperationCharges} onChange={(event) => setValue('includeOperationCharges', event.target.checked)} />}
                    label={<Typography variant="body2">Include completed operations performed during the stay (if any)</Typography>}
                    sx={{ m: 0 }}
                  />
                </Box>
              </Box>
            )}
            {!isEdit && selectedPatient && admissionsQuery.isSuccess && billableAdmissions.length === 0 && (
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1.1 }}>
                No unbilled discharged admissions for this patient. You can still create an invoice with custom charge lines below.
              </Typography>
            )}
          </Box>

          <Box sx={{ pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '190px 1fr' }, gap: 2 }}>
              <TextField
                label="Due date"
                type="date"
                required
                InputLabelProps={{ shrink: true }}
                inputProps={{ min: minDueDate }}
                error={Boolean(errors.dueDate)}
                helperText={errors.dueDate?.message ?? (isEdit ? 'Cannot be before the issue date.' : 'Payment due date.')}
                {...register('dueDate')}
              />
              <TextField label="Invoice notes" placeholder="Optional note shown on the invoice" error={Boolean(errors.notes)} helperText={errors.notes?.message} {...register('notes')} />
            </Box>
          </Box>

          <Box sx={{ pt: 2.25, borderTop: '1px solid', borderColor: 'divider' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 1.25 }}>
              <Box>
                <Typography variant="overline" sx={{ color: 'text.secondary', fontSize: '0.64rem', display: 'block' }}>
                  Custom charge lines
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {isEdit ? 'These are the current invoice lines. Edit, remove or add lines as needed.' : 'Optional — add services, procedures or other charges not generated from the stay.'}
                </Typography>
              </Box>
              <Button
                type="button"
                size="small"
                variant="outlined"
                startIcon={<Plus size={14} />}
                onClick={() => append({ category: 'additional_service', description: '', quantity: 1, unitPrice: '' })}
                disabled={fields.length >= 50}
              >
                Add charge line
              </Button>
            </Box>

            {fields.length === 0 ? (
              <Box sx={{ border: '1px dashed', borderColor: 'borderStrong', borderRadius: '6px', py: 2.25, px: 2, textAlign: 'center', backgroundColor: '#FBFCFE' }}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {isEdit ? 'No charge lines yet — add at least one line below.' : selectedAdmission && (includeCabinCharge || includeOperationCharges) ? 'No custom lines. Automatic charges from the linked admission will be added on save.' : 'No custom charge lines yet. Add at least one line, or link a discharged admission with automatic charges.'}
                </Typography>
              </Box>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                {fields.map((field, index) => {
                  const itemErrors = errors.items?.[index];
                  return (
                    <Box key={field.id} sx={{ p: 1.75, border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#FBFCFE' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.25 }}>
                        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, fontSize: '0.69rem', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                          Line {index + 1}
                        </Typography>
                        <IconButton type="button" size="small" aria-label={`Remove charge line ${index + 1}`} onClick={() => remove(index)} sx={{ color: 'error.main' }}>
                          <Trash2 size={15} />
                        </IconButton>
                      </Box>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '165px minmax(0, 1fr) 86px 124px' }, gap: 1.5, alignItems: 'start' }}>
                        <Controller
                          name={`items.${index}.category`}
                          control={control}
                          render={({ field: categoryField }) => (
                            <TextField select label="Category" value={categoryField.value} onChange={categoryField.onChange} error={Boolean(itemErrors?.category)} helperText={itemErrors?.category?.message}>
                              {categoryOptions.map((option) => (
                                <MenuItem key={option.value} value={option.value}>
                                  {option.label}
                                </MenuItem>
                              ))}
                            </TextField>
                          )}
                        />
                        <TextField label="Description" placeholder="e.g. Physiotherapy session" error={Boolean(itemErrors?.description)} helperText={itemErrors?.description?.message} {...register(`items.${index}.description`)} />
                        <TextField
                          label="Qty"
                          type="number"
                          inputProps={{ min: 1, max: 9999 }}
                          error={Boolean(itemErrors?.quantity)}
                          helperText={itemErrors?.quantity?.message}
                          {...register(`items.${index}.quantity`, { valueAsNumber: true })}
                        />
                        <TextField
                          label="Unit price"
                          placeholder="0.00"
                          inputMode="decimal"
                          InputProps={{ startAdornment: <InputAdornment position="start">¥</InputAdornment> }}
                          error={Boolean(itemErrors?.unitPrice)}
                          helperText={itemErrors?.unitPrice?.message}
                          {...register(`items.${index}.unitPrice`)}
                        />
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            )}
            {typeof errors.items?.message === 'string' && (
              <Typography variant="caption" sx={{ color: 'error.main', display: 'block', mt: 1 }}>
                {errors.items.message}
              </Typography>
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, p: 2, borderRadius: '6px', backgroundColor: '#16324F', color: '#FFFFFF' }}>
            <Box>
              <Typography variant="overline" sx={{ color: '#5EEAD4', fontSize: '0.62rem', display: 'block' }}>
                {isEdit ? 'New invoice total' : 'Custom lines subtotal'}
              </Typography>
              <Typography variant="caption" sx={{ color: 'rgba(226,232,240,0.65)' }}>
                {isEdit ? 'Calculated exactly from the lines above.' : !isEdit && selectedAdmission && (includeCabinCharge || includeOperationCharges) ? 'Automatic stay charges are added and totalled by the server.' : 'Server recalculates every line with exact precision.'}
              </Typography>
            </Box>
            <Typography className="mono" sx={{ fontFamily: '"Manrope Variable", Manrope, sans-serif', fontWeight: 800, fontSize: '1.35rem', whiteSpace: 'nowrap' }}>
              {preview.valid ? formatMoney(preview.total) : '—'}
            </Typography>
          </Box>
        </Box>
      )}
    </SideDrawer>
  );
}
