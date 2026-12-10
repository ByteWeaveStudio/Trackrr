import {
  AGEING_BUCKETS,
  AGEING_LABELS,
  PERIOD_LABELS,
  ageingReport,
  billBalance,
  formatIsoDate,
  invoiceBalance,
  minorToDecimalString,
  monthlyTrend,
  monthsInRange,
  periodRange,
  recordsWhere,
  summarizePeriod,
  toBase,
  type AgeingRow,
  type DateRange,
  type LedgerRecords,
  type Period,
  type PeriodSummary,
} from '@trackrr/core'
import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DataTable, type Column } from '@/components/DataTable'
import { StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs } from '@/components/Toolbar'
import { TrendChart } from '@/components/TrendChart'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { downloadCsv, slug } from '@/lib/download'
import { cn } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

const REPORTS = ['monthly', 'projects', 'clients', 'ageing'] as const
type Report = (typeof REPORTS)[number]
const REPORT_LABELS: Record<Report, string> = {
  monthly: 'Monthly',
  projects: 'Projects',
  clients: 'Clients',
  ageing: 'Ageing',
}

type RangeChoice = Period | 'custom'
const RANGE_TABS: RangeChoice[] = ['this_month', 'last_month', 'this_quarter', 'this_fy', 'last_fy', 'all', 'custom']

type ProjectRow = PeriodSummary & { id: string; name: string; client: string; contract: number; archived: boolean }

const pct = (n: number | null) => (n == null ? '' : `${Math.round(n * 100)}%`)

