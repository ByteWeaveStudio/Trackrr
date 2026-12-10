import { billBalance, billStatus, daysOverdue, formatIsoDate, toBase, type Bill, type WithId } from '@trackrr/core'
import { Paperclip } from 'lucide-react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { Money } from '@/components/Money'
import { BillStatusBadge } from '@/components/StatusBadge'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

export function BillsTable({
  bills,
  empty,
  showVendor = true,
}: {
  bills: WithId<Bill>[]
  empty: ReactNode
  showVendor?: boolean
}) {
  const org = useOrg()
  const today = useToday()
  const navigate = useNavigate()
  const { vendors, projects } = useOrgData()
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name ?? 'Unknown vendor'
  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name : undefined)
  const base = (b: Bill, amount: number) => toBase(amount, b.currency, org.baseCurrency, b.fxRateToBase)

  return (
    <DataTable
      rows={bills}
      onRowClick={(b) => navigate(`/o/${org.id}/payables/${b.id}`)}
      empty={empty}
      columns={[
        {
          id: 'bill',
          header: 'Bill',
          sortValue: (b) => (showVendor ? vendorName(b.vendorId).toLowerCase() : b.description.toLowerCase()),
          cell: (b) => (
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 font-medium">
                <span className="truncate">{showVendor ? vendorName(b.vendorId) : b.description}</span>
                {b.reference ? <span className="shrink-0 text-xs font-normal text-muted-foreground">#{b.reference}</span> : null}
                {b.attachmentUrl ? <Paperclip className="size-3.5 shrink-0 text-muted-foreground" aria-label="Has attachment" /> : null}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[showVendor ? b.description : null, projectName(b.projectId)].filter(Boolean).join(' · ')}
              </p>
            </div>
          ),
        },
        {
          id: 'issued',
          header: 'Bill date',
          hideBelow: 'lg',
          sortValue: (b) => b.issueDate,
          cell: (b) => <span className="text-muted-foreground">{formatIsoDate(b.issueDate)}</span>,
        },
        {
          id: 'due',
          header: 'Due',
          hideBelow: 'md',
          sortValue: (b) => b.dueDate,
          cell: (b) => (
            <div>
              <p className="text-muted-foreground">{formatIsoDate(b.dueDate)}</p>
              {billStatus(b, today) === 'overdue' ? <p className="text-xs text-negative">{daysOverdue(b.dueDate, today)} days overdue</p> : null}
            </div>
          ),
        },
        {
          id: 'status',
          header: 'Status',
          hideBelow: 'sm',
          sortValue: (b) => billStatus(b, today),
          cell: (b) => <BillStatusBadge status={billStatus(b, today)} />,
        },
        {
          id: 'total',
          header: 'Total',
          align: 'right',
          hideBelow: 'md',
          sortValue: (b) => base(b, b.total),
          cell: (b) => <Money amount={b.total} currency={b.currency} muted />,
        },
        {
          id: 'balance',
          header: 'To pay',
          align: 'right',
          sortValue: (b) => base(b, billBalance(b)),
          cell: (b) => <Money amount={billBalance(b)} currency={b.currency} className="font-medium" muted={billBalance(b) === 0} />,
        },
      ]}
    />
  )
}
