import { formatIsoDate, toBase, type Expense, type WithId } from '@trackrr/core'
import { Paperclip } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { Money } from '@/components/Money'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'

/**
 * Expense ledger. Bill expenses open their bill; direct expenses call onEdit
 * (omit it for read-only lists).
 */
export function ExpensesTable({
  expenses,
  empty,
  onEdit,
  showProject = true,
  showVendor = true,
}: {
  expenses: WithId<Expense>[]
  empty: ReactNode
  onEdit?: (expense: WithId<Expense>) => void
  showProject?: boolean
  showVendor?: boolean
}) {
  const org = useOrg()
  const navigate = useNavigate()
  const { projects, vendors } = useOrgData()
  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name : undefined)
  const vendorName = (id: string | null) => (id ? vendors.find((v) => v.id === id)?.name : undefined)

  return (
    <DataTable
      rows={expenses}
      initialSort={{ id: 'date', desc: true }}
      onRowClick={(e) => (e.billId ? navigate(`/o/${org.id}/payables/${e.billId}`) : onEdit?.(e))}
      empty={empty}
      columns={[
        {
          id: 'date',
          header: 'Date',
          hideBelow: 'sm',
          sortValue: (e) => e.date,
          cell: (e) => <span className="whitespace-nowrap text-muted-foreground">{formatIsoDate(e.date)}</span>,
        },
        {
          id: 'description',
          header: 'Expense',
          sortValue: (e) => e.description.toLowerCase(),
          cell: (e) => {
            const sub = [showProject ? (projectName(e.projectId) ?? 'Overhead') : null, showVendor ? vendorName(e.vendorId) : null]
              .filter(Boolean)
              .join(' · ')
            return (
              <div className="min-w-0">
                <p className={cn('flex items-center gap-2 font-medium', e.voided && 'text-muted-foreground')}>
                  <span className={cn('truncate', e.voided && 'line-through')}>{e.description}</span>
                  {e.billId ? <Badge tone="blue">Bill</Badge> : null}
                  {e.voided ? <Badge tone="slate">Void</Badge> : null}
                  {e.receiptUrl ? <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-label="Has receipt" /> : null}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="sm:hidden">{formatIsoDate(e.date)} · </span>
                  {sub}
                </p>
              </div>
            )
          },
        },
        {
          id: 'category',
          header: 'Category',
          hideBelow: 'md',
          sortValue: (e) => e.category.toLowerCase(),
          cell: (e) => <span className="text-muted-foreground">{e.category}</span>,
        },
        {
          id: 'amount',
          header: 'Amount',
          align: 'right',
          sortValue: (e) => toBase(e.amount, e.currency, org.baseCurrency, e.fxRateToBase),
          cell: (e) => (
            <div>
              <Money amount={e.amount} currency={e.currency} className={cn('font-medium', e.voided && 'line-through')} muted={e.voided} />
              {e.currency !== org.baseCurrency && !e.voided ? (
                <p className="text-xs text-muted-foreground">
                  <Money amount={toBase(e.amount, e.currency, org.baseCurrency, e.fxRateToBase)} currency={org.baseCurrency} muted />
                </p>
              ) : null}
            </div>
          ),
        },
      ]}
    />
  )
}
