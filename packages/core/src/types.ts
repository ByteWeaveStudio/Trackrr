/**
 * Domain types shared across the app (and any future server code).
 * Timestamps are typed loosely here (`unknown`) because the web SDK and the
 * Admin SDK have different Timestamp classes; callers narrow them.
 */

export const ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export interface AuditFields {
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
}

export interface UserProfile {
  displayName: string | null;
  email: string | null;
  defaultOrgId: string | null;
  /** Denormalised list of orgs the user belongs to, for the org switcher. */
  orgs: Record<string, { name: string; role: Role }>;
}

export interface Org extends AuditFields {
  name: string;
  baseCurrency: string;
  timezone: string;
  /** Month number 1–12 when the fiscal year starts. */
  fiscalYearStart: number;
  invoicePrefix: string;
  logoPath: string | null;
  /** "From" details printed on invoices. Optional; '' when unset. */
  billingAddress?: string;
  billingEmail?: string;
  billingPhone?: string;
  taxId?: string;
  paymentInstructions?: string;
}

export interface Member {
  uid: string;
  role: Role;
  email: string | null;
  displayName: string | null;
  joinedAt: unknown;
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Contractors',
  'Software & Subscriptions',
  'Hardware & Equipment',
  'Travel',
  'Marketing',
  'Office & Rent',
  'Professional Services',
  'Other',
] as const;

export type WithId<T> = T & { id: string };

/** Fields every audited record carries; rules pair each write with an audit entry. */
export interface Audited extends AuditFields {
  lastAuditId: string;
  archived: boolean;
}

/** Shared shape of clients and vendors. Optional text fields are '' when empty. */
export interface ContactFields {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  /** Default currency for documents with this party. */
  currency: string;
  notes: string;
}

export type Client = ContactFields & Audited;
export type Vendor = ContactFields & Audited;

export const PROJECT_STATUSES = ['planned', 'active', 'on_hold', 'completed', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: 'Planned',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export interface ProjectFields {
  name: string;
  description: string;
  clientId: string | null;
  currency: string;
  /** 1 unit of `currency` = fxRateToBase units of the org base currency. */
  fxRateToBase: number;
  /** Integer minor units. */
  contractValue: number;
  /** Integer minor units, or null when no budget is set. */
  budget: number | null;
  /** ISO dates (YYYY-MM-DD), timezone-free. */
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
}

export type Project = ProjectFields & Audited;

export const AUDIT_ENTITIES = ['clients', 'vendors', 'projects', 'invoices', 'payments', 'bills', 'expenses'] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];
export type AuditAction = 'create' | 'update' | 'archive' | 'restore' | 'issue' | 'void';

export interface AuditEntry {
  entity: AuditEntity;
  entityId: string;
  action: AuditAction;
  actorUid: string;
  actorName: string | null;
  at: unknown;
  changes: Record<string, { from: unknown; to: unknown }>;
}

// ---------------------------------------------------------------------------
// Receivables
// ---------------------------------------------------------------------------

export interface InvoiceLine {
  description: string;
  /** Up to 3 decimal places. */
  quantity: number;
  /** Integer minor units per unit. */
  unitPrice: number;
  /** Integer minor units: roundHalfEven(quantity × unitPrice). */
  amount: number;
}

/** Fields editable while an invoice is a draft. */
export interface InvoiceContent {
  clientId: string;
  projectId: string | null;
  currency: string;
  fxRateToBase: number;
  issueDate: string;
  dueDate: string;
  lineItems: InvoiceLine[];
  subtotal: number;
  discount: number;
  /** Percentage, 0–100, up to 2 decimals. Applied after discount. */
  taxRate: number;
  taxAmount: number;
  total: number;
  notes: string;
}

export type InvoiceState = 'draft' | 'issued' | 'void';