export function ReportsPage() {
  const org = useOrg()
  const today = useToday()
  const navigate = useNavigate()
  const { projects, clients, vendors, invoices, payments, bills, expenses, loading } = useOrgData()
  const [params, setParams] = useSearchParams()
  const report: Report = REPORTS.includes(params.get('report') as Report) ? (params.get('report') as Report) : 'monthly'
  const [choice, setChoice] = useState<RangeChoice>('this_fy')
  const [custom, setCustom] = useState<DateRange>(() => ({ from: `${today.slice(0, 4)}-01-01`, to: today }))
  const base = org.baseCurrency

  const records: LedgerRecords = useMemo(() => ({ invoices, expenses, bills, payments }), [invoices, expenses, bills, payments])

  // 'All time' still needs concrete months for the monthly report: from the first record to today.
  const firstDate = useMemo(() => {
    const dates = [
      ...invoices.filter((i) => i.status === 'issued').map((i) => i.issueDate),
      ...expenses.map((e) => e.date),
      ...payments.map((p) => p.date),
    ]
    return dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : today
  }, [invoices, expenses, payments, today])

  const customValid = Boolean(custom.from && custom.to && custom.from <= custom.to)
  const range = useMemo(
    (): DateRange | null =>
      choice === 'custom' ? (customValid ? custom : null) : periodRange(choice, today, org.fiscalYearStart),
    [choice, custom, customValid, today, org.fiscalYearStart],
  )
  const span = useMemo((): DateRange => range ?? { from: firstDate < today ? firstDate : today, to: today }, [range, firstDate, today])
  const rangeLabel = choice !== 'custom' ? PERIOD_LABELS[choice] : customValid ? `${formatIsoDate(custom.from)} – ${formatIsoDate(custom.to)}` : PERIOD_LABELS.all
  const fileSuffix = range ? `${range.from}_to_${range.to}` : `all-time_to_${today}`

  const total = useMemo(() => summarizePeriod(records, base, range), [records, base, range])
  const months = useMemo(() => monthlyTrend(records, base, monthsInRange(span)), [records, base, span])

  const projectRows = useMemo((): ProjectRow[] => {
    const rows: ProjectRow[] = projects
      .map((p) => ({
        id: p.id,
        name: p.name,
        archived: p.archived,
        client: p.clientId ? (clients.find((c) => c.id === p.clientId)?.name ?? 'Unknown client') : 'Internal',
        contract: toBase(p.contractValue, p.currency, base, p.fxRateToBase),
        ...summarizePeriod(recordsWhere(records, { projectId: p.id }), base, range),
      }))
      .filter((r) => r.revenue || r.costs || r.cashIn || r.cashOut || !r.archived)
    const overhead = summarizePeriod(recordsWhere(records, { projectId: null }), base, range)
    if (overhead.revenue || overhead.costs || overhead.cashIn || overhead.cashOut) {
      rows.push({ id: '', name: 'No project', archived: false, client: 'Overheads and unassigned', contract: 0, ...overhead })
    }
    return rows
  }, [projects, clients, records, base, range])

  const clientRows = useMemo(() => {
    return clients
      .map((c) => {
        const own = invoices.filter((i) => i.clientId === c.id && i.status === 'issued')
        return {
          id: c.id,
          name: c.name,
          ...summarizePeriod(recordsWhere(records, { clientId: c.id }), base, range),
          outstanding: own.reduce((s, i) => s + toBase(invoiceBalance(i), i.currency, base, i.fxRateToBase), 0),
          share: 0,
        }
      })
      .filter((r) => r.revenue || r.cashIn || r.outstanding)
      .map((r, _, all) => {
        const sum = all.reduce((s, x) => s + x.revenue, 0)
        return { ...r, share: sum > 0 ? r.revenue / sum : 0 }
      })
  }, [clients, invoices, records, base, range])

  const [ageingSide, setAgeingSide] = useState<'in' | 'out'>('in')
  const ageing = useMemo(() => {
    const items =
      ageingSide === 'in'
        ? invoices
            .filter((i) => i.status === 'issued')
            .map((i) => ({ partyId: i.clientId, dueDate: i.dueDate, amount: toBase(invoiceBalance(i), i.currency, base, i.fxRateToBase) }))
        : bills
            .filter((b) => b.status === 'open')
            .map((b) => ({ partyId: b.vendorId, dueDate: b.dueDate, amount: toBase(billBalance(b), b.currency, base, b.fxRateToBase) }))
    const names = new Map((ageingSide === 'in' ? clients : vendors).map((c) => [c.id, c.name]))
    const r = ageingReport(items, today)
    return { ...r, rows: r.rows.map((row) => ({ ...row, name: names.get(row.id) ?? 'Unknown' })) }
  }, [ageingSide, invoices, bills, clients, vendors, base, today])

  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>

  const amt = (n: number) => minorToDecimalString(n, base)

  const exportCsv = () => {
    const name = `${slug(org.name)}-${report}`
    if (report === 'monthly') {
      downloadCsv(`${name}-${fileSuffix}.csv`, [
        ['Month', `Revenue (${base})`, `Costs (${base})`, `Profit (${base})`, `Cash in (${base})`, `Cash out (${base})`, `Net cash (${base})`],
        ...months.map((m) => [m.month, amt(m.revenue), amt(m.costs), amt(m.profit), amt(m.cashIn), amt(m.cashOut), amt(m.netCash)]),
        ['Total', amt(total.revenue), amt(total.costs), amt(total.profit), amt(total.cashIn), amt(total.cashOut), amt(total.netCash)],
      ])
    } else if (report === 'projects') {
      downloadCsv(`${name}-${fileSuffix}.csv`, [
        ['Project', 'Client', `Contract value (${base})`, `Revenue (${base})`, `Costs (${base})`, `Profit (${base})`, 'Margin', `Received (${base})`, `Paid out (${base})`],
        ...projectRows.map((r) => [r.name, r.client, amt(r.contract), amt(r.revenue), amt(r.costs), amt(r.profit), pct(r.margin), amt(r.cashIn), amt(r.cashOut)]),
      ])
    } else if (report === 'clients') {
      downloadCsv(`${name}-${fileSuffix}.csv`, [
        ['Client', `Invoiced (${base})`, 'Share of revenue', `Received (${base})`, `Outstanding today (${base})`],
        ...clientRows.map((r) => [r.name, amt(r.revenue), pct(r.share), amt(r.cashIn), amt(r.outstanding)]),
      ])
    } else {
      downloadCsv(`${name}-${ageingSide === 'in' ? 'receivables' : 'payables'}-${today}.csv`, [
        [ageingSide === 'in' ? 'Client' : 'Vendor', ...AGEING_BUCKETS.map((b) => `${AGEING_LABELS[b]} (${base})`), `Total (${base})`],
        ...ageing.rows.map((r) => [r.name, ...AGEING_BUCKETS.map((b) => amt(r[b])), amt(r.total)]),
        ['Total', ...AGEING_BUCKETS.map((b) => amt(ageing.total[b])), amt(ageing.total.total)],
      ])
    }
  }

  const money = <R,>(pick: (r: R) => number, opts: { muted?: boolean; signed?: boolean } = {}) => ({
    align: 'right' as const,
    sortValue: pick,
    cell: (r: R) => {
      const n = pick(r)
      return <Money amount={n} currency={base} muted={opts.muted} className={cn(opts.signed && 'font-medium', opts.signed && n < 0 && 'text-negative')} />
    },
  })

  return (
    <div>
      <PageHeader
        title="Reports"
        description={`Figures in ${base}, converted at each record's stored rate.`}
        actions={
          <Button variant="secondary" onClick={exportCsv}>
            <Download className="size-4" />
            Export CSV
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-border pb-4">
        <FilterTabs<Report>
          value={report}
          onChange={(r) => setParams(r === 'monthly' ? {} : { report: r }, { replace: true })}
          options={REPORTS.map((r) => ({ value: r, label: REPORT_LABELS[r] }))}
        />
      </div>

      {report !== 'ageing' ? (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <FilterTabs<RangeChoice>
            value={choice}
            onChange={setChoice}
            options={RANGE_TABS.map((p) => ({ value: p, label: p === 'custom' ? 'Custom' : PERIOD_LABELS[p] }))}
          />
          {choice === 'custom' ? (
            <div className="flex items-center gap-2 text-sm">
              <Input
                type="date"
                aria-label="From"
                className="w-40"
                value={custom.from}
                max={custom.to || undefined}
                onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))}
              />
              <span className="text-muted-foreground">to</span>
              <Input
                type="date"
                aria-label="To"
                className="w-40"
                value={custom.to}
                min={custom.from || undefined}
                onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
              />
              {!customValid ? <span className="text-xs text-negative">Pick a start date on or before the end date.</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {report === 'monthly' ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Revenue" value={<Money amount={total.revenue} currency={base} />} hint={rangeLabel} />
            <StatCard label="Costs" value={<Money amount={total.costs} currency={base} />} hint="Expenses and bills" />
            <StatCard
              label="Profit"
              value={<Money amount={total.profit} currency={base} className={total.profit < 0 ? 'text-negative' : ''} />}
              hint={total.margin != null ? `${pct(total.margin)} margin` : 'Revenue minus costs'}
            />
            <StatCard
              label="Net cash"
              value={<Money amount={total.netCash} currency={base} className={total.netCash < 0 ? 'text-negative' : ''} />}
              hint="Received minus paid out"
            />
          </div>
          <Card className="p-5">
            <TrendChart data={months} currency={base} title={`By month · ${rangeLabel}`} />
          </Card>
        </>
      ) : null}

      {report === 'projects' ? (
        <DataTable
          rows={projectRows}
          initialSort={{ id: 'profit', desc: true }}
          onRowClick={(r) => r.id && navigate(`/o/${org.id}/projects/${r.id}`)}
          empty={<Empty>No projects yet.</Empty>}
          columns={[
              {
                id: 'name',
                header: 'Project',
                sortValue: (r) => r.name.toLowerCase(),
                cell: (r) => (
                  <div className="min-w-0">
                    <p className={cn('truncate font-medium', !r.id && 'italic')}>{r.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.client}</p>
                  </div>
                ),
              },
              {
                id: 'contract',
                header: 'Contract',
                align: 'right',
                hideBelow: 'lg',
                sortValue: (r) => r.contract,
                cell: (r) => (r.id ? <Money amount={r.contract} currency={base} muted /> : <span className="text-muted-foreground">—</span>),
              },
              { id: 'revenue', header: 'Revenue', hideBelow: 'sm', ...money((r: ProjectRow) => r.revenue) },
              { id: 'costs', header: 'Costs', hideBelow: 'sm', ...money((r: ProjectRow) => r.costs) },
              {
                id: 'margin',
                header: 'Margin',
                align: 'right',
                hideBelow: 'md',
                sortValue: (r) => r.margin,
                cell: (r) => <span className={cn('tabular', r.margin != null && r.margin < 0 ? 'text-negative' : 'text-muted-foreground')}>{pct(r.margin) || '—'}</span>,
              },
              { id: 'profit', header: 'Profit', ...money((r: ProjectRow) => r.profit, { signed: true }) },
              { id: 'cash', header: 'Net cash', hideBelow: 'lg', ...money((r: ProjectRow) => r.netCash, { muted: true }) },
            ]}
          footer={<TotalsRow label={`${projectRows.length} rows`} cells={[{ hide: 'lg' }, { v: total.revenue, hide: 'sm' }, { v: total.costs, hide: 'sm' }, { hide: 'md', text: pct(total.margin) }, { v: total.profit }, { v: total.netCash, hide: 'lg' }]} currency={base} />}
        />
      ) : null}

      {report === 'clients' ? (
        <DataTable
          rows={clientRows}
          initialSort={{ id: 'revenue', desc: true }}
          onRowClick={(r) => navigate(`/o/${org.id}/clients/${r.id}`)}
          empty={<Empty>No invoices to clients in this period.</Empty>}
          columns={[
            { id: 'name', header: 'Client', sortValue: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
            {
              id: 'share',
              header: 'Share',
              hideBelow: 'md',
              sortValue: (r) => r.share,
              cell: (r) => (
                <div className="flex items-center gap-2">
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${Math.round(r.share * 100)}%` }} />
                  </div>
                  <span className="tabular text-xs text-muted-foreground">{pct(r.share)}</span>
                </div>
              ),
            },
            { id: 'revenue', header: 'Invoiced', align: 'right', sortValue: (r) => r.revenue, cell: (r) => <Money amount={r.revenue} currency={base} className="font-medium" /> },
            { id: 'received', header: 'Received', align: 'right', hideBelow: 'sm', sortValue: (r) => r.cashIn, cell: (r) => <Money amount={r.cashIn} currency={base} muted /> },
            { id: 'outstanding', header: 'Outstanding today', align: 'right', hideBelow: 'sm', sortValue: (r) => r.outstanding, cell: (r) => <Money amount={r.outstanding} currency={base} muted /> },
          ]}
          footer={
            clientRows.length > 1 ? (
              <TotalsRow
                label={`${clientRows.length} clients`}
                currency={base}
                cells={[
                  { hide: 'md' },
                  { v: clientRows.reduce((s, r) => s + r.revenue, 0) },
                  { v: clientRows.reduce((s, r) => s + r.cashIn, 0), hide: 'sm' },
                  { v: clientRows.reduce((s, r) => s + r.outstanding, 0), hide: 'sm' },
                ]}
              />
            ) : null
          }
        />
      ) : null}

      {report === 'ageing' ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <FilterTabs<'in' | 'out'>
              value={ageingSide}
              onChange={setAgeingSide}
              options={[
                { value: 'in', label: 'Receivables' },
                { value: 'out', label: 'Payables' },
              ]}
            />
            <p className="text-sm text-muted-foreground">Open balances as of today, by days past due.</p>
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {AGEING_BUCKETS.map((b) => (
              <StatCard
                key={b}
                label={AGEING_LABELS[b]}
                value={<Money amount={ageing.total[b]} currency={base} className={b !== 'current' && ageing.total[b] > 0 ? 'text-negative' : ''} />}
                hint={ageing.total.total > 0 ? `${pct(ageing.total[b] / ageing.total.total)} of open` : undefined}
              />
            ))}
          </div>
          <DataTable
            rows={ageing.rows}
            initialSort={{ id: 'total', desc: true }}
            onRowClick={(r) => navigate(`/o/${org.id}/${ageingSide === 'in' ? 'clients' : 'vendors'}/${r.id}`)}
            empty={<Empty>{ageingSide === 'in' ? 'Nothing owed to you right now.' : 'No unpaid bills right now.'}</Empty>}
            columns={[
              { id: 'name', header: ageingSide === 'in' ? 'Client' : 'Vendor', sortValue: (r) => r.name.toLowerCase(), cell: (r) => <span className="font-medium">{r.name}</span> },
              ...AGEING_BUCKETS.map(
                (b): Column<AgeingRow & { name: string }> => ({
                  id: b,
                  header: AGEING_LABELS[b],
                  align: 'right',
                  hideBelow: b === 'current' ? 'sm' : 'md',
                  sortValue: (r) => r[b],
                  cell: (r) => (r[b] ? <Money amount={r[b]} currency={base} className={b === 'd90_plus' ? 'text-negative' : ''} /> : <span className="text-muted-foreground">—</span>),
                }),
              ),
              { id: 'total', header: 'Total', align: 'right', sortValue: (r) => r.total, cell: (r) => <Money amount={r.total} currency={base} className="font-semibold" /> },
            ]}
            footer={
              ageing.rows.length > 1 ? (
                <TotalsRow
                  label={`${ageing.rows.length} ${ageingSide === 'in' ? 'clients' : 'vendors'}`}
                  currency={base}
                  cells={[...AGEING_BUCKETS.map((b) => ({ v: ageing.total[b], hide: (b === 'current' ? 'sm' : 'md') as 'sm' | 'md' })), { v: ageing.total.total }]}
                />
              ) : null
            }
          />
        </>
      ) : null}
    </div>
  )
}

const HIDE = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' }

function TotalsRow({ label, cells, currency }: { label: string; currency: string; cells: { v?: number; text?: string; hide?: 'sm' | 'md' | 'lg' }[] }) {
  return (
    <tr>
      <td className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{label}</td>
      {cells.map((c, i) => (
        <td key={i} className={cn('px-4 py-2.5 text-right text-sm font-semibold', c.hide && HIDE[c.hide])}>
          {c.v !== undefined ? <Money amount={c.v} currency={currency} className={c.v < 0 ? 'text-negative' : ''} /> : <span className="tabular text-muted-foreground">{c.text}</span>}
        </td>
      ))}
    </tr>
  )
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">{children}</p>
}
