/**
 * Exact money helpers for display and client-side previews. Arithmetic is done
 * in BigInt cents, mirroring the backend so previews never suffer float drift.
 */
const PATTERN = /^\d{1,10}(\.\d{1,2})?$/;

export function moneyToCents(value: string | number): bigint {
  const raw = typeof value === 'number' ? String(value) : value.trim();
  if (!PATTERN.test(raw)) throw new Error('Invalid amount');
  const [whole, fraction = ''] = raw.split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

export function centsToMoney(cents: bigint): string {
  const whole = cents / 100n;
  const fraction = (cents % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${fraction}`;
}

export function lineTotalCents(quantity: number, unitPrice: string): bigint | null {
  try {
    if (!Number.isInteger(quantity) || quantity <= 0) return null;
    return moneyToCents(unitPrice) * BigInt(quantity);
  } catch {
    return null;
  }
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'CNY',
  currencyDisplay: 'narrowSymbol',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Format a decimal money string as CNY, e.g. "3450.30" → "¥3,450.30". */
export function formatMoney(value: string | number | null | undefined, options: { compact?: boolean } = {}): string {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return '—';
  if (options.compact && Math.abs(numeric) >= 100_000) {
    return `¥${(numeric / 1000).toFixed(1)}k`;
  }
  return currencyFormatter.format(numeric);
}

/** Format a possibly-negative delta using exact cents. */
export function formatSignedMoney(value: string): string {
  try {
    const negative = value.trim().startsWith('-');
    const cents = moneyToCents(negative ? value.trim().slice(1) : value);
    return `${negative ? '−' : '+'}${formatMoney(centsToMoney(cents))}`;
  } catch {
    return formatMoney(value);
  }
}
