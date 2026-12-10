import { zodResolver } from '@hookform/resolvers/zod'
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  assignableRoles,
  can,
  canManageMember,
  inviteFormSchema,
  type Invite,
  type InviteFormInput,
  type InviteFormValues,
  type Member,
  type Role,
  type WithId,
} from '@trackrr/core'
import { formatDistanceToNow } from 'date-fns'
import { collection, onSnapshot, query, where, type Timestamp } from 'firebase/firestore'
import { Check, Copy, Mail, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field } from '@/components/ui/field'
import { Input, NativeSelect } from '@/components/ui/input'
import { db } from '@/lib/firebase'
import { changeRole, createInvite, inviteLink, removeMember, revokeInvite } from '@/lib/team'
import { friendlyError } from '@/lib/utils'
import { useOrg } from '@/org/OrgProvider'

const ROLE_ORDER: Role[] = ['owner', 'admin', 'member', 'viewer']

function CopyButton({ text, label = 'Copy link' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          },
          () => toast.error('Could not copy. Select the link and copy it yourself.'),
        )
      }
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : label}
    </Button>
  )
}

const mailto = (invite: Pick<Invite, 'email' | 'orgName'>, link: string, from: string) =>
  `mailto:${invite.email}?subject=${encodeURIComponent(`Join ${invite.orgName} on Trackrr`)}&body=${encodeURIComponent(
    `Hi,\n\n${from} invited you to ${invite.orgName} on Trackrr. Accept here (sign up with this email address):\n\n${link}\n\nThe link expires in 14 days.`,
  )}`

