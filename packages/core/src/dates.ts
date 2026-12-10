/** Date-only values are stored as ISO strings (YYYY-MM-DD) to avoid timezone drift. */
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Format an ISO date for display without shifting it through local time. */
export function formatIsoDate(value: string | null, locale?: string): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  );
}

/** Today's date (YYYY-MM-DD) in the given IANA timezone. */
export function todayInTimezone(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const PERIODS = ['this_month', 'last_month', 'this_quarter', 'this_fy', 'last_fy', 'all'] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  this_month: 'This month',
  last_month: 'Last month',
  this_quarter: 'This quarter',
  this_fy: 'This fiscal year',
  last_fy: 'Last fiscal year',
  all: 'All time',
};

export interface DateRange {
  /** Inclusive ISO dates. */
  from: string;
  to: string;
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
/** Last day of month m (1–12) of year y, also correct when m overflows. */
const monthEnd = (y: number, m: number) => iso(y, m + 1, 0);

/**
 * Date range for a named period relative to `today` (YYYY-MM-DD in the org's
 * timezone). Fiscal years start on the 1st of `fiscalYearStart` (1–12).
 * Returns null for 'all'.
 */
export function periodRange(period: Period, today: string, fiscalYearStart = 1): DateRange | null {
  const [y, m] = today.split('-').map(Number) as [number, number];
  switch (period) {
    case 'this_month':
      return { from: iso(y, m, 1), to: monthEnd(y, m) };
    case 'last_month':
      return { from: iso(y, m - 1, 1), to: monthEnd(y, m - 1) };
    case 'this_quarter': {
      const qStart = Math.floor((m - 1) / 3) * 3 + 1;
      return { from: iso(y, qStart, 1), to: monthEnd(y, qStart + 2) };
    }
    case 'this_fy':
    case 'last_fy': {
      const startYear = (m >= fiscalYearStart ? y : y - 1) - (period === 'last_fy' ? 1 : 0);
      return { from: iso(startYear, fiscalYearStart, 1), to: monthEnd(startYear + 1, fiscalYearStart - 1) };
    }
    case 'all':
      return null;
  }
}

export function inRange(date: string, range: DateRange | null): boolean {
  return range === null || (date >= range.from && date <= range.to);
}
