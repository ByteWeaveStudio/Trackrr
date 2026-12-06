/** Currencies offered in pickers. Any valid ISO 4217 code is still accepted. */
export const COMMON_CURRENCIES = [
  'USD', 'EUR', 'GBP', 'INR', 'AUD', 'CAD', 'SGD', 'AED', 'JPY', 'CHF',
  'NZD', 'ZAR', 'HKD', 'SEK', 'NOK', 'DKK', 'BRL', 'MXN', 'SAR', 'MYR',
] as const;

export function currencyName(code: string, locale = 'en'): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}
