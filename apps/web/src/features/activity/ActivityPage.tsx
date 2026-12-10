import { AUDIT_ACTION_LABELS, AUDIT_ENTITIES, formatMoney, type AuditEntity, type AuditEntry, type WithId } from '@trackrr/core'
import { format, isToday, isYesterday } from 'date-fns'
import { collection, limit, onSnapshot, orderBy, query, where, type Timestamp } from 'firebase/firestore'
import { History } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { db } from '@/lib/firebase'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'

const PAGE = 50

const ENTITY_LABELS: Record<AuditEntity, { one: string; many: string }> = {
  projects: { one: 'project', many: 'Projects' },
  clients: { one: 'client', many: 'Clients' },
  vendors: { one: 'vendor', many: 'Vendors' },
  invoices: { one: 'invoice', many: 'Invoices' },
  payments: { one: 'payment', many: 'Payments' },
  bills: { one: 'bill', many: 'Bills' },
  expenses: { one: 'expense', many: 'Expenses' },
}

/** "dueDate" → "due date", "fxRateToBase" → "exchange rate". */
const FIELD_NAMES: Record<string, string> = { fxRateToBase: 'exchange rate', clientId: 'client', vendorId: 'vendor', projectId: 'project', lineItems: 'line items' }
const fieldName = (k: string) => FIELD_NAMES[k] ?? k.replace(/([A-Z])/g, ' $1').toLowerCase()

type Filter = 'all' | AuditEntity