export function TeamSection() {
  const org = useOrg()
  const user = useUser()
  const navigate = useNavigate()
  const [members, setMembers] = useState<WithId<Member>[] | null>(null)
  const [invites, setInvites] = useState<WithId<Invite>[]>([])
  const [justCreated, setJustCreated] = useState<{ id: string; email: string } | null>(null)
  const [confirm, setConfirm] = useState<{ kind: 'remove' | 'leave'; member: WithId<Member> } | null>(null)
  const isAdmin = can.manageMembers(org.role)
  const roles = assignableRoles(org.role)
  const me = user.displayName ?? user.email ?? 'A teammate'

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'orgs', org.id, 'members'),
        (s) => setMembers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Member) }))),
        () => setMembers([]),
      ),
    [org.id],
  )

  useEffect(() => {
    if (!isAdmin) return
    return onSnapshot(
      query(collection(db, 'orgs', org.id, 'invites'), where('status', '==', 'pending')),
      (s) =>
        setInvites(
          s.docs
            .map((d) => ({ id: d.id, ...(d.data() as Invite) }))
            .sort((a, b) => ((b.createdAt as Timestamp | null)?.toMillis() ?? Infinity) - ((a.createdAt as Timestamp | null)?.toMillis() ?? Infinity)),
        ),
      () => setInvites([]),
    )
  }, [org.id, isAdmin])

  const form = useForm<InviteFormInput, unknown, InviteFormValues>({
    resolver: zodResolver(inviteFormSchema),
    defaultValues: { email: '', role: 'member' },
  })

  const onInvite = form.handleSubmit(async (values) => {
    if (members?.some((m) => m.email?.toLowerCase() === values.email)) {
      form.setError('email', { message: 'Already a member of this organization' })
      return
    }
    if (invites.some((i) => i.email === values.email && (i.expiresAt as Timestamp).toMillis() > Date.now())) {
      form.setError('email', { message: 'There is already an open invite for this address' })
      return
    }
    try {
      const id = await createInvite(org.id, org.name, user, values)
      setJustCreated({ id, email: values.email })
      form.reset({ email: '', role: values.role })
    } catch (err) {
      toast.error(friendlyError(err))
    }
  })

  const sorted = [...(members ?? [])].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || (a.displayName ?? a.email ?? '').localeCompare(b.displayName ?? b.email ?? ''),
  )

  return (
    <div className="space-y-4">
      <Card>
        {members === null ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <ul className="divide-y divide-border">
            {sorted.map((m) => {
              const self = m.uid === user.uid
              const manageable = canManageMember(org.role, m.role, self)
              return (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {m.displayName ?? m.email ?? 'Unnamed'}
                      {self ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                    </p>
                    {m.displayName && m.email ? <p className="truncate text-xs text-muted-foreground">{m.email}</p> : null}
                  </div>
                  {manageable ? (
                    <NativeSelect
                      aria-label={`Role for ${m.displayName ?? m.email ?? 'member'}`}
                      className="h-8 w-32 text-sm"
                      value={m.role}
                      onChange={(e) =>
                        changeRole(org.id, m.uid, e.target.value as Role, user).then(
                          () => toast.success(`${m.displayName ?? m.email} is now ${ROLE_LABELS[e.target.value as Role].toLowerCase()}`),
                          (err) => toast.error(friendlyError(err)),
                        )
                      }
                    >
                      {roles.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </NativeSelect>
                  ) : (
                    <Badge tone={m.role === 'owner' ? 'blue' : 'neutral'} title={ROLE_DESCRIPTIONS[m.role]}>
                      {ROLE_LABELS[m.role]}
                    </Badge>
                  )}
                  {manageable ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-negative"
                      aria-label={`Remove ${m.displayName ?? m.email ?? 'member'}`}
                      onClick={() => setConfirm({ kind: 'remove', member: m })}
                    >
                      Remove
                    </Button>
                  ) : self && m.role !== 'owner' ? (
                    <Button variant="ghost" size="sm" onClick={() => setConfirm({ kind: 'leave', member: m })}>
                      Leave
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {isAdmin ? (
        <Card className="p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="size-4 text-muted-foreground" />
            Invite someone
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            You get a link to send them. It works once, for that email address, for 14 days.
          </p>
          <form id="invite-form" onSubmit={onInvite} className="mt-4 grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-start" noValidate>
            <Field id="invite-email" label="Email" error={form.formState.errors.email?.message}>
              <Input id="invite-email" type="email" autoComplete="off" placeholder="name@company.com" {...form.register('email')} />
            </Field>
            <Field id="invite-role" label="Role">
              <NativeSelect id="invite-role" {...form.register('role')}>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Button type="submit" className="sm:mt-6" loading={form.formState.isSubmitting}>
              Create invite
            </Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[form.watch('role') as Role]}</p>

          {justCreated ? (
            <div className="mt-4 rounded-md border border-primary/30 bg-primary-soft/50 p-3">
              <p className="text-sm font-medium">Invite ready for {justCreated.email}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Send them this link. Anyone else who opens it is turned away.</p>
              <Input readOnly value={inviteLink(org.id, justCreated.id)} className="mt-2 font-mono text-xs" onFocus={(e) => e.target.select()} aria-label="Invite link" />
              <div className="mt-2 flex gap-2">
                <CopyButton text={inviteLink(org.id, justCreated.id)} />
                <Button variant="secondary" size="sm" asChild>
                  <a href={mailto({ email: justCreated.email, orgName: org.name }, inviteLink(org.id, justCreated.id), me)}>
                    <Mail className="size-3.5" />
                    Email it
                  </a>
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      {isAdmin && invites.length ? (
        <Card>
          <h3 className="border-b border-border px-5 py-3 text-sm font-semibold">Pending invites</h3>
          <ul className="divide-y divide-border">
            {invites.map((i) => {
              const expires = (i.expiresAt as Timestamp).toDate()
              const expired = expires < new Date()
              const revocable = (roles as Role[]).includes(i.role)
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{i.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {ROLE_LABELS[i.role]} · invited by {i.invitedByName ?? 'an admin'} ·{' '}
                      {expired ? <span className="text-negative">expired</span> : `expires ${formatDistanceToNow(expires, { addSuffix: true })}`}
                    </p>
                  </div>
                  {!expired ? <CopyButton text={inviteLink(org.id, i.id)} /> : null}
                  {revocable ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        revokeInvite(org.id, i.id, user).then(
                          () => toast.success(expired ? 'Invite cleared' : 'Invite cancelled'),
                          (err) => toast.error(friendlyError(err)),
                        )
                      }
                    >
                      {expired ? 'Clear' : 'Cancel'}
                    </Button>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </Card>
      ) : null}

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={confirm?.kind === 'leave' ? `Leave ${org.name}?` : `Remove ${confirm?.member.displayName ?? confirm?.member.email ?? 'this member'}?`}
        description={
          confirm?.kind === 'leave'
            ? "You'll lose access right away. An admin can invite you again."
            : 'They lose access right away. Records they created stay, with their name in the history.'
        }
        confirmLabel={confirm?.kind === 'leave' ? 'Leave organization' : 'Remove'}
        destructive
        onConfirm={async () => {
          if (!confirm) return
          try {
            await removeMember(org.id, confirm.member.uid)
            setConfirm(null)
            if (confirm.kind === 'leave') {
              toast.success(`You left ${org.name}`)
              navigate('/', { replace: true })
            } else {
              toast.success('Member removed')
            }
          } catch (err) {
            toast.error(friendlyError(err))
          }
        }}
      />
    </div>
  )
}
