import { z } from 'zod';
import { isIsoDate } from './dates.ts';
import { addDays, computeInvoiceTotals, lineAmount } from './invoice.ts';
import { isValidCurrency, minorToDecimalString, parseToMinor } from './money.ts';
import {
  PAYMENT_METHODS,
  PROJECT_STATUSES,
  type BillContent,
  type ContactFields,
  type ExpenseFields,
  type InvoiceContent,
  type ProjectFields,
} from './types.ts';

export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(isValidCurrency, 'Unsupported currency code');

export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Unknown timezone');

/** Input for creating an organization (onboarding form + createOrganization). */
export const createOrgInputSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  baseCurrency: currencySchema,
  timezone: timezoneSchema,
});
export type CreateOrgInput = z.infer<typeof createOrgInputSchema>;

// ---------------------------------------------------------------------------
// Form schemas. Forms work with strings; each schema's output is exactly the
// shape stored in Firestore (minus stamps), so `values` can be written as-is.
// ---------------------------------------------------------------------------

const text = (max: number) => z.string().trim().max(max, `Keep it under ${max} characters`);

export const contactFormSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
  contactName: text(120),
  email: text(200).refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email'),
  phone: text(40),
  address: text(500),
  taxId: text(60),
  currency: currencySchema,
  notes: text(2000),
});
export type ContactFormInput = z.input<typeof contactFormSchema>;

export function contactToFormValues(c: ContactFields): ContactFormInput {
  return {
    name: c.name,
    contactName: c.contactName,
    email: c.email,
    phone: c.phone,
    address: c.address,
    taxId: c.taxId,
    currency: c.currency,
    notes: c.notes,
  };
}

export function emptyContactForm(currency: string): ContactFormInput {
  return { name: '', contactName: '', email: '', phone: '', address: '', taxId: '', currency, notes: '' };
}

/** Parse an exchange-rate string; null if not a positive finite number. Rounded to 6 dp. */
export function parseFxRate(input: string): number | null {
  const n = Number(input.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 1e6) / 1e6;
}

export function makeProjectFormSchema(baseCurrency: string) {
  return z
    .object({
      name: z.string().trim().min(1, 'Name is required').max(120, 'Keep it under 120 characters'),
      description: text(2000),
      clientId: z.string(),
      currency: currencySchema,
      fxRate: z.string().trim(),
      contractValue: z.string().trim(),
      budget: z.string().trim(),
      startDate: z.string(),
      endDate: z.string(),
      status: z.enum(PROJECT_STATUSES),
    })
    .superRefine((v, ctx) => {
      const money = (field: 'contractValue' | 'budget', required: boolean) => {
        if (v[field] === '') {
          if (required) ctx.addIssue({ code: 'custom', path: [field], message: 'Enter an amount (0 is fine)' });
          return;
        }
        const minor = parseToMinor(v[field], v.currency);
        if (minor === null) ctx.addIssue({ code: 'custom', path: [field], message: `Enter a valid ${v.currency} amount` });
        else if (minor < 0) ctx.addIssue({ code: 'custom', path: [field], message: "Amount can't be negative" });
      };
      money('contractValue', true);
      money('budget', false);
      if (v.currency !== baseCurrency && parseFxRate(v.fxRate) === null) {
        ctx.addIssue({ code: 'custom', path: ['fxRate'], message: 'Enter the exchange rate' });
      }
      for (const f of ['startDate', 'endDate'] as const) {
        if (v[f] !== '' && !isIsoDate(v[f])) ctx.addIssue({ code: 'custom', path: [f], message: 'Enter a valid date' });
      }
      if (v.startDate && v.endDate && v.endDate < v.startDate) {
        ctx.addIssue({ code: 'custom', path: ['endDate'], message: "End date can't be before the start date" });
      }
    })
    .transform(
      (v): ProjectFields => ({
        name: v.name,
        description: v.description,
        clientId: v.clientId || null,
        currency: v.currency,
        fxRateToBase: v.currency === baseCurrency ? 1 : parseFxRate(v.fxRate)!,
        contractValue: parseToMinor(v.contractValue, v.currency)!,
        budget: v.budget === '' ? null : parseToMinor(v.budget, v.currency)!,
        startDate: v.startDate || null,
        endDate: v.endDate || null,
        status: v.status,
      }),
    );
}
export type ProjectFormInput = z.input<ReturnType<typeof makeProjectFormSchema>>;

export function projectToFormValues(p: ProjectFields): ProjectFormInput {
  return {
    name: p.name,
    description: p.description,
    clientId: p.clientId ?? '',
    currency: p.currency,
    fxRate: String(p.fxRateToBase),
    contractValue: minorToDecimalString(p.contractValue, p.currency),
    budget: p.budget === null ? '' : minorToDecimalString(p.budget, p.currency),
    startDate: p.startDate ?? '',
    endDate: p.endDate ?? '',
    status: p.status,
  };
}

