import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

const ORG_A = 'orgA'
const ORG_B = 'orgB'

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trackrr-rules',
    firestore: {
      rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})

afterAll(async () => {
  await env.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    const org = (name: string) => ({
      name,
      baseCurrency: 'USD',
      timezone: 'UTC',
      fiscalYearStart: 1,
      invoicePrefix: 'INV-',
      logoPath: null,
    })
    await setDoc(doc(db, 'orgs', ORG_A), org('Org A'))
    await setDoc(doc(db, 'orgs', ORG_B), org('Org B'))
    const member = (uid: string, role: string) => ({ uid, role, email: null, displayName: null })
    await setDoc(doc(db, 'orgs', ORG_A, 'members', 'owner'), member('owner', 'owner'))
    await setDoc(doc(db, 'orgs', ORG_A, 'members', 'admin'), member('admin', 'admin'))
    await setDoc(doc(db, 'orgs', ORG_A, 'members', 'member'), member('member', 'member'))
    await setDoc(doc(db, 'orgs', ORG_A, 'members', 'viewer'), member('viewer', 'viewer'))
    await setDoc(doc(db, 'orgs', ORG_B, 'members', 'outsider'), member('outsider', 'owner'))
    await setDoc(doc(db, 'orgs', ORG_A, 'counters', 'invoice'), { next: 1 })
    await setDoc(doc(db, 'orgs', ORG_A, 'settings', 'categories'), { expense: ['Travel'] })
  })
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()

describe('tenant isolation', () => {
  it('members can read their org', async () => {
    for (const uid of ['owner', 'admin', 'member', 'viewer']) {
      await assertSucceeds(getDoc(doc(as(uid), 'orgs', ORG_A)))
    }
  })

  it('non-members cannot read another org or its subcollections', async () => {
    const db = as('outsider')
    await assertFails(getDoc(doc(db, 'orgs', ORG_A)))
    await assertFails(getDoc(doc(db, 'orgs', ORG_A, 'members', 'owner')))
    await assertFails(getDoc(doc(db, 'orgs', ORG_A, 'settings', 'categories')))
    await assertFails(getDoc(doc(db, 'orgs', ORG_A, 'counters', 'invoice')))
  })

  it('unauthenticated users cannot read anything', async () => {
    const db = env.unauthenticatedContext().firestore()
    await assertFails(getDoc(doc(db, 'orgs', ORG_A)))
  })

  it('a user can list only their own memberships across orgs', async () => {
    const db = as('outsider')
    await assertSucceeds(getDocs(query(collectionGroup(db, 'members'), where('uid', '==', 'outsider'))))
    await assertFails(getDocs(query(collectionGroup(db, 'members'), where('uid', '==', 'owner'))))
    await assertFails(getDocs(collectionGroup(db, 'members')))
  })

  it('unknown collections are denied', async () => {
    await assertFails(getDoc(doc(as('owner'), 'orgs', ORG_A, 'secrets', 'x')))
    await assertFails(setDoc(doc(as('owner'), 'anything', 'x'), { a: 1 }))
  })
})

describe('org documents', () => {
  const validUpdate = (uid: string) => ({
    name: 'Renamed Org',
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })

  it('an org cannot be created on its own (owner membership required)', async () => {
    await assertFails(setDoc(doc(as('owner'), 'orgs', 'newOrg'), { name: 'X' }))
  })

  it('admins and owners can update allowed fields', async () => {
    await assertSucceeds(updateDoc(doc(as('owner'), 'orgs', ORG_A), validUpdate('owner')))
    await assertSucceeds(updateDoc(doc(as('admin'), 'orgs', ORG_A), validUpdate('admin')))
  })

  it('members and viewers cannot update org settings', async () => {
    await assertFails(updateDoc(doc(as('member'), 'orgs', ORG_A), validUpdate('member')))
    await assertFails(updateDoc(doc(as('viewer'), 'orgs', ORG_A), validUpdate('viewer')))
  })

  it('base currency is immutable', async () => {
    await assertFails(
      updateDoc(doc(as('owner'), 'orgs', ORG_A), { ...validUpdate('owner'), baseCurrency: 'EUR' }),
    )
  })

  it('updates must be stamped with the caller and server time', async () => {
    await assertFails(
      updateDoc(doc(as('owner'), 'orgs', ORG_A), { name: 'X Org', updatedBy: 'someone-else', updatedAt: serverTimestamp() }),
    )
    await assertFails(updateDoc(doc(as('owner'), 'orgs', ORG_A), { name: 'X Org' }))
  })

  it('rejects invalid values', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'orgs', ORG_A), { ...validUpdate('owner'), name: 'X' }))
    await assertFails(
      updateDoc(doc(as('owner'), 'orgs', ORG_A), { ...validUpdate('owner'), fiscalYearStart: 13 }),
    )
  })
})

