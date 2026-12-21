export type StatusTone = 'success' | 'info' | 'warning' | 'error' | 'neutral' | 'navy';

const TONES: Record<string, StatusTone> = {
  active: 'success',
  available: 'success',
  completed: 'success',
  paid: 'success',
  admitted: 'info',
  scheduled: 'info',
  discharged: 'neutral',
  archived: 'neutral',
  pending: 'warning',
  on_leave: 'warning',
  maintenance: 'warning',
  unpaid: 'warning',
  blocked: 'error',
  rejected: 'error',
  cancelled: 'error',
  no_show: 'error',
  overdue: 'error',
  occupied: 'navy',
  unavailable: 'neutral',
};

export function statusTone(status: string): StatusTone {
  return TONES[status] ?? 'neutral';
}

export function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    active: 'Active',
    available: 'Available',
    completed: 'Completed',
    paid: 'Paid',
    admitted: 'Admitted',
    scheduled: 'Scheduled',
    discharged: 'Discharged',
    archived: 'Archived',
    pending: 'Pending approval',
    on_leave: 'On leave',
    maintenance: 'Maintenance',
    unpaid: 'Unpaid',
    blocked: 'Blocked',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
    no_show: 'No-show',
    overdue: 'Overdue',
    occupied: 'Occupied',
    unavailable: 'Unavailable',
  };
  return labels[status] ?? status;
}

export const TONE_COLORS: Record<StatusTone, { color: string; bg: string; border: string; dot: string }> = {
  success: { color: '#15803D', bg: '#ECFDF3', border: '#BBF7D0', dot: '#16A34A' },
  info: { color: '#1D4ED8', bg: '#EFF6FF', border: '#BFDBFE', dot: '#2563EB' },
  warning: { color: '#B45309', bg: '#FFFBEB', border: '#FDE68A', dot: '#D97706' },
  error: { color: '#B91C1C', bg: '#FEF2F2', border: '#FECACA', dot: '#DC2626' },
  neutral: { color: '#475569', bg: '#F1F5F9', border: '#E2E8F0', dot: '#64748B' },
  navy: { color: '#16324F', bg: '#EEF2F7', border: '#CBD5E1', dot: '#16324F' },
};
