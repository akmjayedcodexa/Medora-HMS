import { useEffect, useState } from 'react';
import { Box, Button, Collapse, Divider, Typography } from '@mui/material';
import { FlaskConical } from 'lucide-react';
import { api } from '../../services/api';
import type { DemoAccountHint } from '../../types';

/** Local-development-only demo account helper. Loaded lazily in Vite dev mode only. */
export default function DevDemoAccounts({ onUse }: { onUse: (email: string, password: string) => void }) {
  const [accounts, setAccounts] = useState<DemoAccountHint[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get('/auth/dev/demo-accounts')
      .then((response) => {
        if (active) setAccounts((response.data.data as DemoAccountHint[]) ?? []);
      })
      .catch(() => {
        if (active) setAccounts([]);
      });
    return () => {
      active = false;
    };
  }, []);

  if (accounts.length === 0) return null;

  return (
    <Box
      sx={{ mt: 3, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}
      // Keep focus in the form field while using the demo helper so blur validation
      // does not shift the layout between mousedown and mouseup on these controls.
      onMouseDown={(event) => event.preventDefault()}
    >
      <Box
        component="button"
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.75,
          width: '100%',
          border: 0,
          p: 0,
          background: 'transparent',
          cursor: 'pointer',
          color: 'text.secondary',
          fontSize: 12,
          fontWeight: 600,
          '&:hover': { color: 'text.primary' },
        }}
      >
        <FlaskConical size={13.5} />
        Demo accounts (development only)
        <Box component="span" sx={{ ml: 'auto', fontSize: 11.5, fontWeight: 500, color: 'text.disabled' }}>
          {open ? 'Hide' : 'Show'}
        </Box>
      </Box>
      <Collapse in={open}>
        <Box sx={{ mt: 1.1, border: '1px solid', borderColor: 'divider', borderRadius: '6px', backgroundColor: '#F7F9FC', overflow: 'hidden' }}>
          {accounts.map((account, index) => (
            <Box key={account.email}>
              {index > 0 && <Divider />}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.15, px: 1.35, py: 1 }}>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.primary', display: 'block', fontSize: 11.5 }}>
                    {account.label}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontSize: 11 }}>
                    {account.email} · {account.password}
                  </Typography>
                </Box>
                <Button size="small" variant="outlined" onClick={() => onUse(account.email, account.password)} sx={{ minHeight: 26, fontSize: 11, px: 1 }}>
                  Use
                </Button>
              </Box>
            </Box>
          ))}
        </Box>
        <Typography variant="caption" sx={{ display: 'block', mt: 0.85, color: 'text.disabled', fontSize: 11 }}>
          Seeded for local evaluation. Never load demo accounts in production.
        </Typography>
      </Collapse>
    </Box>
  );
}
