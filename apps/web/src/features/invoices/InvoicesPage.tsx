import { can, invoiceStatus, summarizeReceivables, type InvoiceStatus } from '@trackrr/core'
import { ArrowDownLeft, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs, SearchInput, Toolbar } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { InvoicesTable } from './InvoicesTable'

type View = 'all' | InvoiceStatus

const VIEWS: { value: View; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partially_paid', label: 'Partially paid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
]

export function InvoicesPage() {
  const org = useOrg()
  const today = useToday()
  const { invoices, clients, loading } = useOrgData()
  const [view, setView] = useState<View>('all')
  const [search, setSearch] = useState('')
  const canEdit = can.editRecords(org.role)

  const withStatus = useMemo(() => invoices.map((i) => ({ inv: i, status: invoiceStatus(i, today) })), [invoices, today])
  const summary = useMemo(() => summarizeReceivables(invoices, org.baseCurrency, today), [invoices, org.baseCurrency, today])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const name = new Map(clients.map((c) => [c.id, c.name.toLowerCase()]))
    return withStatus
      .filter(({ status }) => view === 'all' || status === view)
      .filter(({ inv }) => !q || inv.number?.toLowerCase().includes(q) || name.get(inv.clientId)?.includes(q))
      .map(({ inv }) => inv)
  }, [withStatus, view, search, clients])

  const newButton = canEdit ? (
    <Button asChild>
      <Link to="new">
        <Plus />
        New invoice
      </Link>
    </Button>
  ) : null

  return (
    <div>
      <PageHeader title="Receivables" description="Invoices you send to clients and the payments you receive." actions={newButton} />

      {!loading && invoices.length === 0 ? (
        <EmptyState
          icon={ArrowDownLeft}
          title="No invoices yet"
          description="Create an invoice for a client or project. Save it as a draft, issue it when it's ready, and record payments as they arrive."
          action={newButton}
        />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Outstanding" value={<Money amount={summary.outstanding} currency={org.baseCurrency} />} hint="Issued and not yet paid" />
            <StatCard
              label="Overdue"
              value={<Money amount={summary.overdue} currency={org.baseCurrency} className={summary.overdue ? 'text-negative' : ''} />}
              hint={`${summary.overdueCount} invoice${summary.overdueCount === 1 ? '' : 's'}`}
            />
            <StatCard label="Received" value={<Money amount={summary.received} currency={org.baseCurrency} />} hint="Across issued invoices" />
            <StatCard label="Drafts" value={<span className="tabular">{summary.draftCount}</span>} hint="Not yet issued" />
          </div>
          <Toolbar>
            <FilterTabs<View>
              value={view}
              onChange={setView}
              options={VIEWS.map((v) => ({
                ...v,
                count: v.value === 'all' ? invoices.length : withStatus.filter((x) => x.status === v.value).length,
              }))}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search number or client…" />
          </Toolbar>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <InvoicesTable
              invoices={rows}
              empty={
                <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                  No invoices match.
                </p>
              }
            />
          )}
        </>
      )}
    </div>
  )
}
