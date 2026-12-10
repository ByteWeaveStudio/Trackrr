import { describe, expect, it } from 'vitest';
import { computeFinancials, financialsByProject, lastMonths, monthlyTrend, summarizePeriod } from './finance.ts';
import { billBalance, billStatus, summarizeExpenses, summarizePayables } from './payables.ts';
import { emptyBillForm, emptyExpenseForm, linkSchema, makeBillFormSchema, makeExpenseFormSchema } from './schemas.ts';
import { expenseFromBill, type Bill, type Expense, type Invoice } from './types.ts';

const TODAY = '2026-06-15';
const stamps = { createdAt: null, createdBy: 'u', updatedAt: null, updatedBy: 'u' };

function bill(over: Partial<Bill> = {}): Bill {
  return {
    vendorId: 'v1', projectId: 'p1', reference: 'A-1', description: 'Hosting', category: 'Software & Subscriptions',
    currency: 'INR', fxRateToBase: 1, total: 10000, issueDate: '2026-06-01', dueDate: '2026-06-30',
    attachmentUrl: '', notes: '', status: 'open', expenseId: 'e1', amountPaid: 0, paymentEvent: null, voidedAt: null,
    lastAuditId: 'a', ...stamps, ...over,
  };
}

function expense(over: Partial<Expense> = {}): Expense {
  return {
    description: 'Taxi', amount: 500, currency: 'INR', fxRateToBase: 1, date: '2026-06-02', category: 'Travel',
    projectId: null, vendorId: null, receiptUrl: '', notes: '', billId: null, voided: false, voidedAt: null,
    lastAuditId: 'a', ...stamps, ...over,
  };
}

describe('bill status', () => {
  it('derives unpaid, partial, paid, overdue and void', () => {
    expect(billStatus(bill(), TODAY)).toBe('unpaid');
    expect(billStatus(bill({ amountPaid: 4000 }), TODAY)).toBe('partially_paid');
    expect(billStatus(bill({ amountPaid: 10000 }), TODAY)).toBe('paid');
    expect(billStatus(bill({ dueDate: '2026-06-14' }), TODAY)).toBe('overdue');
    expect(billStatus(bill({ dueDate: '2026-06-14', amountPaid: 10000 }), TODAY)).toBe('paid');
    expect(billStatus(bill({ status: 'void' }), TODAY)).toBe('void');
    expect(billBalance(bill({ amountPaid: 4000 }))).toBe(6000);
    expect(billBalance(bill({ status: 'void' }))).toBe(0);
  });
});

describe('summarizePayables', () => {
  it('rolls up in base currency, splits overdue and due soon, ignores voids', () => {
    const s = summarizePayables(
      [
        bill({ amountPaid: 4000 }), // due in 15 days: outstanding only
        bill({ dueDate: '2026-06-10' }), // overdue
        bill({ dueDate: '2026-06-20', currency: 'USD', fxRateToBase: 80, total: 100 }), // due soon
        bill({ status: 'void' }),
      ],
      'INR',
      TODAY,
    );
    expect(s.billed).toBe(10000 + 10000 + 8000);
    expect(s.paid).toBe(4000);
    expect(s.outstanding).toBe(6000 + 10000 + 8000);
    expect(s.overdue).toBe(10000);
    expect(s.overdueCount).toBe(1);
    expect(s.dueSoon).toBe(8000);
    expect(s.dueSoonCount).toBe(1);
  });
});

describe('summarizeExpenses', () => {
  it('splits direct vs bill-booked costs and groups by category', () => {
    const s = summarizeExpenses(
      [
        expense(),
        expense({ amount: 1500, category: 'Software & Subscriptions', billId: 'b1' }),
        expense({ amount: 10, currency: 'USD', fxRateToBase: 80 }),
        expense({ amount: 99999, voided: true }),
      ],
      'INR',
    );
    expect(s.total).toBe(500 + 1500 + 800);
    expect(s.count).toBe(3);
    expect(s.direct).toBe(1300);
    expect(s.viaBills).toBe(1500);
    expect(s.byCategory).toEqual([
      { category: 'Software & Subscriptions', amount: 1500, count: 1 },
      { category: 'Travel', amount: 1300, count: 2 },
    ]);
  });
});

describe('computeFinancials', () => {
  it('counts a bill once (through its expense) and separates accrual from cash', () => {
    const b = bill({ amountPaid: 4000 });
    const linked: Expense = { ...expense(), ...expenseFromBill(b, 'b1') };
    const inv = {
      status: 'issued', currency: 'INR', fxRateToBase: 1, total: 50000, amountPaid: 20000, dueDate: '2026-06-30',
    } as Invoice;
    const f = computeFinancials({ invoices: [inv], expenses: [linked, expense()], bills: [b] }, 'INR', TODAY);
    expect(f.invoiced).toBe(50000);
    expect(f.costs).toBe(10000 + 500); // bill via its expense + direct taxi, not bill twice
    expect(f.payable).toBe(6000);
    expect(f.paidOut).toBe(500 + 4000);
    expect(f.profit).toBe(50000 - 10500);
    expect(f.cashProfit).toBe(20000 - 4500);
    expect(f.margin).toBeCloseTo(39500 / 50000);
  });

  it('has no margin with nothing invoiced', () => {
    expect(computeFinancials({ invoices: [], expenses: [], bills: [] }, 'INR', TODAY).margin).toBeNull();
  });
});

