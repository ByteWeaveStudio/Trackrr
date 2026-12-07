import { COMMON_CURRENCIES, formatIsoDate } from '@trackrr/core'

/** Currency picker options: the given codes first (base, existing), then common ones. */
export function currencyOptions(...extra: (string | undefined)[]): string[] {
  return Array.from(new Set([...extra.filter((c): c is string => !!c), ...COMMON_CURRENCIES]))
}

export function dateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '—'
  if (start && !end) return `From ${formatIsoDate(start)}`
  if (!start && end) return `Until ${formatIsoDate(end)}`
  return `${formatIsoDate(start)} – ${formatIsoDate(end)}`
}
