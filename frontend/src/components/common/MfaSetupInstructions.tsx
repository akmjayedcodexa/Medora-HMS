import { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { Check, ClipboardCopy, Smartphone } from 'lucide-react';
import type { MfaSetupResponse } from '../../types';

export function MfaSetupInstructions({ setup }: { setup: MfaSetupResponse }) {
  const [copied, setCopied] = useState(false);
  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(setup.manualKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.75 }}>
      <Alert severity="info" icon={<Smartphone size={17} />} sx={{ fontSize: '0.78rem' }}>
        Scan this QR code with Google Authenticator, Microsoft Authenticator, 1Password or another TOTP app, then enter the 6-digit code it shows.
      </Alert>
      <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2, alignItems: 'center' }}>
        <Box
          component="img"
          src={setup.qrCodeDataUrl}
          alt="QR code for authenticator app enrollment"
          sx={{ width: 196, height: 196, borderRadius: '10px', border: '1px solid', borderColor: 'divider', flexShrink: 0, backgroundColor: '#FFFFFF' }}
        />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', mb: 0.5 }}>
            Manual setup key
          </Typography>
          <Box
            component="code"
            sx={{
              display: 'block',
              p: 1.25,
              borderRadius: '6px',
              border: '1px solid',
              borderColor: 'divider',
              backgroundColor: '#F7F9FC',
              fontFamily: 'monospace',
              fontSize: '0.80rem',
              letterSpacing: '0.08em',
              wordBreak: 'break-all',
              color: 'text.primary',
            }}
          >
            {setup.manualKey}
          </Box>
          <Button
            type="button"
            size="small"
            variant="outlined"
            onClick={copyKey}
            startIcon={copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
            sx={{ mt: 1 }}
          >
            {copied ? 'Copied' : 'Copy setup key'}
          </Button>
          <Typography variant="caption" sx={{ display: 'block', mt: 1, color: 'text.secondary', fontSize: '0.70rem' }}>
            Never share this key. Anyone with it can generate your codes.
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

export function RecoveryCodesList({ codes }: { codes: string[] }) {
  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(2, minmax(0, 1fr))' },
        gap: '7px 12px',
        p: 1.5,
        borderRadius: '8px',
        border: '1px solid',
        borderColor: 'divider',
        backgroundColor: '#F7F9FC',
      }}
    >
      {codes.map((code) => (
        <Box
          component="code"
          key={code}
          sx={{ fontFamily: 'monospace', fontSize: '0.78rem', fontWeight: 600, letterSpacing: '0.04em', color: '#16324F', userSelect: 'all' }}
        >
          {code}
        </Box>
      ))}
    </Box>
  );
}
