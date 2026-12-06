import type { Org, Role } from '@trackrr/core'
import { collectionGroup, doc, onSnapshot, query, where } from 'firebase/firestore'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useUser } from '@/auth/AuthProvider'
import { db } from '@/lib/firebase'

export interface OrgSummary {
  id: string
  name: string
  role: Role
  baseCurrency: string
}

interface MembershipsState {
  orgs: OrgSummary[]
  defaultOrgId: string | null
  loading: boolean
}

const MembershipsContext = createContext<MembershipsState | null>(null)

/**
 * Every org the signed-in user belongs to (via a collection-group query on
 * members), plus their preferred default org. Feeds the org switcher and the
 * post-login redirect.
 */
export function MembershipsProvider({ children }: { children: ReactNode }) {
  const user = useUser()
  const [roles, setRoles] = useState<Record<string, Role> | null>(null)
  const [orgDocs, setOrgDocs] = useState<Record<string, Org>>({})
  const [defaultOrgId, setDefaultOrgId] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    const q = query(collectionGroup(db, 'members'), where('uid', '==', user.uid))
    return onSnapshot(
      q,
      (snap) => {
        const next: Record<string, Role> = {}
        for (const d of snap.docs) {
          const orgId = d.ref.parent.parent?.id
          if (orgId) next[orgId] = d.data().role as Role
        }
        setRoles(next)
      },
      () => setRoles({}),
    )
  }, [user.uid])

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => setDefaultOrgId((snap.data()?.defaultOrgId as string | undefined) ?? null),
        () => setDefaultOrgId(null),
      ),
    [user.uid],
  )

  const orgIdsKey = roles ? Object.keys(roles).sort().join(',') : ''
  useEffect(() => {
    if (!orgIdsKey) return
    const unsubs = orgIdsKey.split(',').map((orgId) =>
      onSnapshot(
        doc(db, 'orgs', orgId),
        (snap) => {
          if (snap.exists()) setOrgDocs((prev) => ({ ...prev, [orgId]: snap.data() as Org }))
        },
        // Access can disappear (sign-out, removal from org); the membership
        // listener drops the org from the list, so just stop listening quietly.
        () => {},
      ),
    )
    return () => unsubs.forEach((u) => u())
  }, [orgIdsKey])

  const value = useMemo<MembershipsState>(() => {
    const orgs: OrgSummary[] = Object.entries(roles ?? {})
      .filter(([id]) => orgDocs[id])
      .map(([id, role]) => ({ id, role, name: orgDocs[id].name, baseCurrency: orgDocs[id].baseCurrency }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const waitingForOrgDocs = roles != null && Object.keys(roles).some((id) => !orgDocs[id])
    return {
      orgs,
      defaultOrgId: defaultOrgId ?? null,
      loading: roles == null || defaultOrgId === undefined || waitingForOrgDocs,
    }
  }, [roles, orgDocs, defaultOrgId])

  return <MembershipsContext.Provider value={value}>{children}</MembershipsContext.Provider>
}

export function useMemberships(): MembershipsState {
  const ctx = useContext(MembershipsContext)
  if (!ctx) throw new Error('useMemberships must be used inside <MembershipsProvider>')
  return ctx
}
