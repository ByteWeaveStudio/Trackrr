import type { Bill, Client, Expense, Invoice, Payment, Project, Vendor, WithId } from '@trackrr/core'
import { collection, doc, onSnapshot, type DocumentData } from 'firebase/firestore'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { db } from '@/lib/firebase'

interface OrgData {
  clients: WithId<Client>[]
  vendors: WithId<Vendor>[]
  projects: WithId<Project>[]
  invoices: WithId<Invoice>[]
  payments: WithId<Payment>[]
  bills: WithId<Bill>[]
  expenses: WithId<Expense>[]
  /** Expense categories from settings, in the admin's order. */
  categories: string[]
  loading: boolean
  error: string | null
}

const OrgDataContext = createContext<OrgData | null>(null)

type Key = 'clients' | 'vendors' | 'projects' | 'invoices' | 'payments' | 'bills' | 'expenses'
const KEYS: Key[] = ['clients', 'vendors', 'projects', 'invoices', 'payments', 'bills', 'expenses']

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)

/**
 * Live listeners on the active org's records. Volumes are small, so the
 * whole set is kept in memory and every page derives what it needs from it.
 */
export function OrgDataProvider({ orgId, children }: { orgId: string; children: ReactNode }) {
  const [data, setData] = useState<Partial<Record<Key, WithId<DocumentData>[]>>>({})
  const [categories, setCategories] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setData({})
    setCategories([])
    setError(null)
    const onError = (err: { code: string }) => setError(err.code === 'resource-exhausted' ? 'quota' : err.code)
    const unsubs = KEYS.map((key) =>
      onSnapshot(
        collection(db, 'orgs', orgId, key),
        (snap) => setData((prev) => ({ ...prev, [key]: snap.docs.map((d) => ({ id: d.id, ...d.data() })) })),
        onError,
      ),
    )
    unsubs.push(
      onSnapshot(
        doc(db, 'orgs', orgId, 'settings', 'categories'),
        (snap) => setCategories((snap.data()?.expense as string[] | undefined) ?? []),
        onError,
      ),
    )
    return () => unsubs.forEach((u) => u())
  }, [orgId])

  const value = useMemo<OrgData>(
    () => ({
      clients: ((data.clients ?? []) as WithId<Client>[]).slice().sort(byName),
      vendors: ((data.vendors ?? []) as WithId<Vendor>[]).slice().sort(byName),
      projects: ((data.projects ?? []) as WithId<Project>[]).slice().sort(byName),
      // newest first; drafts (no number) sort by issue date like the rest
      invoices: ((data.invoices ?? []) as WithId<Invoice>[])
        .slice()
        .sort((a, b) => b.issueDate.localeCompare(a.issueDate) || (b.seq ?? Infinity) - (a.seq ?? Infinity)),
      payments: ((data.payments ?? []) as WithId<Payment>[]).slice().sort((a, b) => b.date.localeCompare(a.date)),
      bills: ((data.bills ?? []) as WithId<Bill>[]).slice().sort((a, b) => b.issueDate.localeCompare(a.issueDate)),
      expenses: ((data.expenses ?? []) as WithId<Expense>[]).slice().sort((a, b) => b.date.localeCompare(a.date)),
      categories,
      loading: KEYS.some((k) => !data[k]) && !error,
      error,
    }),
    [data, categories, error],
  )

  return <OrgDataContext.Provider value={value}>{children}</OrgDataContext.Provider>
}

export function useOrgData(): OrgData {
  const ctx = useContext(OrgDataContext)
  if (!ctx) throw new Error('useOrgData must be used inside <OrgDataProvider>')
  return ctx
}
