import { AUDIT_ACTION_LABELS, type AuditEntity, type AuditEntry, type WithId } from '@trackrr/core'
import { formatDistanceToNow } from 'date-fns'
import { collection, limit, onSnapshot, orderBy, query, where, type Timestamp } from 'firebase/firestore'
import { History } from 'lucide-react'
import { useEffect, useState } from 'react'
import { db } from '@/lib/firebase'
import { Card } from './ui/card'

/** Human labels for audited fields; values are formatted by the caller. */
export type FieldFormatter = Record<string, { label: string; format?: (v: unknown) => string }>

function useAuditEntries(orgId: string, entity: AuditEntity, entityId: string) {
  const [entries, setEntries] = useState<WithId<AuditEntry>[] | null>(null)
  useEffect(() => {
    const q = query(
      collection(db, 'orgs', orgId, 'auditLog'),
      where('entity', '==', entity),
      where('entityId', '==', entityId),
      orderBy('at', 'desc'),
      limit(50),
    )
    return onSnapshot(
      q,
      (snap) => setEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as AuditEntry) }))),
      () => setEntries([]),
    )
  }, [orgId, entity, entityId])
  return entries
}

function display(v: unknown, format?: (v: unknown) => string): string {
  if (v === null || v === undefined || v === '') return '—'
  if (format) return format(v)
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  return String(v)
}

export function ActivityFeed({
  orgId,
  entity,
  entityId,
  fields,
}: {
  orgId: string
  entity: AuditEntity
  entityId: string
  fields: FieldFormatter
}) {
  const entries = useAuditEntries(orgId, entity, entityId)

  return (
    <Card>
      <div className="flex items-center gap-2 border-b border-border px-5 py-3">
        <History className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">Activity</h2>
      </div>
      {entries === null ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">No activity yet.</p>
      ) : (
        <ol className="divide-y divide-border">
          {entries.map((e) => {
            const at = (e.at as Timestamp | null)?.toDate?.()
            const changed = Object.entries(e.changes ?? {}).filter(([k]) => k in fields && k !== 'archived')
            return (
              <li key={e.id} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p>
                    <span className="font-medium">{e.actorName ?? 'Someone'}</span>{' '}
                    <span className="text-muted-foreground">{AUDIT_ACTION_LABELS[e.action]} this record</span>
                  </p>
                  {at ? (
                    <time dateTime={at.toISOString()} title={at.toLocaleString()} className="text-xs text-muted-foreground">
                      {formatDistanceToNow(at, { addSuffix: true })}
                    </time>
                  ) : null}
                </div>
                {e.action === 'update' && changed.length ? (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-muted-foreground">
                    {changed.map(([k, c]) => (
                      <li key={k}>
                        <span className="text-foreground">{fields[k].label}</span>:{' '}
                        <span className="line-through decoration-muted-foreground/50">{display(c.from, fields[k].format)}</span>
                        {' → '}
                        <span className="text-foreground">{display(c.to, fields[k].format)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ol>
      )}
    </Card>
  )
}
