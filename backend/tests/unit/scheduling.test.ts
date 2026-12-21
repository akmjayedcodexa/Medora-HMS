import { AppError } from '../../src/utils/AppError';
import { resolveDashboardRange } from '../../src/services/dashboardService';
import {
  assertWithinWorkingHours,
  computeEndTime,
  normalizeTime,
} from '../../src/services/schedulingService';

describe('Scheduling service helpers', () => {
  test('normalises 12/24-hour style inputs to database TIME format', () => {
    expect(normalizeTime('09:30')).toBe('09:30:00');
    expect(normalizeTime('14:05:00')).toBe('14:05:00');
  });

  test('computes end times and converts overflow into a 422 error', () => {
    expect(computeEndTime('09:30', 45)).toBe('10:15:00');
    expect(computeEndTime('23:00', 59)).toBe('23:59:00');
    try {
      computeEndTime('23:30', 60);
      throw new Error('Expected AppError');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).statusCode).toBe(422);
    }
  });

  test('enforces clinic / theatre working windows', () => {
    expect(() => assertWithinWorkingHours('08:00:00', '08:30:00', '08:00', '20:00')).not.toThrow();
    expect(() => assertWithinWorkingHours('07:45:00', '08:15:00', '08:00', '20:00')).toThrow(AppError);
    expect(() => assertWithinWorkingHours('19:45:00', '20:15:00', '08:00', '20:00')).toThrow(AppError);
  });
});

describe('Dashboard date range resolution', () => {
  const now = new Date(2026, 11, 21, 10, 0, 0); // 21 Dec 2026 local

  test('defaults to the last 30 days ending today', () => {
    expect(resolveDashboardRange({}, now)).toEqual({ from: '2026-11-22', to: '2026-12-21', days: 30 });
  });

  test('supports 7d and 90d presets and explicit windows', () => {
    expect(resolveDashboardRange({ range: '7d' }, now)).toEqual({ from: '2026-12-15', to: '2026-12-21', days: 7 });
    expect(resolveDashboardRange({ range: '90d' }, now).days).toBe(90);
    expect(resolveDashboardRange({ from: '2026-12-01', to: '2026-12-10' }, now)).toEqual({ from: '2026-12-01', to: '2026-12-10', days: 10 });
  });

  test('rejects inverted and excessively long ranges', () => {
    expect(() => resolveDashboardRange({ from: '2026-12-10', to: '2026-12-01' }, now)).toThrow(AppError);
    expect(() => resolveDashboardRange({ from: '2024-01-01', to: '2026-12-21' }, now)).toThrow(AppError);
  });
});
