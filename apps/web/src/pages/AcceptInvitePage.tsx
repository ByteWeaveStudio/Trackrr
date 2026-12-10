import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Invite } from '@trackrr/core'
import { sendEmailVerification } from 'firebase/auth'
import { doc, getDoc, type Timestamp } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { AuthLayout } from '@/auth/AuthLayout'
import { useAuth, useUser } from '@/auth/AuthProvider'
import { FullPageSpinner } from '@/components/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { db } from '@/lib/firebase'
import { setLastOrg } from '@/lib/lastOrg'
import { acceptInvite } from '@/lib/team'
import { friendlyError } from '@/lib/utils'
import { useMemberships } from '@/org/MembershipsProvider'

type Loaded = { status: 'loading' } | { status: 'unreadable' } | { status: 'ok'; invite: Invite }

/** /invite/:orgId/:inviteId — the link an admin shares. */
export function AcceptInvitePage() {
  const { orgId = '', inviteId = '' } = useParams()
  const user = useUser()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const { orgs, loading: orgsLoading } = useMemberships()
  const [state, setState] = useState<Loaded>({ status: 'loading' })
  const [verified, setVerified] = useState(user.emailVerified)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getDoc(doc(db, 'orgs', orgId, 'invites', inviteId)).then(
      (snap) => setState(snap.exists() ? { status: 'ok', invite: snap.data() as Invite } : { status: 'unreadable' }),
      () => setState({ status: 'unreadable' }),
    )
  }, [orgId, inviteId])

  if (state.status === 'loading' || orgsLoading) return <FullPageSpinner />

  const already = orgs.find((o) => o.id === orgId)
  if (already) {
    return (
      <AuthLayout title={`You're already in ${already.name}`} subtitle={`You have the ${ROLE_LABELS[already.role]} role there.`}>
        <Button className="w-full" onClick={() => navigate(`/o/${orgId}/dashboard`)}>
          Open {already.name}
        </Button>
      </AuthLayout>
    )
  }

  if (state.status === 'unreadable') {
    return (
      <AuthLayout
        title="This invite isn't available"
        subtitle={
          <>
            It may have been sent to a different address than <span className="font-medium text-foreground">{user.email}</span>, or the
            link is incomplete. Sign in with the invited email, or ask for a new invite.
          </>
        }
      >
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => void signOut()}>
            Use another account
          </Button>
          <Button variant="ghost" className="flex-1" asChild>
            <Link to="/">Go home</Link>
          </Button>
        </div>
      </AuthLayout>
    )
  }

  const { invite } = state
  const expiresAt = (invite.expiresAt as Timestamp).toDate()
  const unusable =
    invite.status === 'accepted'
      ? 'This invite has already been used.'
      : invite.status === 'revoked'
        ? 'This invite was cancelled by an admin.'
        : expiresAt < new Date()
          ? 'This invite has expired.'
          : null
  if (unusable) {
    return (
      <AuthLayout title={`Join ${invite.orgName}`} subtitle={`${unusable} Ask ${invite.invitedByName ?? 'an admin'} to send a new one.`}>
        <Button variant="secondary" className="w-full" asChild>
          <Link to="/">Go home</Link>
        </Button>
      </AuthLayout>
    )
  }

  const recheck = async () => {
    setBusy(true)
    try {
      await user.reload()
      await user.getIdToken(true) // the rules read email_verified from the token
      if (user.emailVerified) setVerified(true)
      else toast.error('Not verified yet. Open the link in the email, then try again.')
    } catch (err) {
      toast.error(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  if (!verified) {
    return (
      <AuthLayout
        title="Verify your email first"
        subtitle={
          <>
            Invites are tied to an email address. We sent a verification link to{' '}
            <span className="font-medium text-foreground">{user.email}</span> when you signed up.
          </>
        }
      >
        <div className="space-y-2">
          <Button className="w-full" loading={busy} onClick={() => void recheck()}>
            I've verified my email
          </Button>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() =>
              sendEmailVerification(user).then(
                () => toast.success(`Verification email sent to ${user.email}`),
                (err) => toast.error(friendlyError(err)),
              )
            }
          >
            Send the link again
          </Button>
        </div>
      </AuthLayout>
    )
  }

  const join = async () => {
    setBusy(true)
    try {
      await acceptInvite(orgId, inviteId, invite.role, user)
      setLastOrg(user.uid, orgId)
      toast.success(`Welcome to ${invite.orgName}`)
      navigate(`/o/${orgId}/dashboard`, { replace: true })
    } catch (err) {
      toast.error(friendlyError(err))
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={`Join ${invite.orgName}`}
      subtitle={
        <>
          {invite.invitedByName ?? 'An admin'} invited <span className="font-medium text-foreground">{user.email}</span> as{' '}
          {ROLE_LABELS[invite.role].toLowerCase()}.
        </>
      }
    >
      <p className="mb-5 rounded-md bg-muted px-3 py-2.5 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{ROLE_LABELS[invite.role]}:</span> {ROLE_DESCRIPTIONS[invite.role]}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" asChild>
          <Link to="/">Not now</Link>
        </Button>
        <Button className="flex-1" loading={busy} onClick={() => void join()}>
          Accept invite
        </Button>
      </div>
    </AuthLayout>
  )
}
