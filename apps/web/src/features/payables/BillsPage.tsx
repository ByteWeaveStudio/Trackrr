import { billStatus, can, summarizePayables, type BillStatus } from '@trackrr/core'
import { ArrowUpRight, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs, SearchInput, Toolbar } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { BillFormSheet } from './BillFormSheet'
import { BillsTable } from './BillsTable'

type View = 'to_pay' | 'all' | BillStatus

const VIEWS: { value: View; label: string }[] = [
  { value: 'to_pay', label: 'To pay' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'partially_paid', label: 'Partially paid' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
  { value: 'all', label: 'All' },
]

const matches = (view: View, status: BillStatus) =>
  view === 'all' || (view === 'to_pay' ? status === 'unpaid' || status === 'partially_paid' || status === 'overdue' : status === view)

export function BillsPage() {
  const org = useOrg()
  const today = useToday()
  const navigate = useNavigate()
  const { bills, vendors, loading } = useOrgData()
  const [view, setView] = useState<View>('to_pay')
  const [search, setSearch] = useState('')
  const canEdit = can.editRecords(org.role)

  // "?new=1&vendor=<id>&project=<id>" opens the form prefilled.
  const [params, setParams] = useSearchParams()
  const creating = params.get('new') === '1'
  const setCreating = (open: boolean) =>
    setParams((p) => {
      if (open) p.set('new', '1')
      else ['new', 'vendor', 'project'].forEach((k) => p.delete(k))
      return p
    })

  const withStatus = useMemo(() => bills.map((b) => ({ bill: b, status: billStatus(b, today) })), [bills, today])
  const summary = useMemo(() => summarizePayables(bills, org.baseCurrency, today), [bills, org.baseCurrency, today])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const name = new Map(vendors.map((v) => [v.id, v.name.toLowerCase()]))
    return withStatus
      .filter(({ status }) => matches(view, status))
      .filter(
        ({ bill: b }) =>
          !q || name.get(b.vendorId)?.includes(q) || b.reference.toLowerCase().includes(q) || b.description.toLowerCase().includes(q),
      )
      .map(({ bill }) => bill)
  }, [withStatus, view, search, vendors])

  const newButton = canEdit ? (
    <Button onClick={() => setCreating(true)}>
      <Plus />
      Add bill
    </Button>
  ) : null

  return (
    <div>
      <PageHeader title="Payables" description="Vendor and contractor bills you need to pay." actions={newButton} />

      {!loading && bills.length === 0 ? (
        <EmptyState
          icon={ArrowUpRight}
          title="No bills yet"
          description="Add invoices from vendors and contractors. Each bill books its cost as an expense, and you record payments against it as you pay."
          action={newButton}
        />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="To pay" value={<Money amount={summary.outstanding} currency={org.baseCurrency} />} hint="Across open bills" />
            <StatCard
              label="Overdue"
              value={<Money amount={summary.overdue} currency={org.baseCurrency} className={summary.overdue ? 'text-negative' : ''} />}
              hint={`${summary.overdueCount} bill${summary.overdueCount === 1 ? '' : 's'}`}
            />
            <StatCard
              label="Due in 7 days"
              value={<Money amount={summary.dueSoon} currency={org.baseCurrency} />}
              hint={`${summary.dueSoonCount} bill${summary.dueSoonCount === 1 ? '' : 's'}`}
            />
            <StatCard label="Paid" value={<Money amount={summary.paid} currency={org.baseCurrency} />} hint="Across all bills" />
          </div>
          <Toolbar>
            <FilterTabs<View>
              value={view}
              onChange={setView}
              options={VIEWS.map((v) => ({ ...v, count: withStatus.filter((x) => matches(v.value, x.status)).length }))}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search vendor, number, description…" />
          </Toolbar>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <BillsTable
              bills={rows}
              empty={
                <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                  {view === 'to_pay' && !search ? 'Nothing to pay right now.' : 'No bills match.'}
                </p>
              }
            />
          )}
        </>
      )}

      <BillFormSheet
        open={creating}
        onOpenChange={setCreating}
        existing={null}
        defaults={{ vendorId: params.get('vendor') ?? undefined, projectId: params.get('project') ?? undefined }}
        onSaved={(id) => navigate(`/o/${org.id}/payables/${id}`)}
      />
    </div>
  )
}