export function ActivityPage() {
  const org = useOrg()
  const data = useOrgData()
  const [filter, setFilter] = useState<Filter>('all')
  const [count, setCount] = useState(PAGE)
  const [entries, setEntries] = useState<WithId<AuditEntry>[] | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const base = collection(db, 'orgs', org.id, 'auditLog')
    const q =
      filter === 'all'
        ? query(base, orderBy('at', 'desc'), limit(count))
        : query(base, where('entity', '==', filter), orderBy('at', 'desc'), limit(count))
    return onSnapshot(
      q,
      (snap) => {
        setError(false)
        setEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as AuditEntry) })))
      },
      () => setError(true),
    )
  }, [org.id, filter, count])

  // What each entry points at: a readable name and where it lives in the app.
  const describe = useMemo(() => {
    const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]))
    const clients = byId(data.clients)
    const vendors = byId(data.vendors)
    const projects = byId(data.projects)
    const invoices = byId(data.invoices)
    const bills = byId(data.bills)
    const expenses = byId(data.expenses)
    const payments = byId(data.payments)
    const vendorName = (id: string | null | undefined) => (id ? vendors.get(id)?.name : undefined)
    return (e: AuditEntry): { name: string; to: string | null } => {
      const o = `/o/${org.id}`
      switch (e.entity) {
        case 'clients':
          return { name: clients.get(e.entityId)?.name ?? 'a client', to: `${o}/clients/${e.entityId}` }
        case 'vendors':
          return { name: vendors.get(e.entityId)?.name ?? 'a vendor', to: `${o}/vendors/${e.entityId}` }
        case 'projects':
          return { name: projects.get(e.entityId)?.name ?? 'a project', to: `${o}/projects/${e.entityId}` }
        case 'invoices': {
          const inv = invoices.get(e.entityId)
          return { name: inv ? (inv.number ?? 'a draft invoice') : 'an invoice', to: `${o}/receivables/${e.entityId}` }
        }
        case 'bills': {
          const b = bills.get(e.entityId)
          return { name: b ? `${vendorName(b.vendorId) ?? 'a vendor'}'s bill${b.reference ? ` #${b.reference}` : ''}` : 'a bill', to: `${o}/payables/${e.entityId}` }
        }
        case 'expenses': {
          const x = expenses.get(e.entityId)
          if (!x) return { name: 'an expense', to: `${o}/expenses` }
          return { name: `“${x.description}”`, to: x.billId ? `${o}/payables/${x.billId}` : `${o}/expenses` }
        }
        case 'payments': {
          const p = payments.get(e.entityId)
          if (!p) return { name: 'a payment', to: null }
          const parent = p.direction === 'in' ? invoices.get(p.invoiceId ?? '') : bills.get(p.billId ?? '')
          const amount = parent ? formatMoney(p.amount, parent.currency) : ''
          return p.direction === 'in'
            ? { name: `a ${amount} payment on ${(parent as { number?: string | null } | undefined)?.number ?? 'an invoice'}`, to: `${o}/receivables/${p.invoiceId}` }
            : { name: `a ${amount} payment to ${vendorName((parent as { vendorId?: string } | undefined)?.vendorId) ?? 'a vendor'}`, to: `${o}/payables/${p.billId}` }
        }
      }
    }
  }, [data, org.id])

  const days = useMemo(() => {
    const groups: { label: string; items: WithId<AuditEntry>[] }[] = []
    for (const e of entries ?? []) {
      const at = (e.at as Timestamp | null)?.toDate?.() ?? new Date()
      const label = isToday(at) ? 'Today' : isYesterday(at) ? 'Yesterday' : format(at, 'EEEE, d MMMM yyyy')
      const last = groups.at(-1)
      if (last?.label === label) last.items.push(e)
      else groups.push({ label, items: [e] })
    }
    return groups
  }, [entries])

  return (
    <div className="max-w-4xl">
      <PageHeader title="Activity" description="Every change to projects, contacts, invoices, bills, expenses and payments, newest first." />
      <div className="mb-5">
        <FilterTabs<Filter>
          value={filter}
          onChange={(f) => {
            setFilter(f)
            setCount(PAGE)
            setEntries(null)
          }}
          options={[{ value: 'all', label: 'All' }, ...AUDIT_ENTITIES.map((e) => ({ value: e, label: ENTITY_LABELS[e].many }))]}
        />
      </div>

      {error ? (
        <p className="rounded-lg border border-border bg-surface px-5 py-4 text-sm text-negative">
          Couldn't load the activity log. If you just deployed, the database index may still be building; try again in a few minutes.
        </p>
      ) : entries === null ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <EmptyState icon={History} title="Nothing here yet" description="Changes people make will be listed here as they happen." />
      ) : (
        <div className="space-y-6">
          {days.map((day) => (
            <section key={day.label}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{day.label}</h2>
              <Card>
                <ol className="divide-y divide-border">
                  {day.items.map((e) => {
                    const at = (e.at as Timestamp | null)?.toDate?.()
                    const { name, to } = describe(e)
                    const fields = e.action === 'update' ? Object.keys(e.changes ?? {}).filter((k) => k !== 'archived') : []
                    return (
                      <li key={e.id} className="flex gap-4 px-5 py-3 text-sm">
                        <time className="tabular w-12 shrink-0 pt-px text-xs text-muted-foreground" dateTime={at?.toISOString()} title={at?.toLocaleString()}>
                          {at ? format(at, 'HH:mm') : ''}
                        </time>
                        <div className="min-w-0 flex-1">
                          <p>
                            <span className="font-medium">{e.actorName ?? 'Someone'}</span>{' '}
                            <span className="text-muted-foreground">
                              {AUDIT_ACTION_LABELS[e.action]} {e.entity === 'payments' ? '' : `${ENTITY_LABELS[e.entity].one} `}
                            </span>
                            {to ? (
                              <Link to={to} className="font-medium text-primary hover:underline">
                                {name}
                              </Link>
                            ) : (
                              <span className="font-medium">{name}</span>
                            )}
                          </p>
                          {fields.length ? (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">Changed {fields.map(fieldName).join(', ')}</p>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </Card>
            </section>
          ))}
          {entries.length >= count ? (
            <div className="text-center">
              <Button variant="secondary" onClick={() => setCount((c) => c + PAGE)}>
                Show older activity
              </Button>
            </div>
          ) : (
            <p className="text-center text-xs text-muted-foreground">That's everything.</p>
          )}
        </div>
      )}
    </div>
  )
}
