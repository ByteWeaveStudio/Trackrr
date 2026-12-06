import { toBase } from './money.ts';

interface Convertible {
  currency: string;
  fxRateToBase: number;
}

/** Sum a money field across records, converted to the org base currency with each record's stored rate. */
export function sumInBase<T extends Convertible>(
  items: readonly T[],
  amountOf: (item: T) => number | null,
  baseCurrency: string,
): number {
  let total = 0;
  for (const item of items) {
    const amount = amountOf(item);
    if (amount == null) continue;
    total += toBase(amount, item.currency, baseCurrency, item.fxRateToBase);
  }
  return total;
}