describe('function-managed collections', () => {
  it('clients cannot write members, even as owner', async () => {
    await assertFails(
      setDoc(doc(as('owner'), 'orgs', ORG_A, 'members', 'newbie'), { uid: 'newbie', role: 'admin' }),
    )
    await assertFails(updateDoc(doc(as('member'), 'orgs', ORG_A, 'members', 'member'), { role: 'owner' }))
  })

  it('outsiders cannot add themselves to an org', async () => {
    await assertFails(
      setDoc(doc(as('outsider'), 'orgs', ORG_A, 'members', 'outsider'), { uid: 'outsider', role: 'owner' }),
    )
  })

  it('clients cannot write counters', async () => {
    await assertFails(updateDoc(doc(as('owner'), 'orgs', ORG_A, 'counters', 'invoice'), { next: 99 }))
  })
})

describe('settings', () => {
  it('admins can write settings; members cannot', async () => {
    await assertSucceeds(
      setDoc(doc(as('admin'), 'orgs', ORG_A, 'settings', 'categories'), { expense: ['Travel', 'Food'] }),
    )
    await assertFails(
      setDoc(doc(as('member'), 'orgs', ORG_A, 'settings', 'categories'), { expense: [] }),
    )
  })
})

describe('user profiles', () => {
  it('a user can read and write only their own profile', async () => {
    await assertSucceeds(setDoc(doc(as('owner'), 'users', 'owner'), { defaultOrgId: ORG_A }))
    await assertSucceeds(getDoc(doc(as('owner'), 'users', 'owner')))
    await assertFails(getDoc(doc(as('outsider'), 'users', 'owner')))
    await assertFails(setDoc(doc(as('outsider'), 'users', 'owner'), { defaultOrgId: ORG_B }))
  })

  it('defaultOrgId must be an org the user belongs to', async () => {
    await assertFails(setDoc(doc(as('outsider'), 'users', 'outsider'), { defaultOrgId: ORG_A }))
    await assertSucceeds(setDoc(doc(as('outsider'), 'users', 'outsider'), { defaultOrgId: ORG_B }))
  })

  it('profile email must match the signed-in account', async () => {
    const db = env.authenticatedContext('owner', { email: 'owner@example.com' }).firestore()
    await assertFails(setDoc(doc(db, 'users', 'owner'), { email: 'ceo@bigcorp.com' }))
    await assertSucceeds(setDoc(doc(db, 'users', 'owner'), { email: 'owner@example.com' }))
  })

  it('profiles cannot carry unexpected fields', async () => {
    await assertFails(setDoc(doc(as('owner'), 'users', 'owner'), { isAdmin: true }))
  })
})

