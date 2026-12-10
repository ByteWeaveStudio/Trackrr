import { describe, expect, it } from 'vitest';
import { ageingBucket, ageingReport, monthsInRange, recordsWhere, toCsv } from './reports.ts';
import type { LedgerRecords } from './finance.ts';

describe('monthsInRange', () => {
  it('lists every month a range touches, across years', () => {
    expect(monthsInRange({ from: '2025-11-15', to: '2026-02-03' })).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(monthsInRange({ from: '2026-04-01', to: '2026-04-30' })).toEqual(['2026-04']);
  });
});

describe('ageing', () => {
  it('buckets by days past due', () => {
    const t = '2026-06-30';
    expect(ageingBucket('2026-07-01', t)).toBe('current');
    expect(ageingBucket('2026-06-30', t)).toBe('current');
    expect(ageingBucket('2026-06-29', t)).toBe('d1_30');
    expect(ageingBucket('2026-05-31', t)).toBe('d1_30');
    expect(ageingBucket('2026-05-30', t)).toBe('d31_60');
    expect(ageingBucket('2026-04-01', t)).toBe('d61_90');
    expect(ageingBucket('2026-03-31', t)).toBe('d90_plus'); // 91 days
  });

  it('groups by party with totals, largest first, skipping settled items', () => {
    const r = ageingReport(
      [
        { partyId: 'a', dueDate: '2026-07-10', amount: 100 },
        { partyId: 'a', dueDate: '2026-06-01', amount: 50 },
        { partyId: 'b', dueDate: '2026-01-01', amount: 500 },
        { partyId: 'c', dueDate: '2026-01-01', amount: 0 },
      ],
      '2026-06-30',
    );
    expect(r.rows.map((x) => x.id)).toEqual(['b', 'a']);
    expect(r.rows[1]).toMatchObject({ current: 100, d1_30: 50, total: 150, count: 2 });
    expect(r.total).toMatchObject({ current: 100, d1_30: 50, d90_plus: 500, total: 650, count: 3 });
  });
});

describe('recordsWhere', () => {
  const records = {
    invoices: [
      { id: 'i1', projectId: 'p1', clientId: 'c1' },
      { id: 'i2', projectId: null, clientId: 'c2' },
    ],
    bills: [{ id: 'b1', projectId: 'p1' }],
    expenses: [{ projectId: 'p1' }, { projectId: null }],
    payments: [
      { direction: 'in', invoiceId: 'i1', billId: null },
      { direction: 'in', invoiceId: 'i2', billId: null },
      { direction: 'out', invoiceId: null, billId: 'b1' },
    ],
  } as unknown as LedgerRecords;

  it('slices a project with its payments', () => {
    const s = recordsWhere(records, { projectId: 'p1' });
    expect([s.invoices.length, s.bills.length, s.expenses.length, s.payments.length]).toEqual([1, 1, 1, 2]);
  });

  it('slices overheads (no project)', () => {
    const s = recordsWhere(records, { projectId: null });
    expect([s.invoices.length, s.bills.length, s.expenses.length, s.payments.length]).toEqual([1, 0, 1, 1]);
  });

  it('slices a client to receivables only', () => {
    const s = recordsWhere(records, { clientId: 'c2' });
    expect([s.invoices.length, s.bills.length, s.expenses.length, s.payments.length]).toEqual([1, 0, 0, 1]);
  });
});

describe('toCsv', () => {
  it('quotes and neutralises formulas', () => {
    expect(toCsv([['Name', 'Amount'], ['Acme, Inc', 12.5], ['Say "hi"', null], ['=HYPERLINK("x")', -3]])).toBe(
      'Name,Amount\r\n"Acme, Inc",12.5\r\n"Say ""hi""",\r\n"\'=HYPERLINK(""x"")",-3\r\n',
    );
  });
});
