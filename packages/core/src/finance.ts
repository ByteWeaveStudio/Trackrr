import { summarizeReceivables } from './invoice.ts';
import { toBase } from './money.ts';
import { summarizeExpenses, summarizePayables } from './payables.ts';
import { inRange, type DateRange } from './dates.ts';
import type { Bill, Expense, Invoice, Payment } from './types.ts';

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

export interface LedgerRecords {
  invoices: readonly (Invoice & { id: string })[];
  expenses: readonly Expense[];
  bills: readonly (Bill & { id: string })[];
  payments: readonly Payment[];
}

export interface PeriodSummary {
  /** Issued, non-void invoices dated in the period. */
  revenue: number;
  /** Non-void expenses dated in the period (bills via their expense). */
  costs: number;
  profit: number;
  margin: number | null;
  /** Payments received in the period. */
  cashIn: number;
  /** Bill payments made plus direct expenses paid in the period. */
  cashOut: number;
  netCash: number;
}

/**
 * Accrual and cash totals for one date range (null = all time). Payments
 * convert with their invoice's or bill's stored rate, like everywhere else.
 */
export function summarizePeriod(
  records: LedgerRecords,
  baseCurrency: string,
  range: DateRange | null,
): PeriodSummary {
  const invoiceById = new Map(records.invoices.map((i) => [i.id, i]));
  const billById = new Map(records.bills.map((b) => [b.id, b]));
  let revenue = 0;
  let costs = 0;
  let cashIn = 0;
  let cashOut = 0;
  for (const inv of records.invoices) {
    if (inv.status === 'issued' && inRange(inv.issueDate, range)) {
      revenue += toBase(inv.total, inv.currency, baseCurrency, inv.fxRateToBase);
    }
  }
  for (const e of records.expenses) {
    if (e.voided || !inRange(e.date, range)) continue;
    const amount = toBase(e.amount, e.currency, baseCurrency, e.fxRateToBase);
    costs += amount;
    if (!e.billId) cashOut += amount;
  }
  for (const p of records.payments) {
    if (p.voided || !inRange(p.date, range)) continue;
    const parent = p.direction === 'in' ? invoiceById.get(p.invoiceId ?? '') : billById.get(p.billId ?? '');
    if (!parent) continue;
    const amount = toBase(p.amount, parent.currency, baseCurrency, parent.fxRateToBase);
    if (p.direction === 'in') cashIn += amount;
    else cashOut += amount;
  }
  const profit = revenue - costs;
  return { revenue, costs, profit, margin: revenue > 0 ? profit / revenue : null, cashIn, cashOut, netCash: cashIn - cashOut };
}

/** The `count` calendar months ending with today's month, oldest first, as YYYY-MM. */
export function lastMonths(today: string, count: number): string[] {
  const [y, m] = today.split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (count - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

export interface MonthPoint extends PeriodSummary {
  /** YYYY-MM */
  month: string;
}

export function monthlyTrend(
  records: LedgerRecords,
  baseCurrency: string,
  months: readonly string[],
): MonthPoint[] {
  return months.map((month) => {
    const [y, m] = month.split('-').map(Number) as [number, number];
    const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    return { month, ...summarizePeriod(records, baseCurrency, { from: `${month}-01`, to }) };
  });
}

/** computeFinancials for every project that has any records, keyed by project id. */
export function financialsByProject(
  records: { invoices: readonly Invoice[]; expenses: readonly Expense[]; bills: readonly Bill[] },
  baseCurrency: string,
  today: string,
): Map<string, Financials> {
  const groups = new Map<string, { invoices: Invoice[]; expenses: Expense[]; bills: Bill[] }>();
  const group = (id: string) => {
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { invoices: [], expenses: [], bills: [] }));
    return g;
  };
  for (const i of records.invoices) if (i.projectId) group(i.projectId).invoices.push(i);
  for (const e of records.expenses) if (e.projectId) group(e.projectId).expenses.push(e);
  for (const b of records.bills) if (b.projectId) group(b.projectId).bills.push(b);
  return new Map([...groups].map(([id, g]) => [id, computeFinancials(g, baseCurrency, today)]));
}
