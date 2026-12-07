import { roundHalfEven, toBase } from './money.ts';
import type { Invoice, InvoiceLine, InvoiceStatus, Payment } from './types.ts';

/** Zero-padded invoice number, mirrored by firestore.rules (pad4). */
export function formatInvoiceNumber(prefix: string, seq: number): string {
  return prefix + String(seq).padStart(4, '0');
}

export function lineAmount(quantity: number, unitPrice: number): number {
  return roundHalfEven(quantity * unitPrice);
}

export interface InvoiceTotals {
  lineItems: InvoiceLine[];
  subtotal: number;
  discount: number;
  taxAmount: number;
  total: number;
}

/** Totals from lines; tax applies to (subtotal − discount). All values integer minor units. */
export function computeInvoiceTotals(
  lines: readonly Omit<InvoiceLine, 'amount'>[],
  discount: number,
  taxRate: number,
): InvoiceTotals {
  const lineItems = lines.map((l) => ({ ...l, amount: lineAmount(l.quantity, l.unitPrice) }));
  const subtotal = lineItems.reduce((sum, l) => sum + l.amount, 0);
  const taxable = Math.max(0, subtotal - discount);
  const taxAmount = roundHalfEven((taxable * taxRate) / 100);
  return { lineItems, subtotal, discount, taxAmount, total: subtotal - discount + taxAmount };
}

export function invoiceBalance(invoice: Pick<Invoice, 'total' | 'amountPaid' | 'status'>): number {
  return invoice.status === 'void' ? 0 : Math.max(0, invoice.total - invoice.amountPaid);
}

/** Derived display status. `today` is YYYY-MM-DD in the org's timezone. */
export function invoiceStatus(
  invoice: Pick<Invoice, 'status' | 'total' | 'amountPaid' | 'dueDate'>,
  today: string,
): InvoiceStatus {
  if (invoice.status === 'draft') return 'draft';
  if (invoice.status === 'void') return 'void';
  if (invoice.amountPaid >= invoice.total) return 'paid';
  if (invoice.dueDate < today) return 'overdue';
  return invoice.amountPaid > 0 ? 'partially_paid' : 'unpaid';
}

/** Whole days past due (0 if not overdue). */
export function daysOverdue(dueDate: string, today: string): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86_400_000));
}

/** Add days to an ISO date. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface ReceivableSummary {
  /** Issued, non-void invoice totals. */
  invoiced: number;
  /** Non-void incoming payments. */
  received: number;
  outstanding: number;
  overdue: number;
  overdueCount: number;
  draftCount: number;
}

/**
 * Receivables rolled up in base currency. Payments convert with their
 * invoice's stored rate (realised FX gains/losses are out of scope).
 */
export function summarizeReceivables(
  invoices: readonly (Invoice & { id: string })[],
  baseCurrency: string,
  today: string,
): ReceivableSummary {
  const s: ReceivableSummary = { invoiced: 0, received: 0, outstanding: 0, overdue: 0, overdueCount: 0, draftCount: 0 };
  for (const inv of invoices) {
    if (inv.status === 'draft') {
      s.draftCount++;
      continue;
    }
    if (inv.status === 'void') continue;
    const conv = (n: number) => toBase(n, inv.currency, baseCurrency, inv.fxRateToBase);
    s.invoiced += conv(inv.total);
    s.received += conv(inv.amountPaid);
    const balance = conv(invoiceBalance(inv));
    s.outstanding += balance;
    if (invoiceStatus(inv, today) === 'overdue') {
      s.overdue += balance;
      s.overdueCount++;
    }
  }
  return s;
}

/** Sum of non-void payments for an invoice (cross-check for amountPaid). */
export function paidFromPayments(payments: readonly Pick<Payment, 'amount' | 'voided'>[]): number {
  return payments.reduce((sum, p) => (p.voided ? sum : sum + p.amount), 0);
}


