import {
  calculateLineTotal,
  centsToMoney,
  MAX_MONEY_CENTS,
  MoneyError,
  moneyToCents,
  normalizeMoney,
  sumMoney,
} from '../../src/utils/money';

describe('Fixed-precision money arithmetic', () => {
  test('converts decimal strings to integer cents without floating point', () => {
    expect(moneyToCents('0.10')).toBe(10n);
    expect(moneyToCents('19.99')).toBe(1999n);
    expect(moneyToCents('30180.00')).toBe(3018000n);
    expect(centsToMoney(moneyToCents('0.10') + moneyToCents('0.20'))).toBe('0.30');
  });

  test('calculates line totals exactly (classic 0.1 + 0.2 style cases)', () => {
    expect(calculateLineTotal(3, '0.10')).toBe('0.30');
    expect(calculateLineTotal(7, '19.99')).toBe('139.93');
    expect(calculateLineTotal(5, '2200.00')).toBe('11000.00');
    expect(calculateLineTotal(4, '180')).toBe('720.00');
  });

  test('sums monetary values without rounding drift', () => {
    expect(sumMoney(['11000.00', '18500.00', '680.00'])).toBe('30180.00');
    expect(sumMoney(['0.10', '0.20', '0.70'])).toBe('1.00');
  });

  test('normalises valid amounts and strips leading zeros', () => {
    expect(normalizeMoney('00042')).toBe('42.00');
    expect(normalizeMoney('12.5')).toBe('12.50');
    expect(normalizeMoney(7.25)).toBe('7.25');
  });

  test('rejects negative, over-precision and non-numeric amounts', () => {
    expect(() => normalizeMoney('-5.00')).toThrow(MoneyError);
    expect(() => normalizeMoney('5.555')).toThrow(MoneyError);
    expect(() => normalizeMoney('ten')).toThrow(MoneyError);
    expect(() => normalizeMoney('')).toThrow(MoneyError);
  });

  test('rejects fractional, zero or negative quantities', () => {
    expect(() => calculateLineTotal(0, '10.00')).toThrow(MoneyError);
    expect(() => calculateLineTotal(-2, '10.00')).toThrow(MoneyError);
    expect(() => calculateLineTotal(1.5, '10.00')).toThrow(MoneyError);
  });

  test('enforces the DECIMAL(12,2) upper bound', () => {
    expect(centsToMoney(MAX_MONEY_CENTS)).toBe('9999999999.99');
    expect(() => normalizeMoney('10000000000.00')).toThrow(MoneyError);
    expect(() => calculateLineTotal(9999, '9999999999.99')).toThrow(MoneyError);
  });
});
