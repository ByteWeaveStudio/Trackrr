import {
  PERIOD_LABELS,
  can,
  formatMoney,
  inRange,
  periodRange,
  summarizeExpenses,
  type Expense,
  type Period,
  type WithId,
} from '@trackrr/core'
import { FileText, Plus, Receipt } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs, SearchInput, Toolbar } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/input'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { ExpenseFormSheet } from './ExpenseFormSheet'
import { ExpensesTable } from './ExpensesTable'

const PERIOD_TABS: Period[] = ['this_month', 'last_month', 'this_quarter', 'this_fy', 'all']
const OVERHEAD = '__overhead'

export function ExpensesPage() {
  const org = useOrg()
  const today = useToday()
  const { expenses, projects, vendors, loading } = useOrgData()
  const canEdit = can.editRecords(org.role)
  const [period, setPeriod] = useState<Period>('this_fy')
  const [category, setCategory] = useState('')
  const [projectId, setProjectId] = useState('')
  const [search, setSearch] = useState('')
  const [showVoided, setShowVoided] = useState(false)
  const [editing, setEditing] = useState<WithId<Expense> | null>(null)
  const [creating, setCreating] = useState(false)

  const range = useMemo(() => periodRange(period, today, org.fiscalYearStart), [period, today, org.fiscalYearStart])
  const inPeriod = useMemo(() => expenses.filter((e) => inRange(e.date, range)), [expenses, range])
  const summary = useMemo(() => summarizeExpenses(inPeriod, org.baseCurrency), [inPeriod, org.baseCurrency])
  const categoriesInUse = useMemo(() => [...new Set(expenses.map((e) => e.category))].sort(), [expenses])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const vendorName = new Map(vendors.map((v) => [v.id, v.name.toLowerCase()]))
    return inPeriod
      .filter((e) => showVoided || !e.voided)
      .filter((e) => !category || e.category === category)
      .filter((e) => !projectId || (projectId === OVERHEAD ? e.projectId === null : e.projectId === projectId))
      .filter((e) => !q || e.description.toLowerCase().includes(q) || (e.vendorId && vendorName.get(e.vendorId)?.includes(q)))
  }, [inPeriod, showVoided, category, projectId, search, vendors])

  const filteredTotal = useMemo(() => summarizeExpenses(rows, org.baseCurrency).total, [rows, org.baseCurrency])
  const filtered = category || projectId || search.trim()
  const voidedCount = inPeriod.filter((e) => e.voided).length
  const top = summary.byCategory[0]

  const actions = canEdit ? (
    <>
      <Button variant="secondary" asChild>
        <Link to={`/o/${org.id}/payables?new=1`}>
          <FileText />
          Add bill
        </Link>
      </Button>
      <Button onClick={() => setCreating(true)}>
        <Plus />
        Record expense
      </Button>
    </>
  ) : null

  return (
    <div>
      <PageHeader title="Expenses" description="Every business and project cost. Bills you record also appear here, once." actions={actions} />

      {!loading && expenses.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title="No expenses yet"
          description="Record costs you've paid directly, like software, travel or equipment. Vendor invoices you'll pay later go in as bills and show up here automatically."
          action={actions}
        />
      ) : (
        <>
          <div className="mb-4">
            <FilterTabs<Period> value={period} onChange={setPeriod} options={PERIOD_TABS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))} />
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total spent" value={<Money amount={summary.total} currency={org.baseCurrency} />} hint={`${summary.count} expense${summary.count === 1 ? '' : 's'}`} />
            <StatCard label="Paid directly" value={<Money amount={summary.direct} currency={org.baseCurrency} />} hint="Card, cash, transfers" />
            <StatCard label="Booked via bills" value={<Money amount={summary.viaBills} currency={org.baseCurrency} />} hint="Paid or still payable" />
            <StatCard
              label="Top category"
              value={top ? <span className="block truncate text-base">{top.category}</span> : <span className="text-muted-foreground">—</span>}
              hint={top ? formatMoney(top.amount, org.baseCurrency) : undefined}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <Toolbar>
                <div className="flex flex-1 flex-wrap gap-2">
                  <NativeSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-full sm:w-44">
                    <option value="">All categories</option>
                    {categoriesInUse.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect aria-label="Project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full sm:w-44">
                    <option value="">All projects</option>
                    <option value={OVERHEAD}>Overheads (no project)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <SearchInput value={search} onChange={setSearch} placeholder="Search description or vendor…" />
              </Toolbar>
              {loading ? (
                <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
              ) : (
                <ExpensesTable
                  expenses={rows}
                  onEdit={canEdit ? (e) => !e.voided && setEditing(e) : undefined}
                  empty={
                    <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                      No expenses {range ? 'in this period' : ''}
                      {filtered ? ' match these filters' : ''}.
                    </p>
                  }
                />
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={showVoided} onChange={(e) => setShowVoided(e.target.checked)} className="accent-primary" />
                  Show voided{voidedCount ? ` (${voidedCount})` : ''}
                </label>
                {filtered && rows.length ? (
                  <span>
                    Filtered total: <Money amount={filteredTotal} currency={org.baseCurrency} className="font-medium text-foreground" />
                  </span>
                ) : null}
              </div>
            </div>

            <Card className="self-start">
              <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">
                By category <span className="font-normal text-muted-foreground">in {org.baseCurrency}</span>
              </h2>
              {summary.byCategory.length === 0 ? (
                <p className="px-5 py-4 text-sm text-muted-foreground">Nothing spent in this period.</p>
              ) : (
                <ul className="space-y-3 px-5 py-4">
                  {summary.byCategory.map((c) => (
                    <li key={c.category}>
                      <button
                        type="button"
                        onClick={() => setCategory(category === c.category ? '' : c.category)}
                        className="w-full text-left"
                        aria-pressed={category === c.category}
                      >
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className={category === c.category ? 'font-semibold text-primary' : ''}>{c.category}</span>
                          <Money amount={c.amount} currency={org.baseCurrency} className="text-muted-foreground" />
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (c.amount / summary.total) * 100)}%` }} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}

      <ExpenseFormSheet open={creating} onOpenChange={setCreating} existing={null} />
      <ExpenseFormSheet open={!!editing} onOpenChange={(o) => !o && setEditing(null)} existing={editing} />
    </div>
  )
}
