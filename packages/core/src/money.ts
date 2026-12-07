/**
 * Money is always stored as an integer number of minor units (e.g. cents)
 * together with an ISO 4217 currency code. Never store or sum floats.
 */
export interface Money {
  amount: number; // integer minor units
  currency: string; // ISO 4217 code, e.g. "USD"
}

const decimalsCache = new Map<string, number>();

/** Number of minor-unit digits for a currency (USD → 2, JPY → 0, KWD → 3). */
export function currencyDecimals(currency: string): number {
  const code = currency.toUpperCase();
  const cached = decimalsCache.get(code);
  if (cached !== undefined) return cached;
  const digits =
    new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  decimalsCache.set(code, digits);
  return digits;
}

let supportedCurrencies: Set<string> | null = null;

/** True for ISO 4217 codes the runtime actually knows (rejects well-formed junk like "ZZZ"). */
export function isValidCurrency(code: string): boolean {
  if (!/^[A-Z]{3}$/.test(code)) return false;
  supportedCurrencies ??= new Set(Intl.supportedValuesOf('currency'));
  return supportedCurrencies.has(code);
}

/**
 * Parse a user-entered decimal string ("1,234.50", "12.5", "-3") into minor units
 * without going through floating point. Returns null for invalid input or
 * input with more precision than the currency allows.
 */
export function parseToMinor(input: string, currency: string): number | null {
  const decimals = currencyDecimals(currency);
  const cleaned = input.trim().replace(/[,\s_]/g, '');
  const match = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return null;
  const [, sign, whole = '', frac = ''] = match;
  if (whole === '' && frac === '') return null;
  if (frac.length > decimals) return null;
  const minorStr = (whole || '0') + frac.padEnd(decimals, '0');
  const value = Number(minorStr);
  if (!Number.isSafeInteger(value)) return null;
  return sign ? -value : value;
}

/** Minor units → plain decimal string suitable for an input field ("1234.50"). */
export function minorToDecimalString(amount: number, currency: string): string {
  assertInteger(amount);
  const decimals = currencyDecimals(currency);
  const negative = amount < 0;
  const digits = Math.abs(amount).toString().padStart(decimals + 1, '0');
  const whole = decimals ? digits.slice(0, -decimals) : digits;
  const frac = decimals ? '.' + digits.slice(-decimals) : '';
  return (negative ? '-' : '') + whole + frac;
}

/** Locale-aware display formatting ("$1,234.50", "₹1,23,450.00"). */
export function formatMoney(
  amount: number,
  currency: string,
  opts: { locale?: string; compact?: boolean; display?: 'symbol' | 'code' } = {},
): string {
  assertInteger(amount);
  const decimals = currencyDecimals(currency);
  const major = amount / 10 ** decimals;
  return new Intl.NumberFormat(opts.locale, {
    style: 'currency',
    currency,
    currencyDisplay: opts.display ?? 'symbol',
    notation: opts.compact ? 'compact' : 'standard',
    maximumFractionDigits: opts.compact ? 1 : decimals,
    minimumFractionDigits: opts.compact ? 0 : decimals,
  }).format(major);
}

/** Round half to even (banker's rounding) to the nearest integer. */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  const EPS = 1e-9;
  if (diff > 0.5 + EPS) return floor + 1;
  if (diff < 0.5 - EPS) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

/**
 * Convert an amount in a transaction currency to the org base currency using the
 * rate captured on the transaction (1 unit of txn currency = fxRate units of base).
 * Handles currencies with different minor-unit precision.
 */
export function toBase(
  amount: number,
  fromCurrency: string,
  baseCurrency: string,
  fxRate: number,
): number {
  assertInteger(amount);
  if (fromCurrency === baseCurrency) return amount;
  if (!(fxRate > 0)) throw new Error(`Invalid fx rate ${fxRate} for ${fromCurrency}→${baseCurrency}`);
  const scale = 10 ** (currencyDecimals(baseCurrency) - currencyDecimals(fromCurrency));
  return roundHalfEven(amount * fxRate * scale);
}

export function sumMinor(values: readonly number[]): number {
  let total = 0;
  for (const v of values) {
    assertInteger(v);
    total += v;
  }
  return total;
}

function assertInteger(value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`Money amounts must be integer minor units, got ${value}`);
  }
}
