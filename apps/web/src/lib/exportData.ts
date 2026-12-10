import {
  BILL_STATUS_LABELS,
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PROJECT_STATUS_LABELS,
  billBalance,
  billStatus,
  invoiceBalance,
  invoiceStatus,
  minorToDecimalString,
  toBase,
  type Member,
  type WithId,
} from '@trackrr/core'
import type { ActiveOrg } from '@/org/OrgProvider'
import type { useOrgData } from '@/org/OrgDataProvider'

type OrgData = ReturnType<typeof useOrgData>
type Row = (string | number | null)[]

export const EXPORTS = ['invoices', 'payments', 'bills', 'expenses', 'projects', 'clients', 'vendors'] as const
export type ExportKind = (typeof EXPORTS)[number]
export const EXPORT_LABELS: Record<ExportKind, string> = {
  invoices: 'Invoices',
  payments: 'Payments',
  bills: 'Bills',
  expenses: 'Expenses',
  projects: 'Projects',
  clients: 'Clients',
  vendors: 'Vendors',
}

/** Firestore Timestamps → ISO strings, recursively, so the backup is plain JSON. */
function plain(v: unknown): unknown {
  if (v && typeof v === 'object') {
    if ('toDate' in v && typeof (v as { toDate: unknown }).toDate === 'function') return (v as { toDate: () => Date }).toDate().toISOString()
    if (Array.isArray(v)) return v.map(plain)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

/** Everything the org holds, as stored (money in integer minor units). */
export function backupJson(org: ActiveOrg, data: OrgData, members: WithId<Member>[]): string {
  const { role: _role, ...orgFields } = org
  return JSON.stringify(
    plain({
      format: 'trackrr-backup',
      version: 1,
      exportedAt: new Date(),
      notes: 'Amounts are integer minor units of their currency (e.g. cents). fxRateToBase converts to the org base currency.',
      org: orgFields,
      settings: { expenseCategories: data.categories },
      members: members.map(({ uid, role, email, displayName, joinedAt }) => ({ uid, role, email, displayName, joinedAt })),
      clients: data.clients,
      vendors: data.vendors,
      projects: data.projects,
      invoices: data.invoices,
      payments: data.payments,
      bills: data.bills,
      expenses: data.expenses,
    }),
    null,
    2,
  )
}

/** One collection as spreadsheet rows, with names resolved and amounts as decimals. */
export function exportRows(kind: ExportKind, org: ActiveOrg, data: OrgData, today: string): Row[] {
  const base = org.baseCurrency
  const name = <T extends { id: string; name: string }>(rows: T[]) => {
    const m = new Map(rows.map((r) => [r.id, r.name]))
    return (id: string | null | undefined) => (id ? (m.get(id) ?? '') : '')
  }
  const client = name(data.clients)
  const vendor = name(data.vendors)
  const project = name(data.projects)
  const money = (n: number | null, currency: string) => (n == null ? '' : minorToDecimalString(n, currency))

  switch (kind) {
    case 'invoices':
      return [
        ['Number', 'Status', 'Client', 'Project', 'Issue date', 'Due date', 'Currency', 'Subtotal', 'Discount', 'Tax %', 'Tax', 'Total', 'Paid', 'Balance', 'Exchange rate', `Total (${base})`, 'Notes'],
        ...data.invoices.map((i) => [
          i.number ?? '(draft)', INVOICE_STATUS_LABELS[invoiceStatus(i, today)], client(i.clientId), project(i.projectId), i.issueDate, i.dueDate, i.currency,
          money(i.subtotal, i.currency), money(i.discount, i.currency), i.taxRate, money(i.taxAmount, i.currency), money(i.total, i.currency),
          money(i.amountPaid, i.currency), money(invoiceBalance(i), i.currency), i.fxRateToBase, money(toBase(i.total, i.currency, base, i.fxRateToBase), base), i.notes,
        ]),
      ]
    case 'payments': {
      const invoices = new Map(data.invoices.map((i) => [i.id, i]))
      const bills = new Map(data.bills.map((b) => [b.id, b]))
      return [
        ['Date', 'Direction', 'Document', 'Client or vendor', 'Currency', 'Amount', 'Method', 'Reference', 'Voided', 'Notes'],
        ...data.payments.map((p) => {
          const inv = p.invoiceId ? invoices.get(p.invoiceId) : undefined
          const bill = p.billId ? bills.get(p.billId) : undefined
          return [
            p.date, p.direction === 'in' ? 'Received' : 'Paid out',
            inv ? (inv.number ?? '') : bill ? `Bill ${bill.reference || bill.description}` : '',
            inv ? client(inv.clientId) : bill ? vendor(bill.vendorId) : '',
            p.currency, money(p.amount, p.currency), PAYMENT_METHOD_LABELS[p.method] ?? p.method, p.reference, p.voided ? 'Yes' : 'No', p.notes,
          ]
        }),
      ]
    }
    case 'bills':
      return [
        ['Vendor', 'Reference', 'Description', 'Category', 'Project', 'Bill date', 'Due date', 'Status', 'Currency', 'Total', 'Paid', 'Balance', 'Exchange rate', `Total (${base})`, 'Attachment', 'Notes'],
        ...data.bills.map((b) => [
          vendor(b.vendorId), b.reference, b.description, b.category, project(b.projectId), b.issueDate, b.dueDate, BILL_STATUS_LABELS[billStatus(b, today)],
          b.currency, money(b.total, b.currency), money(b.amountPaid, b.currency), money(billBalance(b), b.currency), b.fxRateToBase,
          money(toBase(b.total, b.currency, base, b.fxRateToBase), base), b.attachmentUrl, b.notes,
        ]),
      ]
    case 'expenses':
      return [
        ['Date', 'Description', 'Category', 'Project', 'Vendor', 'Currency', 'Amount', 'Exchange rate', `Amount (${base})`, 'From a bill', 'Voided', 'Receipt', 'Notes'],
        ...data.expenses.map((e) => [
          e.date, e.description, e.category, project(e.projectId), vendor(e.vendorId), e.currency, money(e.amount, e.currency), e.fxRateToBase,
          money(toBase(e.amount, e.currency, base, e.fxRateToBase), base), e.billId ? 'Yes' : 'No', e.voided ? 'Yes' : 'No', e.receiptUrl, e.notes,
        ]),
      ]
    case 'projects':
      return [
        ['Name', 'Client', 'Status', 'Start date', 'End date', 'Currency', 'Contract value', 'Budget', 'Exchange rate', 'Archived', 'Description'],
        ...data.projects.map((p) => [
          p.name, client(p.clientId), PROJECT_STATUS_LABELS[p.status], p.startDate, p.endDate, p.currency, money(p.contractValue, p.currency),
          money(p.budget, p.currency), p.fxRateToBase, p.archived ? 'Yes' : 'No', p.description,
        ]),
      ]
    case 'clients':
    case 'vendors':
      return [
        ['Name', 'Contact person', 'Email', 'Phone', 'Address', 'Tax ID', 'Currency', 'Archived', 'Notes'],
        ...data[kind].map((c) => [c.name, c.contactName, c.email, c.phone, c.address, c.taxId, c.currency, c.archived ? 'Yes' : 'No', c.notes]),
      ]
  }
}
