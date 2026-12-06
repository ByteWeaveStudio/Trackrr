import { Navigate } from 'react-router'
import { useUser } from '@/auth/AuthProvider'
import { getLastOrg } from '@/lib/lastOrg'
import { FullPageSpinner } from '@/components/FullPageSpinner'
import { useMemberships } from '@/org/MembershipsProvider'

/** "/" → the user's last org, their first org, or onboarding. */
export function RootRedirect() {
  const user = useUser()
  const { orgs, defaultOrgId, loading } = useMemberships()
  if (loading) return <FullPageSpinner />
  if (!orgs.length) return <Navigate to="/onboarding" replace />
  const preferred = [getLastOrg(user.uid), defaultOrgId]
  const target = preferred.map((id) => orgs.find((o) => o.id === id)).find(Boolean) ?? orgs[0]
  return <Navigate to={`/o/${target.id}/dashboard`} replace />
}
