import {
  PAYMENT_METHOD_LABELS,
  can,
  daysOverdue,
  formatIsoDate,
  formatMoney,
  invoiceBalance,
  invoiceStatus,
  type Payment,
  type WithId,
} from '@trackrr/core'
import { Ban, Download, FileCheck2, Pencil, Plus, SearchX, Trash2, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { ActivityFeed } from '@/components/ActivityFeed'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { InvoiceStatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { PaymentFormSheet } from '@/components/PaymentFormSheet'
import { deleteDraft, issueInvoice, recordInvoicePayment, voidInvoice } from '@/lib/invoices'
import { voidPayment } from '@/lib/payments'
import { cn, friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { downloadInvoicePdf } from './downloadPdf'
import { InvoiceDocument } from './InvoiceDocument'

type Confirm = { kind: 'issue' } | { kind: 'delete' } | { kind: 'void' } | { kind: 'voidPayment'; payment: WithId<Payment> } | null

const errorMessage = (err: unknown) =>
  err instanceof Error && !('code' in err) ? err.message : friendlyError(err)

export function InvoiceDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const navigate = useNavigate()
  const { invoices, payments, clients, projects, loading } = useOrgData()
  const [paying, setPaying] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [downloading, setDownloading] = useState(false)
  const canEdit = can.editRecords(org.role)

  const invoice = invoices.find((i) => i.id === id)
  const client = clients.find((c) => c.id === invoice?.clientId)
  const project = projects.find((p) => p.id === invoice?.projectId)
  const invoicePayments = useMemo(() => payments.filter((p) => p.invoiceId === id), [payments, id])
  const fieldLabels = useMemo(
    () => ({
      number: { label: 'Number' },
      status: { label: 'Status' },
      total: { label: 'Total', format: (v: unknown) => (invoice ? formatMoney(Number(v), invoice.currency) : String(v)) },
      dueDate: { label: 'Due date', format: (v: unknown) => formatIsoDate(String(v)) },
      issueDate: { label: 'Issue date', format: (v: unknown) => formatIsoDate(String(v)) },
      notes: { label: 'Notes' },
    }),
    [invoice],
  )

  const back = { to: `/o/${org.id}/receivables`, label: 'Receivables' }
  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
  if (!invoice) {
    return (
      <>
        <PageHeader title="Invoice not found" back={back} />
        <EmptyState icon={SearchX} title="This invoice doesn't exist" description="It may have been a draft that was deleted." />
      </>
    )
  }

  const status = invoiceStatus(invoice, today)
  const balance = invoiceBalance(invoice)
  const docData = { invoice, org, client, project }

  const download = async () => {
    setDownloading(true)
    try {
      await downloadInvoicePdf(docData)
    } catch (err) {
      console.error(err)
      toast.error('Could not generate the PDF')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div>
      <PageHeader
        title={invoice.number ?? 'Draft invoice'}
        back={back}
        badges={<InvoiceStatusBadge status={status} />}
        description={
          <>
            {client ? (
              <Link to={`/o/${org.id}/clients/${client.id}`} className="hover:text-foreground hover:underline">
                {client.name}
              </Link>
            ) : (
              'Unknown client'
            )}
            {project ? (
              <>
                {' · '}
                <Link to={`/o/${org.id}/projects/${project.id}`} className="hover:text-foreground hover:underline">
                  {project.name}
                </Link>
              </>
            ) : null}
          </>
        }
        actions={
          <>
            {canEdit && invoice.status === 'draft' ? (
              <>
                <Button variant="ghost" onClick={() => setConfirm({ kind: 'delete' })}>
                  <Trash2 />
                  Delete
                </Button>
                <Button variant="secondary" asChild>
                  <Link to="edit">
                    <Pencil />
                    Edit
                  </Link>
                </Button>
              </>
            ) : null}
            {canEdit && invoice.status === 'issued' && invoice.amountPaid === 0 ? (
              <Button variant="ghost" onClick={() => setConfirm({ kind: 'void' })}>
                <Ban />
                Void
              </Button>
            ) : null}
            <Button variant="secondary" onClick={download} loading={downloading}>
              {!downloading && <Download />}
              PDF
            </Button>
            {canEdit && invoice.status === 'draft' ? (
              <Button onClick={() => setConfirm({ kind: 'issue' })}>
                <FileCheck2 />
                Issue invoice
              </Button>
            ) : null}
            {canEdit && invoice.status === 'issued' && balance > 0 ? (
              <Button onClick={() => setPaying(true)}>
                <Plus />
                Record payment
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <InvoiceDocument {...docData} />
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <dl className="tabular space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Total</dt>
                <dd>
                  <Money amount={invoice.total} currency={invoice.currency} />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Paid</dt>
                <dd>
                  <Money amount={invoice.amountPaid} currency={invoice.currency} />
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <dt>Balance due</dt>
                <dd className={cn(status === 'overdue' && 'text-negative')}>
                  <Money amount={invoice.status === 'draft' ? invoice.total : balance} currency={invoice.currency} />
                </dd>
              </div>
            </dl>
            {invoice.status !== 'void' && invoice.status !== 'draft' && balance > 0 ? (
              <p className={cn('mt-3 text-xs', status === 'overdue' ? 'text-negative' : 'text-muted-foreground')}>
                {status === 'overdue'
                  ? `${daysOverdue(invoice.dueDate, today)} days overdue (due ${formatIsoDate(invoice.dueDate)})`
                  : `Due ${formatIsoDate(invoice.dueDate)}`}
              </p>
            ) : null}
            {invoice.currency !== org.baseCurrency ? (
              <p className="mt-1 text-xs text-muted-foreground">
                1 {invoice.currency} = {invoice.fxRateToBase} {org.baseCurrency}
              </p>
            ) : null}
            {invoice.status === 'issued' && invoice.amountPaid > 0 && canEdit ? (
              <p className="mt-3 text-xs text-muted-foreground">To void this invoice, void its payments first.</p>
            ) : null}
          </Card>

          {invoice.status !== 'draft' ? (
            <Card>
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Payments</h2>
              {invoicePayments.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted-foreground">No payments recorded yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {invoicePayments.map((p) => (
                    <li key={p.id} className="flex items-start gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className={cn('font-medium', p.voided && 'text-muted-foreground line-through')}>
                          <Money amount={p.amount} currency={p.currency} />
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatIsoDate(p.date)} · {PAYMENT_METHOD_LABELS[p.method]}
                          {p.reference ? ` · ${p.reference}` : ''}
                        </p>
                        {p.notes ? <p className="mt-0.5 text-xs text-muted-foreground">{p.notes}</p> : null}
                      </div>
                      {p.voided ? (
                        <Badge tone="slate">Void</Badge>
                      ) : canEdit ? (
                        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setConfirm({ kind: 'voidPayment', payment: p })}>
                          <Undo2 />
                          Void
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          <ActivityFeed orgId={org.id} entity="invoices" entityId={invoice.id} fields={fieldLabels} />
        </div>
      </div>

      {invoice.status === 'issued' ? (
        <PaymentFormSheet
          open={paying}
          onOpenChange={setPaying}
          currency={invoice.currency}
          balance={balance}
          documentLabel={invoice.number ?? ''}
          direction="in"
          onRecord={(values) => recordInvoicePayment(org.id, invoice.id, values, user)}
        />
      ) : null}

      <ConfirmDialog
        open={confirm?.kind === 'issue'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Issue this invoice?"
        description="It gets the next invoice number and can no longer be edited. You can still void it later if nothing has been paid."
        confirmLabel="Issue invoice"
        onConfirm={async () => {
          try {
            const number = await issueInvoice(org.id, invoice.id, user)
            toast.success(`Invoice ${number} issued`)
          } catch (err) {
            toast.error(errorMessage(err))
          }
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Delete this draft?"
        description="The draft will be permanently removed."
        confirmLabel="Delete draft"
        destructive
        onConfirm={async () => {
          try {
            await deleteDraft(org.id, invoice.id)
            toast.success('Draft deleted')
            navigate(`/o/${org.id}/receivables`, { replace: true })
          } catch (err) {
            toast.error(errorMessage(err))
          }
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === 'void'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={`Void ${invoice.number}?`}
        description="The invoice stays on record with its number, but no longer counts towards revenue or receivables. This can't be undone."
        confirmLabel="Void invoice"
        destructive
        onConfirm={async () => {
          try {
            await voidInvoice(org.id, invoice.id, user)
            toast.success('Invoice voided')
          } catch (err) {
            toast.error(errorMessage(err))
          }
        }}
      />
      <ConfirmDialog
        open={confirm?.kind === 'voidPayment'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Void this payment?"
        description={
          confirm?.kind === 'voidPayment'
            ? `${formatMoney(confirm.payment.amount, confirm.payment.currency)} from ${formatIsoDate(confirm.payment.date)} will be marked void and added back to the balance due.`
            : ''
        }
        confirmLabel="Void payment"
        destructive
        onConfirm={async () => {
          if (confirm?.kind !== 'voidPayment') return
          try {
            await voidPayment(org.id, confirm.payment.id, user)
            toast.success('Payment voided')
          } catch (err) {
            toast.error(errorMessage(err))
          }
        }}
      />
    </div>
  )
}