export function emptyProjectForm(currency: string): ProjectFormInput {
  return {
    name: '',
    description: '',
    clientId: '',
    currency,
    fxRate: '1',
    contractValue: '',
    budget: '',
    startDate: '',
    endDate: '',
    status: 'active',
  };
}

export const orgSettingsSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(80, 'Name is too long'),
  timezone: timezoneSchema,
  fiscalYearStart: z.coerce.number<string>().int().min(1).max(12),
  invoicePrefix: z
    .string()
    .trim()
    .max(12, 'Keep it under 12 characters')
    .regex(/^[A-Za-z0-9\-/_.#]*$/, 'Use letters, numbers and - / _ . # only'),
});
export type OrgSettingsInput = z.input<typeof orgSettingsSchema>;

export const categoryNameSchema = z.string().trim().min(1, 'Enter a name').max(60, 'Keep it under 60 characters');

// ---------------------------------------------------------------------------
// Invoices & payments
// ---------------------------------------------------------------------------

/** Quantity with up to 3 decimals, > 0. */
export function parseQuantity(input: string): number | null {
  const s = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,3})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 1_000_000 ? n : null;
}

/** Percentage 0–100 with up to 2 decimals; '' means 0. */
export function parsePercent(input: string): number | null {
  const s = input.trim();
  if (s === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n <= 100 ? n : null;
}

const invoiceLineInput = z.object({
  description: z.string().trim().min(1, 'Describe the item').max(500, 'Keep it under 500 characters'),
  quantity: z.string(),
  unitPrice: z.string(),
});

export function makeInvoiceFormSchema(baseCurrency: string) {
  return z
    .object({
      clientId: z.string().min(1, 'Choose a client'),
      projectId: z.string(),
      currency: currencySchema,
      fxRate: z.string().trim(),
      issueDate: z.string(),
      dueDate: z.string(),
      lineItems: z.array(invoiceLineInput).min(1, 'Add at least one line').max(50, 'Up to 50 lines'),
      discount: z.string().trim(),
      taxRate: z.string().trim(),
      notes: text(2000),
    })
    .superRefine((v, ctx) => {
      if (v.currency !== baseCurrency && parseFxRate(v.fxRate) === null) {
        ctx.addIssue({ code: 'custom', path: ['fxRate'], message: 'Enter the exchange rate' });
      }
      if (!isIsoDate(v.issueDate)) ctx.addIssue({ code: 'custom', path: ['issueDate'], message: 'Enter a valid date' });
      if (!isIsoDate(v.dueDate)) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Enter a valid date' });
      else if (isIsoDate(v.issueDate) && v.dueDate < v.issueDate) {
        ctx.addIssue({ code: 'custom', path: ['dueDate'], message: "Due date can't be before the issue date" });
      }
      let subtotal = 0;
      let linesValid = true;
      v.lineItems.forEach((l, i) => {
        const q = parseQuantity(l.quantity);
        const p = parseToMinor(l.unitPrice, v.currency);
        if (q === null) {
          linesValid = false;
          ctx.addIssue({ code: 'custom', path: ['lineItems', i, 'quantity'], message: 'Invalid quantity' });
        }
        if (p === null || p < 0) {
          linesValid = false;
          ctx.addIssue({ code: 'custom', path: ['lineItems', i, 'unitPrice'], message: 'Invalid price' });
        }
        if (q !== null && p !== null) subtotal += lineAmount(q, p);
      });
      const discount = v.discount === '' ? 0 : parseToMinor(v.discount, v.currency);
      if (discount === null || discount < 0) {
        ctx.addIssue({ code: 'custom', path: ['discount'], message: 'Invalid amount' });
      } else if (linesValid && discount > subtotal) {
        ctx.addIssue({ code: 'custom', path: ['discount'], message: "Discount can't exceed the subtotal" });
      }
      const taxRate = parsePercent(v.taxRate);
      if (taxRate === null) ctx.addIssue({ code: 'custom', path: ['taxRate'], message: '0–100, up to 2 decimals' });
      if (linesValid && discount !== null && taxRate !== null) {
        const { total } = computeInvoiceTotals(
          v.lineItems.map((l) => ({ description: l.description, quantity: parseQuantity(l.quantity)!, unitPrice: parseToMinor(l.unitPrice, v.currency)! })),
          discount,
          taxRate,
        );
        if (total <= 0) ctx.addIssue({ code: 'custom', path: ['lineItems'], message: 'The invoice total must be more than zero' });
      }
    })
    .transform((v): InvoiceContent => {
      const totals = computeInvoiceTotals(
        v.lineItems.map((l) => ({
          description: l.description,
          quantity: parseQuantity(l.quantity)!,
          unitPrice: parseToMinor(l.unitPrice, v.currency)!,
        })),
        v.discount === '' ? 0 : parseToMinor(v.discount, v.currency)!,
        parsePercent(v.taxRate)!,
      );
      return {
        clientId: v.clientId,
        projectId: v.projectId || null,
        currency: v.currency,
        fxRateToBase: v.currency === baseCurrency ? 1 : parseFxRate(v.fxRate)!,
        issueDate: v.issueDate,
        dueDate: v.dueDate,
        lineItems: totals.lineItems,
        subtotal: totals.subtotal,
        discount: totals.discount,
        taxRate: parsePercent(v.taxRate)!,
        taxAmount: totals.taxAmount,
        total: totals.total,
        notes: v.notes,
      };
    });
}
export type InvoiceFormInput = z.input<ReturnType<typeof makeInvoiceFormSchema>>;

export function emptyInvoiceLine(): InvoiceFormInput['lineItems'][number] {
  return { description: '', quantity: '1', unitPrice: '' };
}

export function emptyInvoiceForm(currency: string, today: string, dueInDays = 15): InvoiceFormInput {
  return {
    clientId: '',
    projectId: '',
    currency,
    fxRate: '1',
    issueDate: today,
    dueDate: addDays(today, dueInDays),
    lineItems: [emptyInvoiceLine()],
    discount: '',
    taxRate: '',
    notes: '',
  };
}

export function invoiceToFormValues(inv: InvoiceContent): InvoiceFormInput {
  return {
    clientId: inv.clientId,
    projectId: inv.projectId ?? '',
    currency: inv.currency,
    fxRate: String(inv.fxRateToBase),
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    lineItems: inv.lineItems.map((l) => ({
      description: l.description,
      quantity: String(l.quantity),
      unitPrice: minorToDecimalString(l.unitPrice, inv.currency),
    })),
    discount: inv.discount ? minorToDecimalString(inv.discount, inv.currency) : '',
    taxRate: inv.taxRate ? String(inv.taxRate) : '',
    notes: inv.notes,
  };
}

export function makePaymentFormSchema(currency: string, balance: number) {
  return z
    .object({
      amount: z.string().trim(),
      date: z.string(),
      method: z.enum(PAYMENT_METHODS),
      reference: text(120),
      notes: text(1000),
    })
    .superRefine((v, ctx) => {
      const amount = parseToMinor(v.amount, currency);
      if (amount === null || amount <= 0) ctx.addIssue({ code: 'custom', path: ['amount'], message: `Enter a ${currency} amount` });
      else if (amount > balance) ctx.addIssue({ code: 'custom', path: ['amount'], message: "Can't exceed the balance due" });
      if (!isIsoDate(v.date)) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Enter a valid date' });
    })
    .transform((v) => ({ ...v, amount: parseToMinor(v.amount, currency)! }));
}
export type PaymentFormInput = z.input<ReturnType<typeof makePaymentFormSchema>>;
export type PaymentFormOutput = z.output<ReturnType<typeof makePaymentFormSchema>>;

export const billingSettingsSchema = z.object({
  billingAddress: text(500),
  billingEmail: text(200).refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email'),
  billingPhone: text(40),
  taxId: text(60),
  paymentInstructions: text(1000),
});
export type BillingSettingsInput = z.input<typeof billingSettingsSchema>;

// ---------------------------------------------------------------------------
// Expenses & bills
// ---------------------------------------------------------------------------

/** '' or an https:// link (receipts and bills live in the user's own storage). */
export const linkSchema = z
  .string()
  .trim()
  .max(1000, 'Link is too long')
  .refine((v) => v === '' || /^https:\/\/[^\s/?#]+\.[^\s/?#]+(?:[/?#]\S*)?$/.test(v), 'Use a full https:// link');

const moneyFields = (
  v: { currency: string; fxRate: string },
  baseCurrency: string,
  ctx: z.RefinementCtx,
  field: string,
  value: string,
  min = 1,
) => {
  const minor = parseToMinor(value, v.currency);
  if (minor === null || minor <= 0) ctx.addIssue({ code: 'custom', path: [field], message: `Enter a ${v.currency} amount` });
  else if (minor < min) ctx.addIssue({ code: 'custom', path: [field], message: "Can't be less than what's already been paid" });
  if (v.currency !== baseCurrency && parseFxRate(v.fxRate) === null) {
    ctx.addIssue({ code: 'custom', path: ['fxRate'], message: 'Enter the exchange rate' });
  }
};

export function makeExpenseFormSchema(baseCurrency: string) {
  return z
    .object({
      description: z.string().trim().min(1, 'What was it for?').max(200, 'Keep it under 200 characters'),
      amount: z.string().trim(),
      currency: currencySchema,
      fxRate: z.string().trim(),
      date: z.string(),
      category: z.string().trim().min(1, 'Choose a category').max(60),
      projectId: z.string(),
      vendorId: z.string(),
      receiptUrl: linkSchema,
      notes: text(1000),
    })
    .superRefine((v, ctx) => {
      moneyFields(v, baseCurrency, ctx, 'amount', v.amount);
      if (!isIsoDate(v.date)) ctx.addIssue({ code: 'custom', path: ['date'], message: 'Enter a valid date' });
    })
    .transform(
      (v): ExpenseFields => ({
        description: v.description,
        amount: parseToMinor(v.amount, v.currency)!,
        currency: v.currency,
        fxRateToBase: v.currency === baseCurrency ? 1 : parseFxRate(v.fxRate)!,
        date: v.date,
        category: v.category,
        projectId: v.projectId || null,
        vendorId: v.vendorId || null,
        receiptUrl: v.receiptUrl,
        notes: v.notes,
      }),
    );
}
export type ExpenseFormInput = z.input<ReturnType<typeof makeExpenseFormSchema>>;

export function emptyExpenseForm(currency: string, today: string): ExpenseFormInput {
  return {
    description: '',
    amount: '',
    currency,
    fxRate: '1',
    date: today,
    category: '',
    projectId: '',
    vendorId: '',
    receiptUrl: '',
    notes: '',
  };
}

export function expenseToFormValues(e: ExpenseFields): ExpenseFormInput {
  return {
    description: e.description,
    amount: minorToDecimalString(e.amount, e.currency),
    currency: e.currency,
    fxRate: String(e.fxRateToBase),
    date: e.date,
    category: e.category,
    projectId: e.projectId ?? '',
    vendorId: e.vendorId ?? '',
    receiptUrl: e.receiptUrl,
    notes: e.notes,
  };
}

/** `minTotal`: amount already paid on the bill; the total can't go below it. */
export function makeBillFormSchema(baseCurrency: string, minTotal = 0) {
  return z
    .object({
      vendorId: z.string().min(1, 'Choose a vendor'),
      projectId: z.string(),
      reference: text(60),
      description: z.string().trim().min(1, 'What is this bill for?').max(200, 'Keep it under 200 characters'),
      category: z.string().trim().min(1, 'Choose a category').max(60),
      currency: currencySchema,
      fxRate: z.string().trim(),
      total: z.string().trim(),
      issueDate: z.string(),
      dueDate: z.string(),
      attachmentUrl: linkSchema,
      notes: text(1000),
    })
    .superRefine((v, ctx) => {
      moneyFields(v, baseCurrency, ctx, 'total', v.total, Math.max(1, minTotal));
      if (!isIsoDate(v.issueDate)) ctx.addIssue({ code: 'custom', path: ['issueDate'], message: 'Enter a valid date' });
      if (!isIsoDate(v.dueDate)) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Enter a valid date' });
      else if (isIsoDate(v.issueDate) && v.dueDate < v.issueDate) {
        ctx.addIssue({ code: 'custom', path: ['dueDate'], message: "Due date can't be before the bill date" });
      }
    })
    .transform(
      (v): BillContent => ({
        vendorId: v.vendorId,
        projectId: v.projectId || null,
        reference: v.reference,
        description: v.description,
        category: v.category,
        currency: v.currency,
        fxRateToBase: v.currency === baseCurrency ? 1 : parseFxRate(v.fxRate)!,
        total: parseToMinor(v.total, v.currency)!,
        issueDate: v.issueDate,
        dueDate: v.dueDate,
        attachmentUrl: v.attachmentUrl,
        notes: v.notes,
      }),
    );
}
export type BillFormInput = z.input<ReturnType<typeof makeBillFormSchema>>;

export function emptyBillForm(currency: string, today: string, dueInDays = 15): BillFormInput {
  return {
    vendorId: '',
    projectId: '',
    reference: '',
    description: '',
    category: '',
    currency,
    fxRate: '1',
    total: '',
    issueDate: today,
    dueDate: addDays(today, dueInDays),
    attachmentUrl: '',
    notes: '',
  };
}

export function billToFormValues(b: BillContent): BillFormInput {
  return {
    vendorId: b.vendorId,
    projectId: b.projectId ?? '',
    reference: b.reference,
    description: b.description,
    category: b.category,
    currency: b.currency,
    fxRate: String(b.fxRateToBase),
    total: minorToDecimalString(b.total, b.currency),
    issueDate: b.issueDate,
    dueDate: b.dueDate,
    attachmentUrl: b.attachmentUrl,
    notes: b.notes,
  };
}
