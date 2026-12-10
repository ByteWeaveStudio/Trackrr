import { INVITE_TTL_DAYS, type InviteFormValues, type Role } from '@trackrr/core'
import type { User } from 'firebase/auth'
import { Timestamp, deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'
import { db } from './firebase'

/** 24 random base62 characters: the invite id doubles as the secret in the link. */
function randomToken(length = 24): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = crypto.getRandomValues(new Uint8Array(length * 2))
  let out = ''
  for (const b of bytes) {
    if (b < 248) out += alphabet[b % 62] // 248 = 4 × 62, avoids modulo bias
    if (out.length === length) break
  }
  return out.length === length ? out : randomToken(length)
}

export function inviteLink(orgId: string, inviteId: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}invite/${orgId}/${inviteId}`
}

export async function createInvite(orgId: string, orgName: string, user: User, values: InviteFormValues): Promise<string> {
  const id = randomToken()
  await setDoc(doc(db, 'orgs', orgId, 'invites', id), {
    email: values.email,
    role: values.role,
    status: 'pending',
    orgName,
    invitedBy: user.uid,
    invitedByName: user.displayName ?? user.email ?? null,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_TTL_DAYS * 86_400_000),
  })
  return id
}

export function revokeInvite(orgId: string, inviteId: string, user: User): Promise<void> {
  return updateDoc(doc(db, 'orgs', orgId, 'invites', inviteId), {
    status: 'revoked',
    revokedBy: user.uid,
    revokedAt: serverTimestamp(),
  })
}

/** Joins the org: membership + invite marked used, in one batch; also makes it the default org. */
export async function acceptInvite(orgId: string, inviteId: string, role: Role, user: User): Promise<void> {
  const batch = writeBatch(db)
  batch.set(doc(db, 'orgs', orgId, 'members', user.uid), {
    uid: user.uid,
    role,
    email: user.email,
    displayName: user.displayName ?? null,
    joinedAt: serverTimestamp(),
    inviteId,
  })
  batch.update(doc(db, 'orgs', orgId, 'invites', inviteId), {
    status: 'accepted',
    acceptedBy: user.uid,
    acceptedAt: serverTimestamp(),
  })
  batch.set(doc(db, 'users', user.uid), { defaultOrgId: orgId, updatedAt: serverTimestamp() }, { merge: true })
  await batch.commit()
}

export function changeRole(orgId: string, memberUid: string, role: Role, user: User): Promise<void> {
  return updateDoc(doc(db, 'orgs', orgId, 'members', memberUid), { role, updatedBy: user.uid, updatedAt: serverTimestamp() })
}

/** Removes someone else, or leaves when memberUid is the caller. */
export function removeMember(orgId: string, memberUid: string): Promise<void> {
  return deleteDoc(doc(db, 'orgs', orgId, 'members', memberUid))
}
