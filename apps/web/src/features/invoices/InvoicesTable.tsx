import { daysOverdue, formatIsoDate, invoiceBalance, invoiceStatus, toBase, type Invoice, type WithId } from '@trackrr/core'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { Money } from '@/components/Money'
import { InvoiceStatusBadge } from '@/components/StatusBadge'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

export function InvoicesTable({
  invoices,
  empty,
  showClient = true,
}: {
  invoices: WithId<Invoice>[]
  empty: ReactNode
  showClient?: boolean
}) {
  const org = useOrg()
  const today = useToday()
  const navigate = useNavigate()
  const { clients, projects } = useOrgData()
  const clientName = (id: string) => clients.find((c) => c.id === id)?.name ?? 'Unknown client'
  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name : undefined)

  return (
    <DataTable
      rows={invoices}
      onRowClick={(i) => navigate(`/o/${org.id}/receivables/${i.id}`)}
      empty={empty}
      columns={[
        {
          id: 'number',
          header: 'Invoice',
          sortValue: (i) => i.seq ?? Number.MAX_SAFE_INTEGER,
          cell: (i) => (
            <div className="min-w-0">
              <p className={i.number ? 'font-medium' : 'italic text-muted-foreground'}>{i.number ?? 'Draft'}</p>
              {showClient ? (
                <p className="truncate text-xs text-muted-foreground">
                  {clientName(i.clientId)}
                  {projectName(i.projectId) ? ` · ${projectName(i.projectId)}` : ''}
                </p>
              ) : projectName(i.projectId) ? (
                <p className="truncate text-xs text-muted-foreground">{projectName(i.projectId)}</p>
              ) : null}
            </div>
          ),
        },
        {
          id: 'issued',
          header: 'Issued',
          hideBelow: 'lg',
          sortValue: (i) => i.issueDate,
          cell: (i) => <span className="text-muted-foreground">{formatIsoDate(i.issueDate)}</span>,
        },
        {
          id: 'due',
          header: 'Due',
          hideBelow: 'md',
          sortValue: (i) => i.dueDate,
          cell: (i) => {
            const st = invoiceStatus(i, today)
            return (
              <div>
                <p className="text-muted-foreground">{formatIsoDate(i.dueDate)}</p>
                {st === 'overdue' ? <p className="text-xs text-negative">{daysOverdue(i.dueDate, today)} days overdue</p> : null}
              </div>
            )
          },
        },
        {
          id: 'status',
          header: 'Status',
          hideBelow: 'sm',
          cell: (i) => <InvoiceStatusBadge status={invoiceStatus(i, today)} />,
        },
        {
          id: 'total',
          header: 'Total',
          align: 'right',
          hideBelow: 'md',
          sortValue: (i) => toBase(i.total, i.currency, org.baseCurrency, i.fxRateToBase),
          cell: (i) => <Money amount={i.total} currency={i.currency} muted />,
        },
        {
          id: 'balance',
          header: 'Balance',
          align: 'right',
          sortValue: (i) => toBase(invoiceBalance(i), i.currency, org.baseCurrency, i.fxRateToBase),
          cell: (i) =>
            i.status === 'draft' ? (
              <Money amount={i.total} currency={i.currency} muted />
            ) : (
              <Money amount={invoiceBalance(i)} currency={i.currency} className="font-medium" muted={invoiceBalance(i) === 0} />
            ),
        },
      ]}
    />
  )
}