describe('expense and bill forms', () => {
  it('parses an expense into stored shape', () => {
    const out = makeExpenseFormSchema('INR').parse({
      ...emptyExpenseForm('INR', TODAY),
      description: ' Laptop ', amount: '1,234.50', category: 'Hardware & Equipment', projectId: 'p1',
    });
    expect(out).toMatchObject({ description: 'Laptop', amount: 123450, fxRateToBase: 1, projectId: 'p1', vendorId: null });
  });

  it('needs a rate for foreign currency and a positive amount', () => {
    const r = makeExpenseFormSchema('INR').safeParse({
      ...emptyExpenseForm('USD', TODAY), description: 'x', amount: '0', category: 'Travel', fxRate: '',
    });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['amount', 'fxRate']));
  });

  it('bill total cannot drop below what is already paid', () => {
    const base = { ...emptyBillForm('INR', TODAY), vendorId: 'v1', description: 'Hosting', category: 'Other' };
    expect(makeBillFormSchema('INR', 5000).safeParse({ ...base, total: '40' }).success).toBe(false);
    expect(makeBillFormSchema('INR', 5000).safeParse({ ...base, total: '50' }).success).toBe(true);
    expect(makeBillFormSchema('INR').safeParse({ ...base, total: '50', dueDate: '2026-01-01' }).success).toBe(false);
  });

  it('accepts only https links', () => {
    expect(linkSchema.safeParse('').success).toBe(true);
    expect(linkSchema.safeParse('https://drive.google.com/file/d/abc/view').success).toBe(true);
    expect(linkSchema.safeParse('http://example.com/x').success).toBe(false);
    expect(linkSchema.safeParse('javascript:alert(1)').success).toBe(false);
    expect(linkSchema.safeParse('https://nohost').success).toBe(false);
  });
});

describe('summarizePeriod & monthlyTrend', () => {
  const inv = (id: string, issueDate: string, total: number, over: Partial<Invoice> = {}) =>
    ({ id, status: 'issued', currency: 'INR', fxRateToBase: 1, total, amountPaid: 0, issueDate, dueDate: issueDate, ...over }) as Invoice & { id: string };
  const pay = (over: Record<string, unknown>) =>
    ({ direction: 'in', invoiceId: null, billId: null, amount: 0, currency: 'INR', date: '', voided: false, ...over }) as never;

  const records = {
    invoices: [
      inv('i1', '2026-05-10', 10000),
      inv('i2', '2026-06-02', 100, { currency: 'USD', fxRateToBase: 80 }),
      inv('i3', '2026-06-03', 99999, { status: 'draft' }),
      inv('i4', '2026-06-04', 99999, { status: 'void' }),
    ],
    bills: [{ ...bill({ total: 5000 }), id: 'b1' }],
    expenses: [
      { ...expense(), ...expenseFromBill(bill({ total: 5000, issueDate: '2026-06-01' }), 'b1') },
      expense({ date: '2026-06-05', amount: 700 }),
      expense({ date: '2026-06-06', amount: 9999, voided: true }),
    ],
    payments: [
      pay({ invoiceId: 'i1', amount: 4000, date: '2026-06-01' }),
      pay({ invoiceId: 'i2', amount: 50, currency: 'USD', date: '2026-06-20' }),
      pay({ invoiceId: 'i1', amount: 1000, date: '2026-06-21', voided: true }),
      pay({ direction: 'out', billId: 'b1', amount: 2000, date: '2026-06-25' }),
    ],
  };

  it('splits accrual and cash for a period, ignoring drafts and voids', () => {
    const june = summarizePeriod(records, 'INR', { from: '2026-06-01', to: '2026-06-30' });
    expect(june.revenue).toBe(8000);
    expect(june.costs).toBe(5000 + 700);
    expect(june.profit).toBe(8000 - 5700);
    expect(june.cashIn).toBe(4000 + 4000);
    expect(june.cashOut).toBe(700 + 2000);
    expect(june.netCash).toBe(8000 - 2700);
    expect(summarizePeriod(records, 'INR', null).revenue).toBe(18000);
  });

  it('builds a monthly series ending this month', () => {
    expect(lastMonths('2026-02-15', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
    const t = monthlyTrend(records, 'INR', lastMonths('2026-06-30', 2));
    expect(t.map((p) => [p.month, p.revenue, p.costs])).toEqual([
      ['2026-05', 10000, 0],
      ['2026-06', 8000, 5700],
    ]);
  });
});

describe('financialsByProject', () => {
  it('groups records per project and skips overheads', () => {
    const inv = { status: 'issued', currency: 'INR', fxRateToBase: 1, total: 9000, amountPaid: 0, dueDate: '2026-07-01', projectId: 'p1' } as Invoice;
    const m = financialsByProject({ invoices: [inv], expenses: [expense({ projectId: 'p1', amount: 1000 }), expense({ amount: 50 })], bills: [] }, 'INR', TODAY);
    expect([...m.keys()]).toEqual(['p1']);
    expect(m.get('p1')).toMatchObject({ invoiced: 9000, costs: 1000, profit: 8000 });
  });
});
