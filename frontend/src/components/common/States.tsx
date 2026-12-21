import { ReactNode } from 'react';
import { Alert, Box, Button, Skeleton, TableCell, TableRow, Typography } from '@mui/material';
import { AlertCircle, RefreshCw, type LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ icon: Icon, title, description, action, compact = false }: EmptyStateProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        py: compact ? 4 : 6.5,
        px: 2.5,
      }}
    >
      <Box
        sx={{
          width: 46,
          height: 46,
          borderRadius: '13px',
          display: 'grid',
          placeItems: 'center',
          backgroundColor: '#F1F5F9',
          border: '1px solid #E2E8F0',
          color: '#64748B',
          mb: 1.5,
        }}
      >
        <Icon size={21} strokeWidth={1.8} />
      </Box>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
        {title}
      </Typography>
      {description && (
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5, maxWidth: 380 }}>
          {description}
        </Typography>
      )}
      {action && <Box sx={{ mt: 2 }}>{action}</Box>}
    </Box>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  compact?: boolean;
}

export function ErrorState({ title = 'We could not load this information', message, onRetry, compact = false }: ErrorStateProps) {
  return (
    <Box sx={{ py: compact ? 2 : 4, px: compact ? 0 : 2 }}>
      <Alert
        severity="error"
        icon={<AlertCircle size={18} />}
        action={
          onRetry ? (
            <Button color="inherit" size="small" startIcon={<RefreshCw size={13} />} onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
        sx={{ alignItems: 'center', '& .MuiAlert-message': { py: 0.25 } }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 700, display: 'block' }}>
          {title}
        </Typography>
        {message && (
          <Typography variant="body2" sx={{ color: 'inherit', opacity: 0.86, display: 'block' }}>
            {message}
          </Typography>
        )}
      </Alert>
    </Box>
  );
}

export function TableSkeletonRows({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <TableRow key={rowIndex} hover={false}>
          {Array.from({ length: columns }).map((__, colIndex) => (
            <TableCell key={colIndex}>
              <Skeleton variant="rounded" height={colIndex === 0 ? 34 : 18} width={colIndex === 0 ? '72%' : `${45 + ((rowIndex + colIndex) % 4) * 12}%`} />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

export function PageSkeleton() {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Skeleton variant="rounded" width={160} height={14} />
      <Skeleton variant="rounded" width={320} height={32} />
      <Skeleton variant="rounded" width={480} height={18} />
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, 1fr)' }, gap: 2, mt: 1 }}>
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} variant="rounded" height={104} />
        ))}
      </Box>
      <Skeleton variant="rounded" height={360} sx={{ mt: 1 }} />
    </Box>
  );
}
