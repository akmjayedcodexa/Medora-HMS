import {
  addDaysISO,
  addMinutesToTime,
  calculateCabinChargeDays,
  calendarDaysBetween,
  isValidDateString,
  isFutureSlot,
  localDateTime,
  minutesToTime,
  rangesOverlap,
  stayDateRange,
  timeToMinutes,
  todayISO,
} from '../../src/utils/schedule';

describe('Schedule time helpers', () => {
  test('converts between clock strings and minutes', () => {
    expect(timeToMinutes('09:30')).toBe(570);
    expect(timeToMinutes('14:05:00')).toBe(845);
    expect(minutesToTime(570)).toBe('09:30:00');
    expect(() => timeToMinutes('25:00')).toThrow(RangeError);
  });

  test('adds durations and prevents crossing midnight', () => {
    expect(addMinutesToTime('09:30', 30)).toBe('10:00:00');
    expect(addMinutesToTime('23:00', 59)).toBe('23:59:00');
    expect(() => addMinutesToTime('23:30', 30)).toThrow(RangeError);
    expect(() => addMinutesToTime('23:45', 30)).toThrow(RangeError);
  });

  test('detects overlapping half-open intervals', () => {
    expect(rangesOverlap(540, 570, 555, 585)).toBe(true); // 09:00–09:30 vs 09:15–09:45
    expect(rangesOverlap(540, 570, 570, 600)).toBe(false); // adjacent slots do not overlap
    expect(rangesOverlap(540, 570, 600, 630)).toBe(false);
    expect(rangesOverlap(600, 630, 540, 570)).toBe(false);
  });

  test('validates calendar dates strictly', () => {
    expect(isValidDateString('2026-12-21')).toBe(true);
    expect(isValidDateString('2026-02-30')).toBe(false);
    expect(isValidDateString('21-12-2026')).toBe(false);
  });

  test('compares future slots against a supplied clock', () => {
    const now = localDateTime('2026-12-21', '10:00');
    expect(isFutureSlot('2026-12-21', '10:01', now)).toBe(true);
    expect(isFutureSlot('2026-12-21', '10:00', now)).toBe(false);
    expect(isFutureSlot('2026-12-20', '18:00', now)).toBe(false);
  });

  test('adds days and computes differences without timezone drift', () => {
    expect(addDaysISO('2026-12-21', 10)).toBe('2026-12-31');
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(calendarDaysBetween('2026-12-01', '2026-12-21')).toBe(20);
    expect(todayISO(localDateTime('2026-01-05', '23:59'))).toBe('2026-01-05');
  });
});

describe('Cabin charging duration rule', () => {
  test('counts every started calendar day inclusively with a minimum of one', () => {
    // 12 Dec → 8 Dec inclusive = 5 billable days
    expect(calculateCabinChargeDays('2026-12-01 10:00:00', '2026-12-05 09:00:00')).toBe(5);
    // Same-day admission and discharge = 1 day
    expect(calculateCabinChargeDays('2026-12-10 08:00:00', '2026-12-10 18:00:00')).toBe(1);
  });

  test('measures an active stay up to the supplied current date', () => {
    const now = localDateTime('2026-12-21', '12:00');
    expect(calculateCabinChargeDays('2026-12-18 22:00:00', null, now)).toBe(4);
    expect(stayDateRange('2026-12-01 10:00:00', '2026-12-05 09:00:00')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
  });
});
