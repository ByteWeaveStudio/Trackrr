import { Navigate, Outlet, useLocation } from 'react-router'
import { FullPageSpinner } from '@/components/FullPageSpinner'
import { useAuth } from './AuthProvider'
import { MembershipsProvider } from '@/org/MembershipsProvider'

/** Authenticated area. Unauthenticated visitors go to /signin and come back after. */
export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (!user) return <Navigate to="/signin" replace state={{ from: location.pathname + location.search }} />
  return (
    <MembershipsProvider>
      <Outlet />
    </MembershipsProvider>
  )
}

/** Sign-in/up pages. Signed-in visitors skip them. */
export function PublicOnly() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageSpinner />
  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from ?? '/'} replace />
  }
  return <Outlet />
}
