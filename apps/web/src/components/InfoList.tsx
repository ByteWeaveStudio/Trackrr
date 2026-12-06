import type { ReactNode } from 'react'
import { Card } from './ui/card'

/** Label/value pairs for detail pages. Empty values are skipped. */
export function InfoList({ title, items }: { title: string; items: { label: string; value: ReactNode }[] }) {
  const visible = items.filter((i) => i.value !== '' && i.value !== null && i.value !== undefined)
  return (
    <Card>
      <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">{title}</h2>
      {visible.length ? (
        <dl className="divide-y divide-border">
          {visible.map((i) => (
            <div key={i.label} className="grid grid-cols-3 gap-3 px-5 py-2.5 text-sm">
              <dt className="text-muted-foreground">{i.label}</dt>
              <dd className="col-span-2 whitespace-pre-line break-words">{i.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="px-5 py-4 text-sm text-muted-foreground">No details added.</p>
      )}
    </Card>
  )
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card className="px-4 py-3.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  )
}
