import { summarizeReceivables } from './invoice.ts';
import { toBase } from './money.ts';
import { summarizeExpenses, summarizePayables } from './payables.ts';
import type { Bill, Expense, Invoice } from './types.ts';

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

export interface Financials {
  /** Issued, non-void invoices. */
  invoiced: number;
  received: number;
  receivable: number;
  overdueReceivable: number;
  /** All non-void expenses, including those booked through bills (accrual cost). */
  costs: number;
  /** Unpaid balance on open bills. */
  payable: number;
  overduePayable: number;
  /** Cash out: direct expenses plus payments made on bills. */
  paidOut: number;
  /** Accrual profit: invoiced − costs. */
  profit: number;
  /** Cash profit: received − paid out. */
  cashProfit: number;
  /** profit / invoiced, or null when nothing is invoiced. */
  margin: number | null;
}

/**
 * Accrual and cash figures for any slice of records (an org, a project, a
 * client, a period), all converted to base currency with each record's rate.
 */
export function computeFinancials(
  records: { invoices: readonly Invoice[]; expenses: readonly Expense[]; bills: readonly Bill[] },
  baseCurrency: string,
  today: string,
): Financials {
  const rec = summarizeReceivables(records.invoices as (Invoice & { id: string })[], baseCurrency, today);
  const pay = summarizePayables(records.bills, baseCurrency, today);
  const exp = summarizeExpenses(records.expenses, baseCurrency);
  const paidOut = exp.direct + pay.paid;
  const profit = rec.invoiced - exp.total;
  return {
    invoiced: rec.invoiced,
    received: rec.received,
    receivable: rec.outstanding,
    overdueReceivable: rec.overdue,
    costs: exp.total,
    payable: pay.outstanding,
    overduePayable: pay.overdue,
    paidOut,
    profit,
    cashProfit: rec.received - paidOut,
    margin: rec.invoiced > 0 ? profit / rec.invoiced : null,
  };
}
