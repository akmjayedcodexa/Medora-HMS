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
  no_show: 'warning',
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
  success: { color: '#126530', bg: '#ECFDF3', border: '#B5E8C8', dot: '#16803C' },
  info: { color: '#1C45A6', bg: '#EEF4FF', border: '#C7D9FB', dot: '#2563EB' },
  warning: { color: '#88420A', bg: '#FFF8EC', border: '#F5D9A8', dot: '#C2740C' },
  error: { color: '#991B1B', bg: '#FEF2F2', border: '#F7C6C6', dot: '#DC2626' },
  neutral: { color: '#475569', bg: '#F3F5F8', border: '#DEE6EF', dot: '#7C8BA1' },
  navy: { color: '#16324F', bg: '#EEF3F8', border: '#C9D7E6', dot: '#16324F' },
};
