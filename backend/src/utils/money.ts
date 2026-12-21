/**
 * Fixed-precision money helpers. All calculations use BigInt cents — never
 * floating-point arithmetic. API values are decimal strings ("1250.00").
 */
export const MONEY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

/** DECIMAL(12,2) upper bound: 9,999,999,999.99 represented in cents. */
export const MAX_MONEY_CENTS = 999_999_999_999n;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

/**
 * Validate an amount and normalise it to two decimal places.
 * Accepts "120", "120.5", "120.50" or the equivalent JSON number.
 */
export function normalizeMoney(value: string | number): string {
  const raw = typeof value === 'number' ? String(value) : value.trim();
  if (!MONEY_PATTERN.test(raw)) {
    throw new MoneyError('Amount must be a non-negative number with at most two decimal places.');
  }
  const [whole, fraction = ''] = raw.split('.');
  const normalised = `${whole.replace(/^0+(?=\d)/, '')}.${fraction.padEnd(2, '0')}`;
  if (moneyToCents(normalised) > MAX_MONEY_CENTS) {
    throw new MoneyError('Amount exceeds the maximum supported value.');
  }
  return normalised;
}

export function isValidMoney(value: unknown): value is string | number {
  try {
    normalizeMoney(value as string | number);
    return true;
  } catch {
    return false;
  }
}

/** Convert a validated decimal string/number into integer cents (BigInt). */
export function moneyToCents(value: string | number): bigint {
  const raw = typeof value === 'number' ? String(value) : value.trim();
  if (!MONEY_PATTERN.test(raw)) {
    throw new MoneyError('Amount must be a non-negative number with at most two decimal places.');
  }
  const [whole, fraction = ''] = raw.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

/** Convert integer cents (BigInt or decimal string) back into "0.00". */
export function centsToMoney(cents: bigint): string {
  if (cents < 0n) throw new MoneyError('Negative amounts are not allowed.');
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${fraction}`;
}

/** Multiply a unit price by an integer quantity using exact integer math. */
export function calculateLineTotal(quantity: number, unitPrice: string | number): string {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new MoneyError('Quantity must be a positive integer.');
  }
  const totalCents = moneyToCents(unitPrice) * BigInt(quantity);
  if (totalCents > MAX_MONEY_CENTS) {
    throw new MoneyError('Line total exceeds the maximum supported value.');
  }
  return centsToMoney(totalCents);
}

export function sumMoney(values: (string | number)[]): string {
  const total = values.reduce((acc, value) => acc + moneyToCents(value), 0n);
  if (total > MAX_MONEY_CENTS) throw new MoneyError('Total exceeds the maximum supported value.');
  return centsToMoney(total);
}
