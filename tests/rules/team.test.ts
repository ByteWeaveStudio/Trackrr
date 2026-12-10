import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { Timestamp, deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
const ORG = 'orgA'
const INVITE = 'inv_0123456789abcdefghij'
const NEWBIE = { uid: 'newbie', email: 'new@example.com' }

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trackrr-team',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(() => env.cleanup())

const future = () => Timestamp.fromMillis(Date.now() + 86_400_000)
const pendingInvite = (over: Record<string, unknown> = {}) => ({
  email: NEWBIE.email,
  role: 'member',
  status: 'pending',
  orgName: 'Org A',
  invitedBy: 'admin',
  invitedByName: 'Ada Admin',
  createdAt: Timestamp.now(),
  expiresAt: future(),
  ...over,
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'orgs', ORG), { name: 'Org A', baseCurrency: 'USD', timezone: 'UTC', fiscalYearStart: 1, invoicePrefix: 'INV-' })
    for (const role of ['owner', 'admin', 'member', 'viewer']) {
      await setDoc(doc(db, 'orgs', ORG, 'members', role), { uid: role, role, email: `${role}@example.com`, displayName: null })
    }
    await setDoc(doc(db, 'orgs', ORG, 'members', 'admin2'), { uid: 'admin2', role: 'admin', email: null, displayName: null })
    await setDoc(doc(db, 'orgs', ORG, 'invites', INVITE), pendingInvite())
  })
})

const as = (uid: string, token: Record<string, unknown> = {}) => env.authenticatedContext(uid, token).firestore()
const newbie = (verified = true, email = NEWBIE.email) => as(NEWBIE.uid, { email, email_verified: verified })

function accept(db: Firestore, inviteId = INVITE, role = 'member', over: Record<string, unknown> = {}) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'orgs', ORG, 'members', NEWBIE.uid), {
    uid: NEWBIE.uid,
    role,
    email: NEWBIE.email,
    displayName: 'Newbie',
    joinedAt: serverTimestamp(),
    inviteId,
    ...over,
  })
  batch.update(doc(db, 'orgs', ORG, 'invites', inviteId), { status: 'accepted', acceptedBy: NEWBIE.uid, acceptedAt: serverTimestamp() })
  return batch.commit()
}

const days = (n: number) => Timestamp.fromMillis(Date.now() + n * 86_400_000)
const newInvite = (over: Record<string, unknown> = {}) => ({
  email: 'someone@example.com',
  role: 'member',
  status: 'pending',
  orgName: 'Org A',
  invitedBy: 'admin',
  invitedByName: 'Ada Admin',
  createdAt: serverTimestamp(),
  expiresAt: days(14),
  ...over,
})
const invite = (uid: string, data: Record<string, unknown>, id = 'inv_abcdefghijklmnopqrstu') =>
  setDoc(doc(as(uid), 'orgs', ORG, 'invites', id), { ...data, invitedBy: uid })

describe('creating invites', () => {
  it('admins invite members and viewers; only the owner invites admins', async () => {
    await assertSucceeds(invite('admin', newInvite()))
    await assertSucceeds(invite('admin', newInvite({ role: 'viewer' }), 'inv_viewer_000000000000'))
    await assertFails(invite('admin', newInvite({ role: 'admin' }), 'inv_admin_00000000000000'))
    await assertSucceeds(invite('owner', newInvite({ role: 'admin' }), 'inv_admin_00000000000000'))
    await assertFails(invite('owner', newInvite({ role: 'owner' }), 'inv_owner_00000000000000'))
  })

  it('members, viewers and outsiders cannot invite', async () => {
    for (const uid of ['member', 'viewer', 'stranger']) await assertFails(invite(uid, newInvite()))
  })

  it('validates the invite', async () => {
    await assertFails(invite('admin', newInvite(), 'short'))
    await assertFails(invite('admin', newInvite({ email: 'Someone@Example.com' })))
    await assertFails(invite('admin', newInvite({ email: 'not-an-email' })))
    await assertFails(invite('admin', newInvite({ status: 'accepted' })))
    await assertFails(invite('admin', newInvite({ orgName: 'Totally Legit Bank' })))
    await assertFails(invite('admin', newInvite({ expiresAt: days(365) })))
    await assertFails(invite('admin', newInvite({ expiresAt: days(1) })))
    await assertFails(invite('admin', newInvite({ extra: true })))
    await assertFails(setDoc(doc(as('admin'), 'orgs', ORG, 'invites', 'inv_abcdefghijklmnopqrstu'), newInvite({ invitedBy: 'owner' })))
  })
})

describe('reading invites', () => {
  it('admins can list; others cannot', async () => {
    await assertSucceeds(getDocs(collection(as('admin'), 'orgs', ORG, 'invites')))
    await assertFails(getDocs(collection(as('member'), 'orgs', ORG, 'invites')))
  })

  it('the invitee can read only an invite addressed to them', async () => {
    await assertSucceeds(getDoc(doc(newbie(false), 'orgs', ORG, 'invites', INVITE)))
    await assertSucceeds(getDoc(doc(newbie(true, 'NEW@example.com'), 'orgs', ORG, 'invites', INVITE)))
    await assertFails(getDoc(doc(as('x', { email: 'other@example.com', email_verified: true }), 'orgs', ORG, 'invites', INVITE)))
    await assertFails(getDocs(collection(newbie(), 'orgs', ORG, 'invites')))
  })
})

