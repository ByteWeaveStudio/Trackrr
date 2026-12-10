import { toBase } from './money.ts';
import type { Bill, BillStatus, Expense } from './types.ts';

export function billBalance(bill: Pick<Bill, 'total' | 'amountPaid' | 'status'>): number {
  return bill.status === 'void' ? 0 : Math.max(0, bill.total - bill.amountPaid);
}

/** Derived display status. `today` is YYYY-MM-DD in the org's timezone. */
export function billStatus(bill: Pick<Bill, 'status' | 'total' | 'amountPaid' | 'dueDate'>, today: string): BillStatus {
  if (bill.status === 'void') return 'void';
  if (bill.amountPaid >= bill.total) return 'paid';
  if (bill.dueDate < today) return 'overdue';
  return bill.amountPaid > 0 ? 'partially_paid' : 'unpaid';
}

export interface PayableSummary {
  /** Open (non-void) bill totals. */
  billed: number;
  paid: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  /** Unpaid balance due within the next `soonDays` days (not yet overdue). */
  dueSoon: number;
  dueSoonCount: number;
}

/** Payables rolled up in base currency using each bill's stored rate. */
export function summarizePayables(
  bills: readonly Bill[],
  baseCurrency: string,
  today: string,
  soonDays = 7,
): PayableSummary {
  const soonLimit = new Date(`${today}T00:00:00Z`);
  soonLimit.setUTCDate(soonLimit.getUTCDate() + soonDays);
  const soon = soonLimit.toISOString().slice(0, 10);
  const s: PayableSummary = { billed: 0, paid: 0, outstanding: 0, overdue: 0, overdueCount: 0, dueSoon: 0, dueSoonCount: 0 };
  for (const bill of bills) {
    if (bill.status === 'void') continue;
    const conv = (n: number) => toBase(n, bill.currency, baseCurrency, bill.fxRateToBase);
    s.billed += conv(bill.total);
    s.paid += conv(bill.amountPaid);
    const balance = conv(billBalance(bill));
    s.outstanding += balance;
    const status = billStatus(bill, today);
    if (status === 'overdue') {
      s.overdue += balance;
      s.overdueCount++;
    } else if (balance > 0 && bill.dueDate <= soon) {
      s.dueSoon += balance;
      s.dueSoonCount++;
    }
  }
  return s;
}

export interface CategoryTotal {
  category: string;
  amount: number;
  count: number;
}

export interface ExpenseSummary {
  /** Non-void expenses in base currency. */
  total: number;
  count: number;
  /** Paid directly (no bill): money that already left. */
  direct: number;
  /** Booked through vendor bills (may still be unpaid). */
  viaBills: number;
  /** Largest first. */
  byCategory: CategoryTotal[];
}

export function summarizeExpenses(expenses: readonly Expense[], baseCurrency: string): ExpenseSummary {
  const s: ExpenseSummary = { total: 0, count: 0, direct: 0, viaBills: 0, byCategory: [] };
  const cats = new Map<string, CategoryTotal>();
  for (const e of expenses) {
    if (e.voided) continue;
    const amount = toBase(e.amount, e.currency, baseCurrency, e.fxRateToBase);
    s.total += amount;
    s.count++;
    if (e.billId) s.viaBills += amount;
    else s.direct += amount;
    const c = cats.get(e.category) ?? { category: e.category, amount: 0, count: 0 };
    c.amount += amount;
    c.count++;
    cats.set(e.category, c);
  }
  s.byCategory = [...cats.values()].sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
  return s;
}