describe('org creation batch', () => {
  const env2 = () => env
  type Overrides = {
    org?: Record<string, unknown>
    member?: Record<string, unknown> | null
    counter?: Record<string, unknown> | null
    settings?: Record<string, unknown> | null
    user?: Record<string, unknown> | null
  }

  function createOrgBatch(db: Firestore, uid: string, orgId: string, o: Overrides = {}) {
    const batch = writeBatch(db)
    batch.set(doc(db, 'orgs', orgId), {
      name: 'New Co',
      baseCurrency: 'INR',
      timezone: 'Asia/Kolkata',
      fiscalYearStart: 1,
      invoicePrefix: 'INV-',
      logoPath: null,
      createdAt: serverTimestamp(),
      createdBy: uid,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
      ...o.org,
    })
    if (o.member !== null)
      batch.set(doc(db, 'orgs', orgId, 'members', uid), {
        uid,
        role: 'owner',
        email: `${uid}@example.com`,
        displayName: 'New Owner',
        joinedAt: serverTimestamp(),
        ...o.member,
      })
    if (o.counter !== null) batch.set(doc(db, 'orgs', orgId, 'counters', 'invoice'), o.counter ?? { next: 1 })
    if (o.settings !== null)
      batch.set(doc(db, 'orgs', orgId, 'settings', 'categories'), o.settings ?? { expense: ['Travel'] })
    if (o.user !== null)
      batch.set(
        doc(db, 'users', uid),
        { defaultOrgId: orgId, orgsCreated: increment(1), updatedAt: serverTimestamp(), ...o.user },
        { merge: true },
      )
    return batch.commit()
  }

  const newcomer = () => env2().authenticatedContext('newbie', { email: 'newbie@example.com' }).firestore()

  it('a signed-in user can create an org with themselves as owner', async () => {
    await assertSucceeds(createOrgBatch(newcomer(), 'newbie', 'orgNew'))
    await assertSucceeds(getDoc(doc(newcomer(), 'orgs', 'orgNew')))
  })

  it('works without the optional docs too', async () => {
    await assertSucceeds(createOrgBatch(newcomer(), 'newbie', 'orgMin', { counter: null, settings: null }))
  })

  it('must bump the creator org count in the same batch', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { user: null }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { user: { orgsCreated: 0 } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { user: { orgsCreated: 3 } }))
  })

  it('caps orgs per user', async () => {
    const seed = (n: number) =>
      env2().withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'users', 'newbie'), { orgsCreated: n }))
    await seed(4)
    await assertSucceeds(createOrgBatch(newcomer(), 'newbie', 'orgFifth'))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgSixth'))
  })

  it('the org count cannot be reset or bumped by hand', async () => {
    await env2().withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'users', 'newbie'), { orgsCreated: 3 }))
    const ref = doc(newcomer(), 'users', 'newbie')
    await assertFails(setDoc(ref, { orgsCreated: 0 }, { merge: true }))
    await assertFails(setDoc(ref, { displayName: 'Fresh start' }))
    await assertFails(setDoc(ref, { orgsCreated: 4 }, { merge: true }))
    await assertSucceeds(setDoc(ref, { displayName: 'Renamed' }, { merge: true }))
  })

  it('anonymous sessions cannot create orgs', async () => {
    const anon = env2().authenticatedContext('anon', { firebase: { sign_in_provider: 'anonymous' } } as never).firestore()
    await assertFails(createOrgBatch(anon, 'anon', 'orgAnon'))
  })

  it('requires the owner membership in the same batch', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { member: null }))
  })

  it('cannot bootstrap as anything but owner, or for someone else', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { member: { role: 'admin' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { member: { email: 'spoof@example.com' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { createdBy: 'owner' } }))
  })

  it('cannot take over an existing org', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', ORG_A))
    await assertFails(
      setDoc(doc(newcomer(), 'orgs', ORG_A, 'members', 'newbie'), {
        uid: 'newbie', role: 'owner', email: 'newbie@example.com', displayName: null, joinedAt: serverTimestamp(),
      }),
    )
  })

  it('validates org fields', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { baseCurrency: 'inr' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { name: 'X' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { isPremium: true } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { logoPath: 'http://evil' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { invoicePrefix: '<script>' } }))
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { org: { timezone: 'Asia Kolkata' } }))
  })

  it('the invoice counter must start at 1', async () => {
    await assertFails(createOrgBatch(newcomer(), 'newbie', 'orgNew', { counter: { next: 500 } }))
  })

  it('unauthenticated users cannot create orgs', async () => {
    await assertFails(createOrgBatch(env2().unauthenticatedContext().firestore(), 'anon', 'orgNew'))
  })
})
