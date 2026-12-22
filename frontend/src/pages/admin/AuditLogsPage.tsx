import { useState } from 'react';
import {
  Box,
  Button,
  Card,
  IconButton,
  InputAdornment,
  MenuItem,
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
import { Lock, RotateCcw, ScrollText, Search, X } from 'lucide-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PageHeader } from '../../components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeletonRows } from '../../components/common/States';
import { useDebouncedValue, useDocumentTitle } from '../../hooks';
import { activityApi } from '../../services/auth';
import { formatDate, formatDateTime, titleCase } from '../../utils/format';
import { getErrorMessage } from '../../utils/errors';

export default function AuditLogsPage() {
  useDocumentTitle('Audit log');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput, 300);
  const [action, setAction] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(15);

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

  const logs = query.data?.data ?? [];
  const meta = query.data?.meta;
  const facets = meta?.facets ?? { actions: [], resourceTypes: [] };
  const hasFilters = Boolean(searchInput || action || resourceType || from || to);

  const resetFilters = () => {
    setSearchInput('');
    setAction('');
    setResourceType('');
    setFrom('');
    setTo('');
    setPage(0);
  };

  return (
    <Box className="page-enter">
      <PageHeader
        eyebrow="Administration"
        title="Audit log"
        subtitle="Read-only, timestamped record of significant system actions with the responsible user and client address."
        actions={
          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.65, px: 1.05, height: 29, borderRadius: '4px', border: '1px solid', borderColor: 'divider', backgroundColor: '#FFFFFF', color: 'text.secondary', fontSize: '0.7rem', fontWeight: 600 }}>
            <Lock size={12.5} /> Read-only · admin
          </Box>
        }
      />

      <Card sx={{ overflow: 'hidden' }}>
        <Box sx={{ px: 1.75, py: 1.3, display: 'flex', alignItems: 'center', gap: 1.15, flexWrap: 'wrap', borderBottom: '1px solid', borderColor: 'divider', backgroundColor: '#FCFDFE' }}>
        <TextField
          placeholder="Search description, action or user"
          value={searchInput}
          onChange={(event) => {
            setSearchInput(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: '100%', sm: 290 } }}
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
          value={action}
          onChange={(event) => {
            setAction(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 190 } }}
          SelectProps={{ displayEmpty: true, MenuProps: { PaperProps: { sx: { maxHeight: 320 } } } }}
          inputProps={{ 'aria-label': 'Filter by action' }}
        >
          <MenuItem value="">All actions</MenuItem>
          {facets.actions.map((option) => (
            <MenuItem key={option} value={option} sx={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>
              {option}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          value={resourceType}
          onChange={(event) => {
            setResourceType(event.target.value);
            setPage(0);
          }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 160 } }}
          SelectProps={{ displayEmpty: true }}
          inputProps={{ 'aria-label': 'Filter by resource type' }}
        >
          <MenuItem value="">All resources</MenuItem>
          {facets.resourceTypes.map((option) => (
            <MenuItem key={option} value={option}>
              {titleCase(option)}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          label="From date"
          type="date"
          value={from}
          onChange={(event) => {
            const next = event.target.value;
            setFrom(next);
            if (next && to && next > to) setTo('');
            setPage(0);
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ max: to || undefined }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 142 } }}
        />
        <TextField
          label="To date"
          type="date"
          value={to}
          onChange={(event) => {
            const next = event.target.value;
            setTo(next);
            if (next && from && next < from) setFrom('');
            setPage(0);
          }}
          InputLabelProps={{ shrink: true }}
          inputProps={{ min: from || undefined }}
          sx={{ width: { xs: 'calc(50% - 8px)', sm: 142 } }}
        />
        {hasFilters && (
          <Tooltip title="Reset all filters" arrow>
            <IconButton size="small" aria-label="Reset filters" onClick={resetFilters} sx={{ ml: { sm: 'auto' }, border: '1px solid', borderColor: 'divider' }}>
              <RotateCcw size={14} />
            </IconButton>
          </Tooltip>
        )}
        </Box>
        {query.isError ? (
          <ErrorState title="Audit trail could not be loaded" message={getErrorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <>
            <TableContainer>
              <Table sx={{ minWidth: 980 }} aria-label="Audit log entries">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: 150 }}>Timestamp</TableCell>
                    <TableCell sx={{ width: 170 }}>Responsible user</TableCell>
                    <TableCell sx={{ width: 190 }}>Action</TableCell>
                    <TableCell sx={{ width: 150 }}>Resource</TableCell>
                    <TableCell>Description</TableCell>
                    <TableCell sx={{ width: 110 }}>Client IP</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.isLoading ? (
                    <TableSkeletonRows rows={8} columns={6} />
                  ) : logs.length === 0 ? (
                    <TableRow hover={false}>
                      <TableCell colSpan={6} sx={{ p: 0, border: 0 }}>
                        <EmptyState
                          icon={ScrollText}
                          title={hasFilters ? 'No audit entries match these filters' : 'No activity recorded yet'}
                          description={hasFilters ? 'Try relaxing the action, resource, user or date filters.' : 'Sign-ins, record changes and payments will be recorded here automatically.'}
                          action={hasFilters ? <Button variant="outlined" onClick={resetFilters}>Clear filters</Button> : undefined}
                        />
                      </TableCell>
                    </TableRow>
                  ) : (
                    logs.map((entry) => (
                      <TableRow key={entry.id} hover>
                        <TableCell>
                          <Typography variant="body2" className="mono" sx={{ fontWeight: 600, whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                            {formatDate(entry.createdAt, 'd MMM yyyy')}
                          </Typography>
                          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>
                            {formatDateTime(entry.createdAt, 'HH:mm:ss')}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                            {entry.userName || 'System'}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap component="span" display="block">
                            {entry.userRole ? titleCase(entry.userRole) : entry.userEmail || 'Automated'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7, px: 0.9, py: 0.45, borderRadius: '4px', backgroundColor: '#F3F6FA', border: '1px solid', borderColor: '#DEE6EF', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.69rem', fontWeight: 600, color: '#16324F', whiteSpace: 'nowrap' }}>
                            <Box component="span" sx={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: entry.action.includes('deleted') || entry.action.includes('blocked') || entry.action.includes('cancelled') || entry.action.includes('rejected') ? '#C81E1E' : entry.action.includes('paid') || entry.action.includes('approved') || entry.action.includes('completed') ? '#16803C' : '#0D9488' }} />
                            {entry.action}
                          </Box>
                        </TableCell>
                        <TableCell>
                          {entry.resourceType ? (
                            <>
                              <Typography variant="body2" sx={{ fontWeight: 500, lineHeight: 1.35 }}>{titleCase(entry.resourceType)}</Typography>
                              {entry.resourceId && (
                                <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>
                                  #{entry.resourceId}
                                </Typography>
                              )}
                            </>
                          ) : (
                            <Typography variant="caption" sx={{ color: 'text.disabled' }}>—</Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: 'text.primary', lineHeight: 1.5, fontSize: '0.8125rem', maxWidth: 430 }}>
                            {entry.description}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" className="mono" sx={{ color: 'text.secondary' }}>
                            {entry.ipAddress || '—'}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))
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
                rowsPerPageOptions={[15, 30, 50]}
              />
            )}
          </>
        )}
      </Card>
    </Box>
  );
}
