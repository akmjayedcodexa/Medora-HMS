import { differenceInYears, format, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns';

/** Parse a database DATE/DATETIME/TIMESTAMP string in local time. */
export function parseDateValue(value: string | Date): Date {
  if (value instanceof Date) return value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return parseISO(value.replace(' ', 'T'));
}

function safeDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = parseDateValue(value);
  return isValid(date) ? date : null;
}

export function formatDate(value: string | Date | null | undefined, pattern = 'd MMM yyyy'): string {
  const date = safeDate(value);
  return date ? format(date, pattern) : '—';
}

export function formatDateTime(value: string | Date | null | undefined, pattern = 'd MMM yyyy, HH:mm'): string {
  const date = safeDate(value);
  return date ? format(date, pattern) : '—';
}

/** Convert "09:30:00" or "09:30" into 12-hour display ("9:30 AM"). */
export function formatTime(value: string | null | undefined): string {
  if (!value) return '—';
  const [h, m] = value.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return value;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Normalise "9:30" or "09:30:00" into an <input type="time"> value ("09:30"). */
export function toTimeInput(value: string | null | undefined): string {
  if (!value) return '';
  const [h, m] = value.split(':');
  return `${String(Number(h)).padStart(2, '0')}:${String(Number(m)).padStart(2, '0')}`;
}

export function durationBetween(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  return Math.max(0, eh * 60 + em - (sh * 60 + sm));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

export function formatRelative(value: string | Date | null | undefined): string {
  const date = safeDate(value);
  if (!date) return '—';
  return `${formatDistanceToNowStrict(date)} ago`;
}

export function calculateAge(dateOfBirth: string): number {
  const dob = safeDate(dateOfBirth);
  if (!dob) return 0;
  return Math.max(0, differenceInYears(new Date(), dob));
}

export function initials(name: string): string {
  const parts = name
    .replace(/^Dr\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function doctorName(name: string): string {
  return /^dr\.?\s/i.test(name) ? name : `Dr. ${name}`;
}

export function titleCase(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

export function cabinTypeLabel(value: string): string {
  if (value === 'vip') return 'VIP';
  if (value === 'icu') return 'ICU';
  return 'General';
}

export function genderLabel(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Today's date as YYYY-MM-DD in local time. */
export function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd');
}

export function addDaysISO(date: string, days: number): string {
  const base = parseDateValue(date);
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return format(next, 'yyyy-MM-dd');
}

/** Inclusive whole-day difference between two YYYY-MM-DD / datetime strings. */
export function calendarDaysBetween(start: string, end: string): number {
  const s = parseDateValue(start.slice(0, 10));
  const e = parseDateValue(end.slice(0, 10));
  const utcStart = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const utcEnd = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  return Math.round((utcEnd - utcStart) / 86_400_000);
}

/** Mirrors the backend cabin charging rule for estimates/previews. */
export function billableStayDays(admittedAt: string, dischargedAt: string | null): number {
  const endDate = dischargedAt ? dischargedAt.slice(0, 10) : todayISO();
  return Math.max(1, calendarDaysBetween(admittedAt.slice(0, 10), endDate) + 1);
}

export function paymentMethodLabel(method: string): string {
  const labels: Record<string, string> = {
    cash: 'Cash',
    card: 'Card',
    bank_transfer: 'Bank transfer',
    insurance: 'Insurance',
  };
  return labels[method] ?? titleCase(method);
}

export function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    cabin: 'Cabin',
    operation: 'Operation',
    additional_service: 'Additional service',
  };
  return labels[category] ?? titleCase(category);
}

export function isOverdue(dueDate: string, status: string): boolean {
  return status === 'unpaid' && dueDate.slice(0, 10) < todayISO();
}
