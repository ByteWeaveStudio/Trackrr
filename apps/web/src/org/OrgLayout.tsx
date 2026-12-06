import { ShieldAlert } from 'lucide-react'
import { doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router'
import { useUser } from '@/auth/AuthProvider'
import { EmptyState } from '@/components/EmptyState'
import { FullPageSpinner } from '@/components/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { AppShell } from '@/layout/AppShell'
import { db } from '@/lib/firebase'
import { setLastOrg } from '@/lib/lastOrg'
import { useMemberships } from './MembershipsProvider'
import { OrgDataProvider } from './OrgDataProvider'
import { OrgProvider, useOrgLoader } from './OrgProvider'

export function OrgLayout() {
  const { orgId = '' } = useParams()
  const user = useUser()
  const state = useOrgLoader(orgId)
  const { defaultOrgId, loading: membershipsLoading } = useMemberships()

  // Remember the last org the user worked in, so "/" returns here.
  const ready = state.status === 'ready'
  useEffect(() => {
    if (ready) setLastOrg(user.uid, orgId)
  }, [ready, orgId, user.uid])
  useEffect(() => {
    if (ready && !membershipsLoading && defaultOrgId !== orgId) {
      void setDoc(doc(db, 'users', user.uid), { defaultOrgId: orgId, updatedAt: serverTimestamp() }, { merge: true })
        .catch(() => {})
    }
  }, [ready, membershipsLoading, defaultOrgId, orgId, user.uid])

  if (state.status === 'loading') return <FullPageSpinner />
  if (state.status === 'denied') {
    return (
      <div className="mx-auto max-w-lg px-4 py-24">
        <EmptyState
          icon={ShieldAlert}
          title="You don't have access to this organization"
          description="It may not exist, or you haven't been invited. Ask an admin for an invite."
          action={
            <Button asChild variant="secondary">
              <Link to="/">Go to my organizations</Link>
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <OrgProvider org={state.org}>
      <OrgDataProvider orgId={orgId}>
        <AppShell />
      </OrgDataProvider>
    </OrgProvider>
  )
}
