import { formatIsoDate, formatMoney, type Client, type Invoice, type Org, type Project } from '@trackrr/core'
import { cn } from '@/lib/utils'

export interface InvoiceDocData {
  invoice: Invoice
  org: Org
  client: Client | undefined
  project: Project | undefined
}

function qty(n: number) {
  return Number.isInteger(n) ? String(n) : n.toLocaleString(undefined, { maximumFractionDigits: 3 })
}

/** On-screen rendition of the invoice, laid out like the PDF. */
export function InvoiceDocument({ invoice, org, client, project }: InvoiceDocData) {
  const m = (n: number) => formatMoney(n, invoice.currency)
  const balance = invoice.status === 'void' ? 0 : invoice.total - invoice.amountPaid
  return (
    <div className="relative overflow-hidden rounded-lg border border-border bg-surface p-6 text-sm shadow-card sm:p-10">
      {invoice.status !== 'issued' ? (
        <div
          aria-hidden
          className="pointer-events-none absolute right-6 top-6 rotate-6 rounded-md border-2 border-current px-3 py-1 text-lg font-bold uppercase tracking-widest text-muted-foreground/40"
        >
          {invoice.status}
        </div>
      ) : null}

      <div className="flex flex-col gap-6 sm:flex-row sm:justify-between">
        <div>
          <p className="text-lg font-semibold">{org.name}</p>
          <div className="mt-1 space-y-0.5 whitespace-pre-line text-muted-foreground">
            {org.billingAddress ? <p>{org.billingAddress}</p> : null}
            {org.billingEmail ? <p>{org.billingEmail}</p> : null}
            {org.billingPhone ? <p>{org.billingPhone}</p> : null}
            {org.taxId ? <p>Tax ID: {org.taxId}</p> : null}
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-2xl font-semibold tracking-tight text-primary">Invoice</p>
          <p className="mt-1 font-medium">{invoice.number ?? 'Draft'}</p>
          <dl className="mt-2 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-muted-foreground sm:justify-end">
            <dt>Issued</dt>
            <dd className="text-foreground">{formatIsoDate(invoice.issueDate)}</dd>
            <dt>Due</dt>
            <dd className="text-foreground">{formatIsoDate(invoice.dueDate)}</dd>
          </dl>
        </div>
      </div>

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bill to</p>
          <p className="mt-1 font-medium">{client?.name ?? 'Unknown client'}</p>
          <div className="space-y-0.5 whitespace-pre-line text-muted-foreground">
            {client?.contactName ? <p>{client.contactName}</p> : null}
            {client?.address ? <p>{client.address}</p> : null}
            {client?.email ? <p>{client.email}</p> : null}
            {client?.taxId ? <p>Tax ID: {client.taxId}</p> : null}
          </div>
        </div>
        {project ? (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Project</p>
            <p className="mt-1">{project.name}</p>
          </div>
        ) : null}
      </div>

      <div className="mt-8 overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th className="py-2 pr-4 text-left font-medium">Description</th>
              <th className="py-2 px-2 text-right font-medium">Qty</th>
              <th className="py-2 px-2 text-right font-medium">Unit price</th>
              <th className="py-2 pl-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lineItems.map((l, i) => (
              <tr key={i} className="border-b border-border/70 align-top">
                <td className="whitespace-pre-line py-2.5 pr-4">{l.description}</td>
                <td className="tabular py-2.5 px-2 text-right">{qty(l.quantity)}</td>
                <td className="tabular whitespace-nowrap py-2.5 px-2 text-right">{m(l.unitPrice)}</td>
                <td className="tabular whitespace-nowrap py-2.5 pl-2 text-right">{m(l.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex justify-end">
        <dl className="tabular w-full max-w-xs space-y-1.5">
          <Row label="Subtotal" value={m(invoice.subtotal)} />
          {invoice.discount ? <Row label="Discount" value={`−${m(invoice.discount)}`} /> : null}
          {invoice.taxRate ? <Row label={`Tax (${invoice.taxRate}%)`} value={m(invoice.taxAmount)} /> : null}
          <Row label="Total" value={m(invoice.total)} strong />
          {invoice.amountPaid ? <Row label="Paid" value={`−${m(invoice.amountPaid)}`} /> : null}
          {invoice.status !== 'draft' ? <Row label="Balance due" value={m(balance)} strong highlight /> : null}
        </dl>
      </div>

      {invoice.notes || org.paymentInstructions ? (
        <div className="mt-8 grid gap-6 border-t border-border pt-6 sm:grid-cols-2">
          {invoice.notes ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notes</p>
              <p className="mt-1 whitespace-pre-line">{invoice.notes}</p>
            </div>
          ) : null}
          {org.paymentInstructions ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">How to pay</p>
              <p className="mt-1 whitespace-pre-line">{org.paymentInstructions}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function Row({ label, value, strong, highlight }: { label: string; value: string; strong?: boolean; highlight?: boolean }) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'font-semibold', highlight && 'border-t border-border pt-1.5 text-primary')}>
      <dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
