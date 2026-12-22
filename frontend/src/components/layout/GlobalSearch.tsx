import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, CircularProgress, InputBase, Paper, Typography } from '@mui/material';
import { BedDouble, CornerDownLeft, ReceiptText, Search, Stethoscope, UserRound } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { searchApi } from '../../services/auth';
import { ProfileAvatar } from '../common/ProfileAvatar';
import { useDebouncedValue } from '../../hooks';
import type { GlobalSearchResults, SearchHit } from '../../types';
import { getErrorMessage } from '../../utils/errors';

interface GlobalSearchProps {
  autoFocus?: boolean;
  inDialog?: boolean;
  onNavigate?: () => void;
}

const groups: { key: keyof GlobalSearchResults; label: string; icon: typeof UserRound }[] = [
  { key: 'patients', label: 'Patients', icon: UserRound },
  { key: 'doctors', label: 'Doctors', icon: Stethoscope },
  { key: 'invoices', label: 'Invoices', icon: ReceiptText },
  { key: 'cabins', label: 'Cabins', icon: BedDouble },
];

/** Header search with debounced server lookup across patients, doctors, invoices and cabins. */
export function GlobalSearch({ autoFocus = false, inDialog = false, onNavigate }: GlobalSearchProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const debounced = useDebouncedValue(query.trim(), 250);
  const shortcut = useMemo(() => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'), []);

  const enabled = debounced.length >= 2;
  const searchQuery = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: () => searchApi.global(debounced),
    enabled,
    staleTime: 20_000,
  });

  // Close when clicking outside the search container.
  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    return () => document.removeEventListener('mousedown', handlePointer);
  }, [open]);

  // ⌘K / Ctrl+K focuses the header search from anywhere in the app.
  useEffect(() => {
    if (inDialog) return;
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [inDialog]);

  const go = (hit: SearchHit) => {
    navigate(hit.link);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
    onNavigate?.();
  };

  const showPanel = open && (query.trim().length > 0 || inDialog);
  const total = searchQuery.data ? groups.reduce((sum, group) => sum + searchQuery.data[group.key].length, 0) : 0;

  return (
    <Box ref={containerRef} sx={{ position: 'relative', width: '100%' }}>
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          height: 38,
          px: 1.35,
          borderRadius: '9px',
          border: '1px solid',
          borderColor: open ? '#0E9388' : '#E2E9F0',
          backgroundColor: open ? '#FFFFFF' : '#F6F9FB',
          boxShadow: open ? '0 0 0 3px rgba(14, 147, 136, 0.12)' : 'none',
          transition: 'border-color 150ms ease, box-shadow 150ms ease, background-color 150ms ease',
          '&:hover': { borderColor: open ? '#0E9388' : '#C9D8E3' },
        }}
      >
        <Search size={16} style={{ color: '#64748B', flexShrink: 0 }} />
        <InputBase
          inputRef={inputRef}
          autoFocus={autoFocus}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          placeholder="Search patients, doctors, invoices…"
          inputProps={{ 'aria-label': 'Global search' }}
          sx={{ flex: 1, fontSize: '0.8125rem', '& input': { p: 0, '&::placeholder': { color: '#7C8BA1', opacity: 1 } } }}
        />
        {searchQuery.isFetching ? (
          <CircularProgress size={13} sx={{ color: 'text.secondary' }} />
        ) : (
          !query && !inDialog && (
            <Box
              component="kbd"
              sx={{
                fontFamily: 'inherit',
                fontSize: 10.5,
                fontWeight: 600,
                color: '#64748B',
                border: '1px solid #E2E8F0',
                borderBottomWidth: 2,
                borderRadius: '3px',
                px: 0.7,
                py: 0.15,
                backgroundColor: '#FFFFFF',
                lineHeight: 1.35,
                flexShrink: 0,
              }}
            >
              {shortcut}
            </Box>
          )
        )}
      </Box>

      {showPanel && (
        <Paper
          elevation={0}
          onMouseDown={(event) => event.preventDefault()}
          sx={{
            position: inDialog ? 'relative' : 'absolute',
            top: inDialog ? undefined : 'calc(100% + 8px)',
            mt: inDialog ? 1.25 : 0,
            left: 0,
            right: 0,
            zIndex: 1400,
            minWidth: inDialog ? undefined : 380,
            maxHeight: inDialog ? 480 : 460,
            overflowY: 'auto',
            p: 0.75,
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: inDialog ? 'none' : '0 18px 44px rgba(16, 24, 40, 0.14), 0 2px 6px rgba(16, 24, 40, 0.05)',
          }}
        >
          {query.trim().length === 0 && (
            <Typography variant="body2" sx={{ px: 1.25, py: 1.25, color: 'text.secondary' }}>
              Type at least 2 characters to search patients, doctors, invoices and cabins.
            </Typography>
          )}
          {query.trim().length === 1 && (
            <Typography variant="body2" sx={{ px: 1.25, py: 1.25, color: 'text.secondary' }}>
              Keep typing to search…
            </Typography>
          )}
          {enabled && searchQuery.isError && (
            <Typography variant="body2" sx={{ px: 1.25, py: 1.25, color: 'error.main' }}>
              {getErrorMessage(searchQuery.error)}
            </Typography>
          )}
          {enabled && !searchQuery.isError && searchQuery.isSuccess && total === 0 && !searchQuery.isFetching && (
            <Box sx={{ px: 1.25, py: 1.75 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                No matches for “{debounced}”
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Try a patient ID, doctor name, license number or invoice number.
              </Typography>
            </Box>
          )}
          {enabled &&
            searchQuery.data &&
            groups.map(({ key, label, icon: Icon }) => {
              const hits = searchQuery.data[key];
              if (hits.length === 0) return null;
              return (
                <Box key={key} sx={{ mb: 0.5 }}>
                  <Typography
                    variant="overline"
                    sx={{ display: 'block', px: 1.25, pt: 0.9, pb: 0.4, fontSize: '0.625rem', color: 'text.secondary', letterSpacing: '0.1em' }}
                  >
                    {label}
                  </Typography>
                  {hits.map((hit) => (
                    <Box
                      key={`${key}-${hit.id}`}
                      component="button"
                      type="button"
                      onClick={() => go(hit)}
                      sx={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.15,
                        textAlign: 'left',
                        border: 0,
                        background: 'transparent',
                        borderRadius: '4px',
                        px: 1.05,
                        py: 0.85,
                        cursor: 'pointer',
                        color: 'text.primary',
                        '&:hover, &:focus-visible': { backgroundColor: '#F4F7FB', outline: 'none' },
                      }}
                    >
                      {hit.photoKind ? (
                        <ProfileAvatar
                          fullName={hit.title}
                          photoPath={hit.photoPath}
                          kind={hit.photoKind}
                          entityId={hit.entityId ?? hit.id}
                          size={28}
                        />
                      ) : (
                        <Box
                          sx={{
                            width: 28,
                            height: 28,
                            borderRadius: '5px',
                            display: 'grid',
                            placeItems: 'center',
                            backgroundColor: '#EEF3F8',
                            color: 'primary.main',
                            flexShrink: 0,
                          }}
                        >
                          <Icon size={14} />
                        </Box>
                      )}
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }} noWrap>
                          {hit.title}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap component="span" display="block">
                          {hit.subtitle}
                        </Typography>
                      </Box>
                      <CornerDownLeft size={13} style={{ color: '#94A3B8', flexShrink: 0 }} />
                    </Box>
                  ))}
                </Box>
              );
            })}
        </Paper>
      )}
    </Box>
  );
}
