/** Scheduling date/time helpers shared by appointments, operations and billing. */

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Convert "HH:mm" or "HH:mm:ss" into minutes since midnight. */
export function timeToMinutes(time: string): number {
  if (!TIME_PATTERN.test(time)) throw new RangeError(`Invalid time: ${time}`);
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** Format minutes since midnight as "HH:mm:ss" (24-hour clock). */
export function minutesToTime(totalMinutes: number): string {
  if (!Number.isInteger(totalMinutes) || totalMinutes < 0 || totalMinutes >= 24 * 60) {
    throw new RangeError('Time must fall within the same calendar day.');
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
}

/** Add a duration to a start time, guaranteeing the end stays on the same day. */
export function addMinutesToTime(startTime: string, durationMinutes: number): string {
  if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
    throw new RangeError('Duration must be a positive integer.');
  }
  return minutesToTime(timeToMinutes(startTime) + durationMinutes);
}

/** Half-open interval overlap check: [aStart, aEnd) and [bStart, bEnd). */
export function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Format a Date using local calendar parts as YYYY-MM-DD. */
export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayISO(now: Date = new Date()): string {
  return formatLocalDate(now);
}

/** Add (or subtract) calendar days from a YYYY-MM-DD string without timezone drift. */
export function addDaysISO(date: string, days: number): string {
  if (!isValidDateString(date)) throw new RangeError(`Invalid date: ${date}`);
  const [year, month, day] = date.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(utc.getUTCDate()).padStart(2, '0')}`;
}

/** Inclusive whole-day difference between two YYYY-MM-DD dates (end - start). */
export function calendarDaysBetween(startDate: string, endDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.round((end - start) / 86_400_000);
}

export function localDateTime(date: string, time: string): Date {
  if (!isValidDateString(date) || !TIME_PATTERN.test(time)) {
    throw new RangeError('Invalid date or time.');
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes, seconds = 0] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, seconds, 0);
}

export function isFutureSlot(date: string, time: string, now: Date = new Date()): boolean {
  return localDateTime(date, time).getTime() > now.getTime();
}

/**
 * Cabin charging rule: every started calendar day is billable (inclusive of
 * admission and discharge dates), with a minimum of one day. For an active
 * stay, the stay is measured up to `now`.
 */
export function calculateCabinChargeDays(admittedAt: string, dischargedAt: string | null, now: Date = new Date()): number {
  const startDate = admittedAt.slice(0, 10);
  const endDate = dischargedAt ? dischargedAt.slice(0, 10) : formatLocalDate(now);
  const difference = calendarDaysBetween(startDate, endDate);
  return Math.max(1, difference + 1);
}

/** Inclusive date range of a stay used when collecting related operation charges. */
export function stayDateRange(admittedAt: string, dischargedAt: string | null, now: Date = new Date()): { startDate: string; endDate: string } {
  return {
    startDate: admittedAt.slice(0, 10),
    endDate: dischargedAt ? dischargedAt.slice(0, 10) : formatLocalDate(now),
  };
}
