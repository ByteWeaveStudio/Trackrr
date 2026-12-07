import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
const ORG = 'org1'

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trackrr-records',
    firestore: {
      rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  })
})
afterAll(() => env.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'orgs', ORG), { name: 'Org', baseCurrency: 'INR', timezone: 'UTC' })
    for (const [uid, role] of [['admin', 'admin'], ['member', 'member'], ['viewer', 'viewer']]) {
      await setDoc(doc(db, 'orgs', ORG, 'members', uid), { uid, role })
    }
    await setDoc(doc(db, 'orgs', 'other', 'members', 'outsider'), { uid: 'outsider', role: 'owner' })
    await setDoc(doc(db, 'orgs', ORG, 'clients', 'existingClient'), { ...contact('Existing'), ...stamps('admin'), lastAuditId: 'a0', archived: false })
  })
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()

function stamps(uid: string) {
  return { createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid }
}

function contact(name = 'Acme') {
  return { name, contactName: '', email: 'ap@acme.test', phone: '', address: '', taxId: '', currency: 'USD', notes: '' }
}

function project(overrides: Record<string, unknown> = {}) {
  return {
    name: 'Website',
    description: '',
    clientId: 'existingClient',
    currency: 'INR',
    fxRateToBase: 1,
    contractValue: 150000_00,
    budget: null,
    startDate: '2026-01-01',
    endDate: null,
    status: 'active',
    ...overrides,
  }
}

type AuditOverrides = { entity?: string; entityId?: string; action?: string; actorUid?: string } | null

/** Writes a record + its audit entry the way the app does. */
function audited(
  db: Firestore,
  uid: string,
  entity: 'clients' | 'vendors' | 'projects',
  id: string,
  data: Record<string, unknown>,
  opts: { mode?: 'create' | 'update'; audit?: AuditOverrides; auditId?: string } = {},
) {
  const mode = opts.mode ?? 'create'
  const auditRef = doc(db, 'orgs', ORG, 'auditLog', opts.auditId ?? doc(collection(db, 'x')).id)
  const ref = doc(db, 'orgs', ORG, entity, id)
  const batch = writeBatch(db)
  if (opts.audit !== null) {
    batch.set(auditRef, {
      entity,
      entityId: id,
      action: mode,
      actorUid: uid,
      actorName: 'Tester',
      at: serverTimestamp(),
      changes: { name: { from: null, to: data.name ?? null } },
      ...opts.audit,
    })
  }
  if (mode === 'create') {
    batch.set(ref, { ...data, ...stamps(uid), archived: false, lastAuditId: auditRef.id })
  } else {
    batch.update(ref, { ...data, updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: auditRef.id })
  }
  return batch.commit()
}

describe('clients & vendors', () => {
  it('members can create audited clients and vendors', async () => {
    await assertSucceeds(audited(as('member'), 'member', 'clients', 'c1', contact()))
    await assertSucceeds(audited(as('member'), 'member', 'vendors', 'v1', contact('Supplier')))
  })

  it('viewers and outsiders cannot write', async () => {
    await assertFails(audited(as('viewer'), 'viewer', 'clients', 'c1', contact()))
    await assertFails(audited(as('outsider'), 'outsider', 'clients', 'c1', contact()))
  })

  it('outsiders cannot read', async () => {
    await assertFails(getDoc(doc(as('outsider'), 'orgs', ORG, 'clients', 'existingClient')))
    await assertSucceeds(getDoc(doc(as('viewer'), 'orgs', ORG, 'clients', 'existingClient')))
  })

  it('writes without an audit entry are rejected', async () => {
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', contact(), { audit: null }))
    await assertFails(
      setDoc(doc(as('member'), 'orgs', ORG, 'clients', 'c2'), { ...contact(), ...stamps('member'), archived: false, lastAuditId: 'made-up' }),
    )
  })

  it('audit entry must describe this record and this actor', async () => {
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', contact(), { audit: { entityId: 'other' } }))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', contact(), { audit: { entity: 'vendors' } }))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', contact(), { audit: { actorUid: 'admin' } }))
  })

  it('validates fields', async () => {
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', { ...contact(), name: '' }))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', { ...contact(), email: 'not-an-email' }))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', { ...contact(), currency: 'usd' }))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', { ...contact(), isVip: true }))
  })

  it('updates need a fresh audit entry and keep creation stamps', async () => {
    await assertSucceeds(
      audited(as('member'), 'member', 'clients', 'existingClient', { name: 'Renamed' }, { mode: 'update' }),
    )
    await assertFails(
      updateDoc(doc(as('member'), 'orgs', ORG, 'clients', 'existingClient'), {
        name: 'Sneaky', updatedAt: serverTimestamp(), updatedBy: 'member',
      }),
    )
    await assertFails(
      audited(as('member'), 'member', 'clients', 'existingClient', { createdBy: 'member' }, { mode: 'update' }),
    )
  })

  it('archive and restore are allowed; delete is not', async () => {
    await assertSucceeds(
      audited(as('member'), 'member', 'clients', 'existingClient', { archived: true }, { mode: 'update', audit: { action: 'archive' } }),
    )
    await assertFails(deleteDoc(doc(as('admin'), 'orgs', ORG, 'clients', 'existingClient')))
  })

  it('new records cannot start archived', async () => {
    const db = as('member')
    const auditRef = doc(db, 'orgs', ORG, 'auditLog', 'aa1')
    const batch = writeBatch(db)
    batch.set(auditRef, { entity: 'clients', entityId: 'c9', action: 'create', actorUid: 'member', actorName: null, at: serverTimestamp(), changes: {} })
    batch.set(doc(db, 'orgs', ORG, 'clients', 'c9'), { ...contact(), ...stamps('member'), archived: true, lastAuditId: 'aa1' })
    await assertFails(batch.commit())
  })
})

