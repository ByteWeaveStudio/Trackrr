import {
  PERIOD_LABELS,
  billBalance,
  computeFinancials,
  daysOverdue,
  financialsByProject,
  formatIsoDate,
  formatMoney,
  invoiceBalance,
  invoiceStatus,
  lastMonths,
  monthlyTrend,
  periodRange,
  summarizePayables,
  summarizePeriod,
  summarizeReceivables,
  toBase,
  type Period,
} from '@trackrr/core'
import { ArrowDownLeft, ArrowUpRight, Check, CircleAlert, FolderKanban, Receipt, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs } from '@/components/Toolbar'
import { TrendChart } from '@/components/TrendChart'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

const PERIOD_TABS: Period[] = ['this_month', 'this_quarter', 'this_fy', 'last_fy', 'all']

export function DashboardPage() {
  const org = useOrg()
  const today = useToday()
  const navigate = useNavigate()
  const data = useOrgData()
  const { projects, clients, vendors, invoices, payments, bills, expenses, loading } = data
  const [period, setPeriod] = useState<Period>('this_fy')
  const base = org.baseCurrency

  const range = useMemo(() => periodRange(period, today, org.fiscalYearStart), [period, today, org.fiscalYearStart])
  const records = useMemo(() => ({ invoices, expenses, bills, payments }), [invoices, expenses, bills, payments])
  const ps = useMemo(() => summarizePeriod(records, base, range), [records, base, range])
  const trend = useMemo(() => monthlyTrend(records, base, lastMonths(today, 12)), [records, base, today])
  const now = useMemo(() => computeFinancials(records, base, today), [records, base, today])
  const rec = useMemo(() => summarizeReceivables(invoices, base, today), [invoices, base, today])
  const pay = useMemo(() => summarizePayables(bills, base, today), [bills, base, today])
  const byProject = useMemo(() => financialsByProject(records, base, today), [records, base, today])

  const activeProjects = projects.filter((p) => !p.archived && p.status === 'active')
  const leftToInvoice = activeProjects.reduce((sum, p) => {
    const contract = toBase(p.contractValue, p.currency, base, p.fxRateToBase)
    return sum + Math.max(0, contract - (byProject.get(p.id)?.invoiced ?? 0))
  }, 0)

  // Money owed to you that's late, and bills that are late or due within a week.
  const attention = useMemo(() => {
    const soon = new Date(`${today}T00:00:00Z`)
    soon.setUTCDate(soon.getUTCDate() + 7)
    const soonIso = soon.toISOString().slice(0, 10)
    const clientName = new Map(clients.map((c) => [c.id, c.name]))
    const vendorName = new Map(vendors.map((v) => [v.id, v.name]))
    const items = [
      ...invoices
        .filter((i) => invoiceStatus(i, today) === 'overdue')
        .map((i) => ({
          id: `i-${i.id}`, to: `receivables/${i.id}`, kind: 'in' as const, due: i.dueDate,
          title: `${i.number} · ${clientName.get(i.clientId) ?? 'Unknown client'}`,
          amount: invoiceBalance(i), currency: i.currency, base: toBase(invoiceBalance(i), i.currency, base, i.fxRateToBase),
        })),
      ...bills
        .filter((b) => b.status === 'open' && billBalance(b) > 0 && b.dueDate <= soonIso)
        .map((b) => ({
          id: `b-${b.id}`, to: `payables/${b.id}`, kind: 'out' as const, due: b.dueDate,
          title: `${vendorName.get(b.vendorId) ?? 'Unknown vendor'}${b.reference ? ` #${b.reference}` : ''}`,
          amount: billBalance(b), currency: b.currency, base: toBase(billBalance(b), b.currency, base, b.fxRateToBase),
        })),
    ]
    return items.sort((a, b) => a.due.localeCompare(b.due))
  }, [invoices, bills, clients, vendors, today, base])

  const projectRows = useMemo(
    () =>
      projects
        .filter((p) => !p.archived && byProject.has(p.id))
        .map((p) => ({ ...p, fin: byProject.get(p.id)! }))
        .sort((a, b) => b.fin.profit - a.fin.profit),
    [projects, byProject],
  )

  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>

  const isEmpty = !projects.length && !invoices.length && !expenses.length && !bills.length
  if (isEmpty) return <GettingStarted hasClients={clients.length > 0} hasVendors={vendors.length > 0} />

  const periodLabel = PERIOD_LABELS[period].toLowerCase()

  return (
    <div>
      <PageHeader title="Dashboard" description={`${org.name} at a glance, in ${base}.`} />

      <div className="mb-4">
        <FilterTabs<Period> value={period} onChange={setPeriod} options={PERIOD_TABS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))} />
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Revenue" value={<Money amount={ps.revenue} currency={base} />} hint={`Invoiced ${periodLabel}`} />
        <StatCard label="Costs" value={<Money amount={ps.costs} currency={base} />} hint="Expenses and bills" />
        <StatCard
          label="Profit"
          value={<Money amount={ps.profit} currency={base} className={ps.profit < 0 ? 'text-negative' : ''} />}
          hint={ps.margin != null ? `${Math.round(ps.margin * 100)}% margin` : 'Revenue minus costs'}
        />
        <StatCard
          label="Net cash"
          value={<Money amount={ps.netCash} currency={base} className={ps.netCash < 0 ? 'text-negative' : ''} />}
          hint={`In ${formatMoney(ps.cashIn, base, { compact: true })} · out ${formatMoney(ps.cashOut, base, { compact: true })}`}
        />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <TrendChart data={trend} currency={base} />
        </Card>

        <Card className="self-start">
          <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Position today</h2>
          <dl className="divide-y divide-border text-sm">
            <PositionRow
              to={`/o/${org.id}/receivables`}
              icon={ArrowDownLeft}
              label="Owed to you"
              amount={now.receivable}
              currency={base}
              note={rec.overdueCount ? `${formatMoney(rec.overdue, base)} overdue (${rec.overdueCount})` : 'Nothing overdue'}
              alert={rec.overdueCount > 0}
            />
            <PositionRow
              to={`/o/${org.id}/payables`}
              icon={ArrowUpRight}
              label="You owe"
              amount={now.payable}
              currency={base}
              note={
                pay.overdueCount
                  ? `${formatMoney(pay.overdue, base)} overdue (${pay.overdueCount})`
                  : pay.dueSoonCount
                    ? `${formatMoney(pay.dueSoon, base)} due this week`
                    : 'Nothing due this week'
              }
              alert={pay.overdueCount > 0}
            />
            <PositionRow
              to={`/o/${org.id}/projects`}
              icon={FolderKanban}
              label="Left to invoice"
              amount={leftToInvoice}
              currency={base}
              note={`Across ${activeProjects.length} active project${activeProjects.length === 1 ? '' : 's'}`}
            />
          </dl>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Project profitability</h2>
          <DataTable
            rows={projectRows}
            initialSort={{ id: 'profit', desc: true }}
            onRowClick={(p) => navigate(`/o/${org.id}/projects/${p.id}`)}
            empty={
              <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                Invoices and costs linked to projects will show up here.
              </p>
            }
            columns={[
              {
                id: 'name',
                header: 'Project',
                sortValue: (p) => p.name.toLowerCase(),
                cell: (p) => <span className="font-medium">{p.name}</span>,
              },
              {
                id: 'invoiced',
                header: 'Invoiced',
                align: 'right',
                hideBelow: 'md',
                sortValue: (p) => p.fin.invoiced,
                cell: (p) => <Money amount={p.fin.invoiced} currency={base} muted />,
              },
              {
                id: 'costs',
                header: 'Costs',
                align: 'right',
                hideBelow: 'md',
                sortValue: (p) => p.fin.costs,
                cell: (p) => <Money amount={p.fin.costs} currency={base} muted />,
              },
              {
                id: 'margin',
                header: 'Margin',
                align: 'right',
                hideBelow: 'sm',
                sortValue: (p) => p.fin.margin,
                cell: (p) => (
                  <span className={cn('tabular', p.fin.margin != null && p.fin.margin < 0 ? 'text-negative' : 'text-muted-foreground')}>
                    {p.fin.margin == null ? '—' : `${Math.round(p.fin.margin * 100)}%`}
                  </span>
                ),
              },
              {
                id: 'profit',
                header: 'Profit',
                align: 'right',
                sortValue: (p) => p.fin.profit,
                cell: (p) => <Money amount={p.fin.profit} currency={base} className={cn('font-medium', p.fin.profit < 0 && 'text-negative')} />,
              },
            ]}
          />
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold">Needs attention</h2>
          <Card>
            {attention.length === 0 ? (
              <p className="flex items-center gap-2 px-5 py-4 text-sm text-muted-foreground">
                <Check className="size-4 text-positive" />
                No overdue invoices or bills due this week.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {attention.slice(0, 8).map((a) => {
                  const late = a.due < today
                  return (
                    <li key={a.id}>
                      <Link to={`/o/${org.id}/${a.to}`} className="flex items-start gap-3 px-5 py-3 text-sm hover:bg-muted/60">
                        {a.kind === 'in' ? (
                          <ArrowDownLeft className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Owed to you" />
                        ) : (
                          <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="You owe" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{a.title}</p>
                          <p className={cn('text-xs', late ? 'text-negative' : 'text-muted-foreground')}>
                            {late ? (
                              <span className="inline-flex items-center gap-1">
                                <CircleAlert className="size-3" />
                                {daysOverdue(a.due, today)} days overdue
                              </span>
                            ) : a.due === today ? (
                              'Due today'
                            ) : (
                              `Due ${formatIsoDate(a.due)}`
                            )}
                          </p>
                        </div>
                        <Money amount={a.amount} currency={a.currency} className="font-medium" />
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
            {attention.length > 8 ? (
              <p className="border-t border-border px-5 py-2.5 text-xs text-muted-foreground">+{attention.length - 8} more</p>
            ) : null}
          </Card>
        </section>
      </div>
    </div>
  )
}

function PositionRow({
  to,
  icon: Icon,
  label,
  amount,
  currency,
  note,
  alert,
}: {
  to: string
  icon: typeof ArrowDownLeft
  label: string
  amount: number
  currency: string
  note: string
  alert?: boolean
}) {
  return (
    <Link to={to} className="flex items-start gap-3 px-5 py-3.5 hover:bg-muted/60">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className={cn('mt-0.5 text-xs', alert ? 'text-negative' : 'text-muted-foreground')}>{note}</dd>
      </div>
      <Money amount={amount} currency={currency} className="text-base font-semibold" />
    </Link>
  )
}

function GettingStarted({ hasClients, hasVendors }: { hasClients: boolean; hasVendors: boolean }) {
  const org = useOrg()
  const steps = [
    { done: hasClients, icon: Users, title: 'Add a client', body: 'The businesses you bill.', to: 'clients?new=1' },
    { done: false, icon: FolderKanban, title: 'Create a project', body: 'Contract value and budget for a piece of work.', to: 'projects?new=1' },
    { done: false, icon: ArrowDownLeft, title: 'Send an invoice', body: 'Bill a client and track the payments.', to: 'receivables/new' },
    { done: hasVendors, icon: Receipt, title: 'Record a cost', body: 'An expense you paid, or a bill to pay.', to: 'expenses' },
  ]
  return (
    <div>
      <PageHeader title={`Welcome to ${org.name}`} description="A few steps and your dashboard fills in with revenue, costs and profit per project." />
      <div className="grid gap-3 sm:grid-cols-2">
        {steps.map((s, i) => (
          <Link key={s.title} to={`/o/${org.id}/${s.to}`}>
            <Card className="flex h-full items-start gap-4 p-5 transition-colors hover:border-primary/40">
              <span
                className={cn(
                  'flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
                  s.done ? 'bg-green-50 text-green-700' : 'bg-primary-soft text-primary',
                )}
              >
                {s.done ? <Check className="size-4" /> : i + 1}
              </span>
              <div>
                <p className="flex items-center gap-2 font-medium">
                  <s.icon className="size-4 text-muted-foreground" />
                  {s.title}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