export interface Invoice extends InvoiceContent, AuditFields {
  status: InvoiceState;
  /** Formatted number (prefix + zero-padded seq); null while draft. */
  number: string | null;
  seq: number | null;
  /** Running total of non-void payments; rules keep it in step with payments. */
  amountPaid: number;
  /** Last payment change: "<paymentId>" or "<paymentId>:void". */
  paymentEvent: string | null;
  issuedAt: unknown;
  voidedAt: unknown;
  lastAuditId: string;
}

/** What users see: stored state plus payment/due-date derived states. */
export type InvoiceStatus = 'draft' | 'unpaid' | 'partially_paid' | 'overdue' | 'paid' | 'void';

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'Draft',
  unpaid: 'Unpaid',
  partially_paid: 'Partially paid',
  overdue: 'Overdue',
  paid: 'Paid',
  void: 'Void',
};

export const PAYMENT_METHODS = ['bank_transfer', 'card', 'upi', 'cash', 'cheque', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'Bank transfer',
  card: 'Card',
  upi: 'UPI',
  cash: 'Cash',
  cheque: 'Cheque',
  other: 'Other',
};

export interface Payment extends AuditFields {
  direction: 'in' | 'out';
  invoiceId: string | null;
  billId: string | null;
  /** Integer minor units, > 0, in the parent document's currency. */
  amount: number;
  currency: string;
  date: string;
  method: PaymentMethod;
  reference: string;
  notes: string;
  voided: boolean;
  voidedAt: unknown;
  lastAuditId: string;
}

// ---------------------------------------------------------------------------
// Payables & expenses
// ---------------------------------------------------------------------------

/**
 * Expenses are the single cost ledger. A direct expense (card, cash…) stands
 * alone; a vendor bill owns exactly one linked expense that mirrors it, so a
 * bill's cost is never counted twice.
 */
export interface ExpenseFields {
  description: string;
  /** Integer minor units, > 0. */
  amount: number;
  currency: string;
  fxRateToBase: number;
  /** ISO date the cost was incurred. */
  date: string;
  category: string;
  projectId: string | null;
  vendorId: string | null;
  /** Link to the receipt (Drive, Dropbox…); '' when none. */
  receiptUrl: string;
  notes: string;
}

export interface Expense extends ExpenseFields, AuditFields {
  /** Set when the expense belongs to a bill; then it is edited through the bill. */
  billId: string | null;
  voided: boolean;
  voidedAt: unknown;
  lastAuditId: string;
}

/** Fields editable on an open bill. */
export interface BillContent {
  vendorId: string;
  projectId: string | null;
  /** The vendor's own invoice number. */
  reference: string;
  description: string;
  category: string;
  currency: string;
  fxRateToBase: number;
  /** Integer minor units, > 0. */
  total: number;
  issueDate: string;
  dueDate: string;
  /** Link to the bill document; '' when none. */
  attachmentUrl: string;
  notes: string;
}

export type BillState = 'open' | 'void';

export interface Bill extends BillContent, AuditFields {
  status: BillState;
  expenseId: string;
  /** Running total of non-void outgoing payments; rules keep it in step. */
  amountPaid: number;
  /** Last payment change: "<paymentId>" or "<paymentId>:void". */
  paymentEvent: string | null;
  voidedAt: unknown;
  lastAuditId: string;
}

export type BillStatus = 'unpaid' | 'partially_paid' | 'overdue' | 'paid' | 'void';

export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  unpaid: 'Unpaid',
  partially_paid: 'Partially paid',
  overdue: 'Overdue',
  paid: 'Paid',
  void: 'Void',
};

/** Which fields of a bill its linked expense copies (rules check the same). */
export function expenseFromBill(bill: BillContent, billId: string, voided = false): ExpenseFields & { billId: string; voided: boolean } {
  return {
    description: bill.description,
    amount: bill.total,
    currency: bill.currency,
    fxRateToBase: bill.fxRateToBase,
    date: bill.issueDate,
    category: bill.category,
    projectId: bill.projectId,
    vendorId: bill.vendorId,
    receiptUrl: bill.attachmentUrl,
    notes: bill.notes,
    billId,
    voided,
  };
}
