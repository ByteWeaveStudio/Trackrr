import { describe, expect, it } from 'vitest';
import {
  addDays,
  computeInvoiceTotals,
  daysOverdue,
  formatInvoiceNumber,
  invoiceBalance,
  invoiceStatus,
  summarizeReceivables,
} from './invoice.ts';
import {
  emptyInvoiceForm,
  invoiceToFormValues,
  makeInvoiceFormSchema,
  makePaymentFormSchema,
  parsePercent,
  parseQuantity,
} from './schemas.ts';
import type { Invoice } from './types.ts';

const TODAY = '2026-06-15';

function inv(over: Partial<Invoice & { id: string }> = {}): Invoice & { id: string } {
  return {
    id: 'i1',
    clientId: 'c1',
    projectId: null,
    currency: 'INR',
    fxRateToBase: 1,
    issueDate: '2026-06-01',
    dueDate: '2026-06-30',
    lineItems: [],
    subtotal: 10000,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    total: 10000,
    notes: '',
    status: 'issued',
    number: 'INV-0001',
    seq: 1,
    amountPaid: 0,
    paymentEvent: null,
    issuedAt: null,
    voidedAt: null,
    lastAuditId: 'a',
    createdAt: null,
    createdBy: 'u',
    updatedAt: null,
    updatedBy: 'u',
    ...over,
  };
}

describe('formatInvoiceNumber', () => {
  it('pads to 4 digits and keeps longer numbers', () => {
    expect(formatInvoiceNumber('INV-', 7)).toBe('INV-0007');
    expect(formatInvoiceNumber('', 12345)).toBe('12345');
  });
});

describe('computeInvoiceTotals', () => {
  it('sums lines, applies discount then tax', () => {
    const t = computeInvoiceTotals(
      [
        { description: 'Design', quantity: 10, unitPrice: 150000 }, // 15,000.00
        { description: 'Hosting', quantity: 1.5, unitPrice: 33333 }, // 499.995 → 500.00 (half-even 49999.5 → 50000)
      ],
      50000,
      18,
    );
    expect(t.lineItems[1].amount).toBe(50000);
    expect(t.subtotal).toBe(1550000);
    expect(t.taxAmount).toBe(270000); // 18% of 15,000.00
    expect(t.total).toBe(1550000 - 50000 + 270000);
  });
});

describe('invoiceStatus & balance', () => {
  it('derives states', () => {
    expect(invoiceStatus(inv({ status: 'draft' }), TODAY)).toBe('draft');
    expect(invoiceStatus(inv({ status: 'void' }), TODAY)).toBe('void');
    expect(invoiceStatus(inv(), TODAY)).toBe('unpaid');
    expect(invoiceStatus(inv({ amountPaid: 4000 }), TODAY)).toBe('partially_paid');
    expect(invoiceStatus(inv({ amountPaid: 10000 }), TODAY)).toBe('paid');
    expect(invoiceStatus(inv({ dueDate: '2026-06-14' }), TODAY)).toBe('overdue');
    expect(invoiceStatus(inv({ dueDate: '2026-06-15' }), TODAY)).toBe('unpaid'); // due today isn't overdue
    expect(invoiceStatus(inv({ dueDate: '2026-06-01', amountPaid: 10000 }), TODAY)).toBe('paid');
  });
  it('balance is zero for void invoices', () => {
    expect(invoiceBalance(inv({ amountPaid: 2500 }))).toBe(7500);
    expect(invoiceBalance(inv({ status: 'void' }))).toBe(0);
  });
});

describe('dates', () => {
  it('adds days and counts overdue days', () => {
    expect(addDays('2026-12-25', 10)).toBe('2027-01-04');
    expect(daysOverdue('2026-06-10', TODAY)).toBe(5);
    expect(daysOverdue('2026-06-20', TODAY)).toBe(0);
  });
});

describe('summarizeReceivables', () => {
  it('rolls up in base currency and ignores drafts and voids', () => {
    const s = summarizeReceivables(
      [
        inv({ id: 'a', amountPaid: 4000 }),
        inv({ id: 'b', dueDate: '2026-06-01' }),
        inv({ id: 'c', currency: 'USD', fxRateToBase: 80, total: 1000, amountPaid: 0 }),
        inv({ id: 'd', status: 'draft' }),
        inv({ id: 'e', status: 'void' }),
      ],
      'INR',
      TODAY,
    );
    expect(s.invoiced).toBe(10000 + 10000 + 80000);
    expect(s.received).toBe(4000);
    expect(s.outstanding).toBe(6000 + 10000 + 80000);
    expect(s.overdue).toBe(10000);
    expect(s.overdueCount).toBe(1);
    expect(s.draftCount).toBe(1);
  });
});

describe('parsers', () => {
  it('parses quantities and percents', () => {
    expect(parseQuantity('2.5')).toBe(2.5);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('1.2345')).toBeNull();
    expect(parsePercent('')).toBe(0);
    expect(parsePercent('18')).toBe(18);
    expect(parsePercent('101')).toBeNull();
    expect(parsePercent('5.555')).toBeNull();
  });
});

describe('invoice form', () => {
  const schema = makeInvoiceFormSchema('INR');
  const base = () => ({
    ...emptyInvoiceForm('INR', TODAY),
    clientId: 'c1',
    lineItems: [{ description: 'Design', quantity: '2', unitPrice: '1,000' }],
    taxRate: '18',
  });

  it('produces stored content with totals', () => {
    const out = schema.parse(base());
    expect(out).toMatchObject({
      clientId: 'c1',
      projectId: null,
      fxRateToBase: 1,
      subtotal: 200000,
      taxAmount: 36000,
      total: 236000,
      dueDate: '2026-06-30',
    });
    expect(out.lineItems[0]).toEqual({ description: 'Design', quantity: 2, unitPrice: 100000, amount: 200000 });
  });

  it('round-trips', () => {
    const out = schema.parse(base());
    expect(schema.parse(invoiceToFormValues(out))).toEqual(out);
  });

  it('rejects bad input', () => {
    expect(schema.safeParse({ ...base(), clientId: '' }).success).toBe(false);
    expect(schema.safeParse({ ...base(), dueDate: '2026-06-01' }).success).toBe(false);
    expect(schema.safeParse({ ...base(), discount: '5000' }).success).toBe(false); // > subtotal
    expect(schema.safeParse({ ...base(), lineItems: [] }).success).toBe(false);
    expect(
      schema.safeParse({ ...base(), lineItems: [{ description: 'Free', quantity: '1', unitPrice: '0' }] }).success,
    ).toBe(false); // zero total
    expect(schema.safeParse({ ...base(), currency: 'USD', fxRate: '' }).success).toBe(false);
  });
});

describe('payment form', () => {
  it('caps at balance and requires positive amounts', () => {
    const schema = makePaymentFormSchema('INR', 50000);
    const ok = { amount: '500', date: TODAY, method: 'upi' as const, reference: '', notes: '' };
    expect(schema.parse(ok).amount).toBe(50000);
    expect(schema.safeParse({ ...ok, amount: '500.01' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, amount: '0' }).success).toBe(false);
  });
});
