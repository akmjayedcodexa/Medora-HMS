import { useEffect, useMemo, useState } from 'react';
import { Autocomplete, Box, CircularProgress, InputAdornment, TextField, Typography } from '@mui/material';
import { Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { patientsApi } from '../../services/clinical';
import { useDebouncedValue } from '../../hooks';
import type { Patient } from '../../types';
import { initials } from '../../utils/format';
import { StatusChip } from '../common/StatusChip';

export type PatientOption = Pick<Patient, 'id' | 'patientCode' | 'fullName' | 'phone' | 'status'> & {
  dateOfBirth?: string;
  gender?: string;
};

interface Props {
  value: PatientOption | null;
  onChange: (patient: PatientOption | null) => void;
  label?: string;
  error?: boolean;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  /** When navigated from a patient profile, pre-select this patient once loaded. */
  presetPatientId?: number | null;
}

/** Searchable asynchronous patient selector (debounced server search). */
export function PatientAutocomplete({
  value,
  onChange,
  label = 'Patient',
  error,
  helperText,
  required,
  disabled,
  presetPatientId,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);

  const presetQuery = useQuery({
    queryKey: ['patients', 'preset', presetPatientId],
    queryFn: () => patientsApi.get(presetPatientId as number),
    enabled: Boolean(presetPatientId) && !value,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (presetQuery.data && !value) {
      const p = presetQuery.data;
      onChange({
        id: p.id,
        patientCode: p.patientCode,
        fullName: p.fullName,
        phone: p.phone,
        status: p.status,
        dateOfBirth: p.dateOfBirth,
        gender: p.gender,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetQuery.data]);

  const listQuery = useQuery({
    queryKey: ['patients', 'autocomplete', debouncedSearch],
    queryFn: () =>
      patientsApi.list({
        search: debouncedSearch || undefined,
        limit: 8,
        page: 1,
        sortBy: 'fullName',
        sortOrder: 'asc',
      }),
    enabled: open,
    staleTime: 15_000,
  });

  const options = useMemo<PatientOption[]>(() => {
    const list = listQuery.data?.data ?? [];
    return list.map((p) => ({
      id: p.id,
      patientCode: p.patientCode,
      fullName: p.fullName,
      phone: p.phone,
      status: p.status,
      dateOfBirth: p.dateOfBirth,
      gender: p.gender,
    }));
  }, [listQuery.data]);

  return (
    <Autocomplete<PatientOption, false, false, false>
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      value={value}
      onChange={(_event, next) => onChange(next)}
      onInputChange={(_event, next, reason) => {
        if (reason === 'input') setSearch(next);
        else if (reason === 'clear' || reason === 'reset') setSearch('');
      }}
      options={options}
      loading={listQuery.isFetching || presetQuery.isFetching}
      filterOptions={(items) => items}
      getOptionLabel={(option) => `${option.fullName} · ${option.patientCode}`}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      disabled={disabled}
      noOptionsText={search.trim() ? 'No patients match your search.' : 'Start typing a name, patient ID or phone.'}
      loadingText="Searching patient records…"
      renderOption={(props, option) => {
        const { key, ...rest } = props;
        return (
          <Box
            component="li"
            key={key}
            {...rest}
            sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: 1 }}
          >
            <Box
              sx={{
                width: 30,
                height: 30,
                borderRadius: '8px',
                display: 'grid',
                placeItems: 'center',
                backgroundColor: '#EEF3F8',
                color: 'primary.main',
                fontSize: 11,
                fontWeight: 700,
                fontFamily: '"Manrope Variable", Manrope, sans-serif',
                flexShrink: 0,
              }}
            >
              {initials(option.fullName)}
            </Box>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }} noWrap>
                {option.fullName}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                {option.patientCode} · {option.phone}
              </Typography>
            </Box>
            <StatusChip status={option.status} size="small" dot={false} />
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          required={required}
          error={error}
          helperText={helperText}
          placeholder="Search by name, patient ID or phone"
          InputProps={{
            ...params.InputProps,
            startAdornment: (
              <>
                <InputAdornment position="start" sx={{ ml: 0.25, mr: -0.25, color: 'text.secondary' }}>
                  <Search size={15} />
                </InputAdornment>
                {params.InputProps.startAdornment}
              </>
            ),
            endAdornment: (
              <>
                {listQuery.isFetching ? <CircularProgress color="inherit" size={15} sx={{ mr: 0.5 }} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}

