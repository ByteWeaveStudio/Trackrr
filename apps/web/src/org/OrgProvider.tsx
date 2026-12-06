import type { Member, Org, Role } from '@trackrr/core'
import { doc, onSnapshot } from 'firebase/firestore'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useUser } from '@/auth/AuthProvider'
import { db } from '@/lib/firebase'

export interface ActiveOrg extends Org {
  id: string
  role: Role
}

type OrgState =
  | { status: 'loading' }
  | { status: 'denied' }
  | { status: 'ready'; org: ActiveOrg }

const OrgContext = createContext<ActiveOrg | null>(null)

/**
 * Loads the org in the URL plus the caller's membership directly, so it works
 * immediately after createOrg (before the memberships list catches up).
 */
export function useOrgLoader(orgId: string): OrgState {
  const user = useUser()
  const [org, setOrg] = useState<Org | null | 'denied'>(null)
  const [member, setMember] = useState<Member | null | 'denied'>(null)

  useEffect(() => {
    setOrg(null)
    setMember(null)
    const unsubOrg = onSnapshot(
      doc(db, 'orgs', orgId),
      (s) => setOrg(s.exists() ? (s.data() as Org) : 'denied'),
      () => setOrg('denied'),
    )
    const unsubMember = onSnapshot(
      doc(db, 'orgs', orgId, 'members', user.uid),
      (s) => setMember(s.exists() ? (s.data() as Member) : 'denied'),
      () => setMember('denied'),
    )
    return () => {
      unsubOrg()
      unsubMember()
    }
  }, [orgId, user.uid])

  if (org === 'denied' || member === 'denied') return { status: 'denied' }
  if (!org || !member) return { status: 'loading' }
  return { status: 'ready', org: { ...org, id: orgId, role: member.role } }
}

export function OrgProvider({ org, children }: { org: ActiveOrg; children: ReactNode }) {
  return <OrgContext.Provider value={org}>{children}</OrgContext.Provider>
}

export function useOrg(): ActiveOrg {
  const ctx = useContext(OrgContext)
  if (!ctx) throw new Error('useOrg must be used inside an org route')
  return ctx
}
