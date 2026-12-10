import { formatMoney, type MonthPoint } from '@trackrr/core'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { cn } from '@/lib/utils'

/**
 * Categorical slots 1–2 of the reference palette (validated: CVD ΔE 26.6,
 * normal-vision ΔE 35.2). Slot 2 is under 3:1 on white, so the chart always
 * offers a table view.
 */
const SERIES_COLORS = ['#257de0', '#f47230'] as const

export type TrendMode = 'accrual' | 'cash'

const SERIES: Record<TrendMode, { key: keyof MonthPoint; label: string }[]> = {
  accrual: [
    { key: 'revenue', label: 'Revenue' },
    { key: 'costs', label: 'Costs' },
  ],
  cash: [
    { key: 'cashIn', label: 'Cash in' },
    { key: 'cashOut', label: 'Cash out' },
  ],
}

const RESULT: Record<TrendMode, { key: keyof MonthPoint; label: string }> = {
  accrual: { key: 'profit', label: 'Profit' },
  cash: { key: 'netCash', label: 'Net cash' },
}

const monthLabel = (month: string, style: 'short' | 'long' = 'short') =>
  new Intl.DateTimeFormat(undefined, { month: style, year: style === 'long' ? 'numeric' : undefined, timeZone: 'UTC' }).format(
    new Date(`${month}-01T00:00:00Z`),
  )

function Segmented<V extends string>({ value, onChange, options, label }: { value: V; onChange: (v: V) => void; options: { value: V; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md bg-muted p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded px-2.5 py-1 transition-colors',
            value === o.value ? 'bg-surface font-medium text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Monthly revenue vs costs (or cash in vs out) in base currency, with a table view. */
export function TrendChart({ data, currency, title = 'Last 12 months' }: { data: MonthPoint[]; currency: string; title?: string }) {
  const [mode, setMode] = useState<TrendMode>('accrual')
  const [view, setView] = useState<'chart' | 'table'>('chart')
  const series = SERIES[mode]
  const result = RESULT[mode]
  const money = (n: number) => formatMoney(n, currency)
  const empty = data.every((d) => series.every((s) => !d[s.key]))

  const tooltip = ({ active, payload, label }: TooltipContentProps<ValueType, NameType>) => {
    if (!active || !payload?.length) return null
    const point = payload[0]!.payload as MonthPoint
    return (
      <div className="rounded-md border border-border bg-surface px-3 py-2 text-xs shadow-lg">
        <p className="mb-1.5 font-semibold">{monthLabel(String(label), 'long')}</p>
        {series.map((s, i) => (
          <p key={s.key} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span className="size-2 rounded-sm" style={{ background: SERIES_COLORS[i] }} />
              {s.label}
            </span>
            <span className="tabular font-medium">{money(point[s.key] as number)}</span>
          </p>
        ))}
        <p className="mt-1 flex justify-between gap-6 border-t border-border pt-1">
          <span className="text-muted-foreground">{result.label}</span>
          <span className={cn('tabular font-semibold', (point[result.key] as number) < 0 && 'text-negative')}>
            {money(point[result.key] as number)}
          </span>
        </p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <div className="mt-1.5 flex gap-4 text-xs text-muted-foreground">
            {series.map((s, i) => (
              <span key={s.key} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: SERIES_COLORS[i] }} />
                {s.label}
              </span>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Segmented
            label="Basis"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'accrual', label: 'Accrual' },
              { value: 'cash', label: 'Cash' },
            ]}
          />
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'chart', label: 'Chart' },
              { value: 'table', label: 'Table' },
            ]}
          />
        </div>
      </div>

      {view === 'chart' ? (
        <div className="relative h-64" role="img" aria-label={`${title}: ${series.map((s) => s.label).join(' and ')} by month. Switch to the table view for exact values.`}>
          {empty ? (
            <p className="absolute inset-0 z-10 flex items-center justify-center text-sm text-muted-foreground">
              Nothing recorded in this period yet.
            </p>
          ) : null}
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={2} barCategoryGap="22%" margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid vertical={false} stroke="var(--color-border)" strokeDasharray="0" />
              <XAxis
                dataKey="month"
                tickFormatter={(m: string) => monthLabel(m)}
                tickLine={false}
                axisLine={{ stroke: 'var(--color-border)' }}
                tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
                interval="preserveStartEnd"
                minTickGap={8}
              />
              <YAxis
                tickFormatter={(n: number) => formatMoney(n, currency, { compact: true })}
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fontSize: 11, fill: 'var(--color-muted-foreground)' }}
              />
              <Tooltip content={tooltip} cursor={{ fill: 'var(--color-muted)', opacity: 0.6 }} />
              {series.map((s, i) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES_COLORS[i]} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="max-h-64 overflow-auto rounded-md border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Month</th>
                {series.map((s) => (
                  <th key={s.key} className="px-3 py-2 text-right font-medium">
                    {s.label}
                  </th>
                ))}
                <th className="px-3 py-2 text-right font-medium">{result.label}</th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-border">
              {data.map((d) => (
                <tr key={d.month}>
                  <td className="px-3 py-1.5">{monthLabel(d.month, 'long')}</td>
                  {series.map((s) => (
                    <td key={s.key} className="px-3 py-1.5 text-right">
                      {money(d[s.key] as number)}
                    </td>
                  ))}
                  <td className={cn('px-3 py-1.5 text-right font-medium', (d[result.key] as number) < 0 && 'text-negative')}>
                    {money(d[result.key] as number)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