describe('accepting invites', () => {
  it('the invitee joins with the invited role, once', async () => {
    await assertSucceeds(accept(newbie()))
    await assertSucceeds(getDoc(doc(newbie(), 'orgs', ORG)))
  })

  it('needs a verified email that matches', async () => {
    await assertFails(accept(newbie(false)))
    await assertFails(accept(as(NEWBIE.uid, { email: 'other@example.com', email_verified: true })))
  })

  it('cannot pick a higher role than invited', async () => {
    await assertFails(accept(newbie(), INVITE, 'admin'))
    await assertFails(accept(newbie(), INVITE, 'owner'))
  })

  it('the membership and the invite must change together', async () => {
    const db = newbie()
    await assertFails(
      setDoc(doc(db, 'orgs', ORG, 'members', NEWBIE.uid), {
        uid: NEWBIE.uid, role: 'member', email: NEWBIE.email, displayName: null, joinedAt: serverTimestamp(), inviteId: INVITE,
      }),
    )
    await assertFails(updateDoc(doc(db, 'orgs', ORG, 'invites', INVITE), { status: 'accepted', acceptedBy: NEWBIE.uid, acceptedAt: serverTimestamp() }))
  })

  it('expired, revoked or used invites do not work', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'orgs', ORG, 'invites', 'inv_expired_000000000000'), pendingInvite({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) }))
      await setDoc(doc(db, 'orgs', ORG, 'invites', 'inv_revoked_000000000000'), pendingInvite({ status: 'revoked' }))
    })
    await assertFails(accept(newbie(), 'inv_expired_000000000000'))
    await assertFails(accept(newbie(), 'inv_revoked_000000000000'))
    await assertSucceeds(accept(newbie()))
    await assertFails(updateDoc(doc(newbie(), 'orgs', ORG, 'invites', INVITE), { status: 'pending' }))
  })

  it('cannot add someone else or extra fields', async () => {
    const db = newbie()
    const batch = writeBatch(db)
    batch.set(doc(db, 'orgs', ORG, 'members', 'friend'), { uid: 'friend', role: 'member', email: NEWBIE.email, displayName: null, joinedAt: serverTimestamp(), inviteId: INVITE })
    batch.update(doc(db, 'orgs', ORG, 'invites', INVITE), { status: 'accepted', acceptedBy: NEWBIE.uid, acceptedAt: serverTimestamp() })
    await assertFails(batch.commit())
    await assertFails(accept(db, INVITE, 'member', { lastAuditId: 'x' }))
  })
})

describe('revoking invites', () => {
  const revoke = (uid: string, id = INVITE) =>
    updateDoc(doc(as(uid), 'orgs', ORG, 'invites', id), { status: 'revoked', revokedBy: uid, revokedAt: serverTimestamp() })

  it('admins revoke pending invites; members cannot', async () => {
    await assertFails(revoke('member'))
    await assertSucceeds(revoke('admin'))
    await assertFails(revoke('owner'))
  })

  it('only the owner revokes an admin invite', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'orgs', ORG, 'invites', 'inv_admin_00000000000000'), pendingInvite({ role: 'admin' })))
    await assertFails(revoke('admin', 'inv_admin_00000000000000'))
    await assertSucceeds(revoke('owner', 'inv_admin_00000000000000'))
  })

  it('invites are never deleted', async () => {
    await assertFails(deleteDoc(doc(as('owner'), 'orgs', ORG, 'invites', INVITE)))
  })
})

describe('changing roles', () => {
  const setRole = (actor: string, target: string, role: string) =>
    updateDoc(doc(as(actor), 'orgs', ORG, 'members', target), { role, updatedBy: actor, updatedAt: serverTimestamp() })

  it('admins move people between member and viewer', async () => {
    await assertSucceeds(setRole('admin', 'member', 'viewer'))
    await assertSucceeds(setRole('admin', 'viewer', 'member'))
  })

  it('only the owner grants or takes away admin', async () => {
    await assertFails(setRole('admin', 'member', 'admin'))
    await assertFails(setRole('admin', 'admin2', 'member'))
    await assertSucceeds(setRole('owner', 'member', 'admin'))
    await assertSucceeds(setRole('owner', 'admin2', 'viewer'))
  })

  it('nobody becomes owner, changes the owner, or changes themselves', async () => {
    await assertFails(setRole('owner', 'admin', 'owner'))
    await assertFails(setRole('admin', 'owner', 'member'))
    await assertFails(setRole('owner', 'owner', 'admin'))
    await assertFails(setRole('admin', 'admin', 'admin'))
  })

  it('members and viewers cannot change roles', async () => {
    await assertFails(setRole('member', 'viewer', 'member'))
    await assertFails(setRole('viewer', 'viewer', 'member'))
  })

  it('only the role changes, stamped by the caller', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'orgs', ORG, 'members', 'member'), { role: 'viewer', email: 'x@y.z', updatedBy: 'owner', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(doc(as('owner'), 'orgs', ORG, 'members', 'member'), { role: 'viewer', updatedBy: 'someone', updatedAt: serverTimestamp() }))
  })
})

describe('removing and leaving', () => {
  const remove = (actor: string, target: string) => deleteDoc(doc(as(actor), 'orgs', ORG, 'members', target))

  it('admins remove members and viewers; only the owner removes admins', async () => {
    await assertFails(remove('member', 'viewer'))
    await assertSucceeds(remove('admin', 'viewer'))
    await assertFails(remove('admin', 'admin2'))
    await assertSucceeds(remove('owner', 'admin2'))
  })

  it('anyone but the owner can leave', async () => {
    await assertSucceeds(remove('member', 'member'))
    await assertSucceeds(remove('admin', 'admin'))
    await assertFails(remove('owner', 'owner'))
  })

  it('nobody removes the owner', async () => {
    await assertFails(remove('admin', 'owner'))
  })
})