describe('projects', () => {
  it('members can create a project for an existing client', async () => {
    await assertSucceeds(audited(as('member'), 'member', 'projects', 'p1', project()))
    await assertSucceeds(audited(as('member'), 'member', 'projects', 'p2', project({ clientId: null })))
  })

  it('client must exist in the same org', async () => {
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ clientId: 'ghost' })))
  })

  it('money must be non-negative integer minor units', async () => {
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ contractValue: 10.5 })))
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ contractValue: -1 })))
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ budget: '100' })))
  })

  it('fx rate must be 1 for base currency and positive otherwise', async () => {
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ fxRateToBase: 2 })))
    await assertSucceeds(audited(as('member'), 'member', 'projects', 'p1', project({ currency: 'USD', fxRateToBase: 83.25 })))
    await assertFails(audited(as('member'), 'member', 'projects', 'p2', project({ currency: 'USD', fxRateToBase: 0 })))
  })

  it('validates dates and status', async () => {
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ startDate: '01/01/2026' })))
    await assertFails(
      audited(as('member'), 'member', 'projects', 'p1', project({ startDate: '2026-05-01', endDate: '2026-04-01' })),
    )
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ status: 'done' })))
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ startDate: '2026-13-01' })))
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ startDate: '2026-02-32' })))
  })

  it('rejects absurd exchange rates', async () => {
    await assertFails(audited(as('member'), 'member', 'projects', 'p1', project({ currency: 'USD', fxRateToBase: 1e12 })))
  })
})

describe('audit log', () => {
  it('entries cannot be created on their own', async () => {
    await assertFails(
      setDoc(doc(as('member'), 'orgs', ORG, 'auditLog', 'lonely'), {
        entity: 'clients', entityId: 'existingClient', action: 'update', actorUid: 'member', actorName: null,
        at: serverTimestamp(), changes: {},
      }),
    )
  })

  it('entries are immutable and readable by members only', async () => {
    await assertSucceeds(audited(as('member'), 'member', 'clients', 'c1', contact(), { auditId: 'fixed' }))
    await assertSucceeds(getDoc(doc(as('viewer'), 'orgs', ORG, 'auditLog', 'fixed')))
    await assertFails(getDoc(doc(as('outsider'), 'orgs', ORG, 'auditLog', 'fixed')))
    await assertFails(updateDoc(doc(as('admin'), 'orgs', ORG, 'auditLog', 'fixed'), { changes: {} }))
    await assertFails(deleteDoc(doc(as('admin'), 'orgs', ORG, 'auditLog', 'fixed')))
  })

  it('entries have bounded size', async () => {
    const changes = Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`f${i}`, { from: null, to: i }]))
    await assertFails(audited(as('member'), 'member', 'clients', 'c1', contact(), { audit: { changes } as never }))
  })
})

describe('categories settings', () => {
  it('admins can create/update with a valid shape; members cannot', async () => {
    await assertSucceeds(setDoc(doc(as('admin'), 'orgs', ORG, 'settings', 'categories'), { expense: ['Travel'] }))
    await assertFails(setDoc(doc(as('admin'), 'orgs', ORG, 'settings', 'categories'), { expense: 'Travel' }))
    await assertFails(setDoc(doc(as('admin'), 'orgs', ORG, 'settings', 'other'), { expense: [] }))
    await assertFails(setDoc(doc(as('member'), 'orgs', ORG, 'settings', 'categories'), { expense: [] }))
  })

  it('categories must be strings of sane size', async () => {
    const ref = doc(as('admin'), 'orgs', ORG, 'settings', 'categories')
    await assertFails(setDoc(ref, { expense: ['Travel', 42] }))
    await assertFails(setDoc(ref, { expense: ['Travel', true] }))
    await assertFails(setDoc(ref, { expense: ['Travel', { x: 1 }] }))
    await assertFails(setDoc(ref, { expense: ['x'.repeat(7000)] }))
    await assertSucceeds(setDoc(ref, { expense: ['Travel', 'Software & tools', 'Food / drinks'] }))
    await assertSucceeds(setDoc(ref, { expense: [] }))
  })
})
