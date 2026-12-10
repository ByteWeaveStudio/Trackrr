import {
  PAYMENT_METHOD_LABELS,
  billBalance,
  billStatus,
  can,
  daysOverdue,
  formatIsoDate,
  formatMoney,
  toBase,
  type Payment,
  type WithId,
} from '@trackrr/core'
import { Ban, Pencil, Plus, SearchX, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { ActivityFeed, type FieldFormatter } from '@/components/ActivityFeed'
import { EmptyState } from '@/components/EmptyState'
import { ExternalLink } from '@/components/ExternalLink'
import { InfoList } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { PaymentFormSheet } from '@/components/PaymentFormSheet'
import { BillStatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { recordBillPayment, voidBill } from '@/lib/payables'
import { voidPayment } from '@/lib/payments'
import { cn, friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { BillFormSheet } from './BillFormSheet'

type Confirm = { kind: 'void' } | { kind: 'voidPayment'; payment: WithId<Payment> } | null

const errorMessage = (err: unknown) => (err instanceof Error && !('code' in err) ? err.message : friendlyError(err))

export function BillDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const { bills, payments, vendors, projects, loading } = useOrgData()
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const canEdit = can.editRecords(org.role)

  const bill = bills.find((b) => b.id === id)
  const vendor = vendors.find((v) => v.id === bill?.vendorId)
  const project = projects.find((p) => p.id === bill?.projectId)
  const billPayments = useMemo(() => payments.filter((p) => p.billId === id), [payments, id])

  const fieldLabels = useMemo<FieldFormatter>(() => {
    const money = (v: unknown) => (bill ? formatMoney(Number(v), bill.currency) : String(v))
    const date = (v: unknown) => formatIsoDate(String(v))
    return {
      vendorId: { label: 'Vendor', format: (v) => vendors.find((x) => x.id === v)?.name ?? 'Unknown vendor' },
      projectId: { label: 'Project', format: (v) => projects.find((x) => x.id === v)?.name ?? 'None' },
      reference: { label: 'Vendor invoice no.' },
      description: { label: 'Description' },
      category: { label: 'Category' },
      currency: { label: 'Currency' },
      fxRateToBase: { label: 'Exchange rate' },
      total: { label: 'Amount', format: money },
      issueDate: { label: 'Bill date', format: date },
      dueDate: { label: 'Due date', format: date },
      attachmentUrl: { label: 'Link' },
      notes: { label: 'Notes' },
      status: { label: 'Status' },
    }
  }, [bill, vendors, projects])

  const back = { to: `/o/${org.id}/payables`, label: 'Payables' }
  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
  if (!bill) {
    return (
      <>
        <PageHeader title="Bill not found" back={back} />
        <EmptyState icon={SearchX} title="This bill doesn't exist" description="The link may be wrong." />
      </>
    )
  }

  const status = billStatus(bill, today)
  const balance = billBalance(bill)
  const open = bill.status === 'open'
  const label = `${vendor?.name ?? 'Bill'}${bill.reference ? ` #${bill.reference}` : ''}`

  return (
    <div>
      <PageHeader
        title={label}
        back={back}
        badges={<BillStatusBadge status={status} />}
        description={
          <>
            {bill.description}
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
          canEdit && open ? (
            <>
              {bill.amountPaid === 0 ? (
                <Button variant="ghost" onClick={() => setConfirm({ kind: 'void' })}>
                  <Ban />
                  Void
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil />
                Edit
              </Button>
              {balance > 0 ? (
                <Button onClick={() => setPaying(true)}>
                  <Plus />
                  Record payment
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <dl className="tabular space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Amount</dt>
                <dd>
                  <Money amount={bill.total} currency={bill.currency} />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Paid</dt>
                <dd>
                  <Money amount={bill.amountPaid} currency={bill.currency} />
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
                <dt>To pay</dt>
                <dd className={cn(status === 'overdue' && 'text-negative')}>
                  <Money amount={balance} currency={bill.currency} />
                </dd>
              </div>
            </dl>
            {open && balance > 0 ? (
              <p className={cn('mt-3 text-xs', status === 'overdue' ? 'text-negative' : 'text-muted-foreground')}>
                {status === 'overdue'
                  ? `${daysOverdue(bill.dueDate, today)} days overdue (due ${formatIsoDate(bill.dueDate)})`
                  : `Due ${formatIsoDate(bill.dueDate)}`}
              </p>
            ) : null}
            {bill.currency !== org.baseCurrency ? (
              <p className="mt-1 text-xs text-muted-foreground">
                1 {bill.currency} = {bill.fxRateToBase} {org.baseCurrency} ·{' '}
                {formatMoney(toBase(bill.total, bill.currency, org.baseCurrency, bill.fxRateToBase), org.baseCurrency)} booked as cost
              </p>
            ) : null}
            {open && bill.amountPaid > 0 && canEdit ? (
              <p className="mt-3 text-xs text-muted-foreground">To void this bill, void its payments first.</p>
            ) : null}
          </Card>

          <Card>
            <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Payments</h2>
            {billPayments.length === 0 ? (
              <p className="px-5 py-4 text-sm text-muted-foreground">No payments recorded yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {billPayments.map((p) => (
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
                    ) : canEdit && open ? (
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
        </div>

        <div className="space-y-6">
          <InfoList
            title="Details"
            items={[
              {
                label: 'Vendor',
                value: vendor ? (
                  <Link className="text-primary hover:underline" to={`/o/${org.id}/vendors/${vendor.id}`}>
                    {vendor.name}
                  </Link>
                ) : (
                  'Unknown'
                ),
              },
              { label: 'Invoice no.', value: bill.reference },
              { label: 'Category', value: bill.category },
              { label: 'Project', value: project ? project.name : 'Overhead' },
              { label: 'Bill date', value: formatIsoDate(bill.issueDate) },
              { label: 'Due date', value: formatIsoDate(bill.dueDate) },
              { label: 'Document', value: bill.attachmentUrl ? <ExternalLink href={bill.attachmentUrl} /> : '' },
              { label: 'Notes', value: bill.notes },
            ]}
          />
          <ActivityFeed orgId={org.id} entity="bills" entityId={bill.id} fields={fieldLabels} />
        </div>
      </div>

      {open ? (
        <>
          <BillFormSheet open={editing} onOpenChange={setEditing} existing={bill} />
          <PaymentFormSheet
            open={paying}
            onOpenChange={setPaying}
            currency={bill.currency}
            balance={balance}
            documentLabel={label}
            direction="out"
            onRecord={(values) => recordBillPayment(org.id, bill.id, values, user)}
          />
        </>
      ) : null}

      <ConfirmDialog
        open={confirm?.kind === 'void'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Void this bill?"
        description="It stays on record, but it and its expense no longer count towards costs or payables. This can't be undone."
        confirmLabel="Void bill"
        destructive
        onConfirm={async () => {
          try {
            await voidBill(org.id, bill.id, user)
            toast.success('Bill voided')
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
            ? `${formatMoney(confirm.payment.amount, confirm.payment.currency)} from ${formatIsoDate(confirm.payment.date)} will be marked void and added back to the amount to pay.`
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
