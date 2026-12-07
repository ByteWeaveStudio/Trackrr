import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let env: RulesTestEnvironment
const ORG = 'org1'
let auditSeq = 0

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trackrr-invoices',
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
    await setDoc(doc(db, 'orgs', ORG), { name: 'Org', baseCurrency: 'INR', timezone: 'UTC', fiscalYearStart: 1, invoicePrefix: 'INV-', logoPath: null })
    for (const [uid, role] of [['admin', 'admin'], ['member', 'member'], ['viewer', 'viewer']]) {
      await setDoc(doc(db, 'orgs', ORG, 'members', uid), { uid, role })
    }
    await setDoc(doc(db, 'orgs', ORG, 'counters', 'invoice'), { next: 1 })
    await setDoc(doc(db, 'orgs', ORG, 'clients', 'c1'), { name: 'Client' })
    await setDoc(doc(db, 'orgs', ORG, 'projects', 'p1'), { name: 'Project' })
  })
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const ref = (db: Firestore, ...p: string[]) => doc(db, 'orgs', ORG, ...(p as [string]))

function content(over: Record<string, unknown> = {}) {
  return {
    clientId: 'c1',
    projectId: 'p1',
    currency: 'INR',
    fxRateToBase: 1,
    issueDate: '2026-06-01',
    dueDate: '2026-06-30',
    lineItems: [{ description: 'Design', quantity: 2, unitPrice: 50000, amount: 100000 }],
    subtotal: 100000,
    discount: 0,
    taxRate: 18,
    taxAmount: 18000,
    total: 118000,
    notes: '',
    ...over,
  }
}

function audit(batch: ReturnType<typeof writeBatch>, db: Firestore, uid: string, entity: string, entityId: string, action: string) {
  const id = `audit${++auditSeq}`
  batch.set(ref(db, 'auditLog', id), {
    entity, entityId, action, actorUid: uid, actorName: null, at: serverTimestamp(), changes: {},
  })
  return id
}

function createDraft(db: Firestore, uid: string, id: string, over: Record<string, unknown> = {}) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'invoices', id, 'create')
  b.set(ref(db, 'invoices', id), {
    ...content(),
    status: 'draft', number: null, seq: null, amountPaid: 0, paymentEvent: null, issuedAt: null, voidedAt: null,
    createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a,
    ...over,
  })
  return b.commit()
}

function issue(
  db: Firestore,
  uid: string,
  id: string,
  seq: number,
  opts: { number?: string; skipCounter?: boolean; skipReservation?: boolean; counterNext?: number; extra?: Record<string, unknown> } = {},
) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'invoices', id, 'issue')
  if (!opts.skipReservation) b.set(ref(db, 'invoiceNumbers', String(seq)), { invoiceId: id })
  if (!opts.skipCounter) b.update(ref(db, 'counters', 'invoice'), { next: opts.counterNext ?? seq + 1 })
  b.update(ref(db, 'invoices', id), {
    status: 'issued', seq, number: opts.number ?? `INV-${String(seq).padStart(4, '0')}`, issuedAt: serverTimestamp(),
    updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a, ...opts.extra,
  })
  return b.commit()
}

function recordPayment(
  db: Firestore,
  uid: string,
  invoiceId: string,
  pid: string,
  amount: number,
  opts: { newPaid?: number; skipInvoice?: boolean; skipPayment?: boolean; currency?: string; event?: string } = {},
) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'payments', pid, 'create')
  if (!opts.skipPayment) {
    b.set(ref(db, 'payments', pid), {
      direction: 'in', invoiceId, billId: null, amount, currency: opts.currency ?? 'INR', date: '2026-06-10',
      method: 'bank_transfer', reference: '', notes: '', voided: false, voidedAt: null,
      createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a,
    })
  }
  if (!opts.skipInvoice) {
    b.update(ref(db, 'invoices', invoiceId), {
      amountPaid: opts.newPaid ?? amount, paymentEvent: opts.event ?? pid, updatedAt: serverTimestamp(), updatedBy: uid,
    })
  }
  return b.commit()
}

function voidPayment(db: Firestore, uid: string, invoiceId: string, pid: string, newPaid: number, opts: { skipInvoice?: boolean } = {}) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'payments', pid, 'void')
  b.update(ref(db, 'payments', pid), { voided: true, voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  if (!opts.skipInvoice) {
    b.update(ref(db, 'invoices', invoiceId), { amountPaid: newPaid, paymentEvent: `${pid}:void`, updatedAt: serverTimestamp(), updatedBy: uid })
  }
  return b.commit()
}

function voidInvoice(db: Firestore, uid: string, id: string) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'invoices', id, 'void')
  b.update(ref(db, 'invoices', id), { status: 'void', voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  return b.commit()
}

async function issuedInvoice(id = 'i1', seq = 1) {
  await assertSucceeds(createDraft(as('member'), 'member', id))
  await assertSucceeds(issue(as('member'), 'member', id, seq))
}

describe('drafts', () => {
  it('members can create, edit and delete drafts', async () => {
    const db = as('member')
    await assertSucceeds(createDraft(db, 'member', 'i1'))
    const b = writeBatch(db)
    const a = audit(b, db, 'member', 'invoices', 'i1', 'update')
    b.update(ref(db, 'invoices', 'i1'), { notes: 'Thanks!', updatedAt: serverTimestamp(), updatedBy: 'member', lastAuditId: a })
    await assertSucceeds(b.commit())
    await assertSucceeds(deleteDoc(ref(db, 'invoices', 'i1')))
  })

  it('viewers cannot create', async () => {
    await assertFails(createDraft(as('viewer'), 'viewer', 'i1'))
  })

  it('drafts must start unnumbered and unpaid', async () => {
    await assertFails(createDraft(as('member'), 'member', 'i1', { number: 'INV-0001', seq: 1 }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { amountPaid: 1000 }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { status: 'issued' }))
  })

  it('totals must add up and references must exist', async () => {
    await assertFails(createDraft(as('member'), 'member', 'i1', { total: 999999 }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { discount: 200000 }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { clientId: 'ghost' }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { projectId: 'ghost' }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { dueDate: '2026-05-01' }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { lineItems: [] }))
    await assertFails(createDraft(as('member'), 'member', 'i1', { fxRateToBase: 2 }))
  })
})

describe('issuing and numbering', () => {
  it('issues sequential numbers', async () => {
    await issuedInvoice('i1', 1)
    await issuedInvoice('i2', 2)
    const snap = await getDoc(ref(as('viewer'), 'invoices', 'i2'))
    expect(snap.data()?.number).toBe('INV-0002')
  })

  it('cannot skip or reuse numbers', async () => {
    await assertSucceeds(createDraft(as('member'), 'member', 'i1'))
    await assertFails(issue(as('member'), 'member', 'i1', 5)) // counter is at 1
    await issuedInvoice('i2', 1)
    await assertFails(issue(as('member'), 'member', 'i1', 1)) // already taken
  })

  it('requires counter bump, reservation and correct formatting together', async () => {
    await assertSucceeds(createDraft(as('member'), 'member', 'i1'))
    await assertFails(issue(as('member'), 'member', 'i1', 1, { skipCounter: true }))
    await assertFails(issue(as('member'), 'member', 'i1', 1, { skipReservation: true }))
    await assertFails(issue(as('member'), 'member', 'i1', 1, { counterNext: 3 }))
    await assertFails(issue(as('member'), 'member', 'i1', 1, { number: 'CUSTOM-1' }))
    await assertFails(issue(as('member'), 'member', 'i1', 1, { extra: { total: 1, subtotal: 1, taxAmount: 0 } }))
  })

  it('counter and reservations cannot be touched on their own', async () => {
    await assertFails(updateDoc(ref(as('member'), 'counters', 'invoice'), { next: 2 }))
    await assertFails(setDoc(ref(as('member'), 'invoiceNumbers', '1'), { invoiceId: 'x' }))
  })

  it('issued invoices are immutable and cannot be deleted', async () => {
    await issuedInvoice()
    const db = as('member')
    const b = writeBatch(db)
    const a = audit(b, db, 'member', 'invoices', 'i1', 'update')
    b.update(ref(db, 'invoices', 'i1'), { notes: 'changed', updatedAt: serverTimestamp(), updatedBy: 'member', lastAuditId: a })
    await assertFails(b.commit())
    await assertFails(deleteDoc(ref(db, 'invoices', 'i1')))
  })
})

describe('payments', () => {
  it('records partial and full payments', async () => {
    await issuedInvoice()
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay1', 18000))
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay2', 100000, { newPaid: 118000 }))
    const snap = await getDoc(ref(as('viewer'), 'invoices', 'i1'))
    expect(snap.data()?.amountPaid).toBe(118000)
  })

  it('rejects overpayment and mismatched amounts', async () => {
    await issuedInvoice()
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 118001))
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 1000, { newPaid: 2000 }))
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 1000, { currency: 'USD' }))
  })

  it('payment and balance must change together', async () => {
    await issuedInvoice()
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 1000, { skipInvoice: true }))
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 1000, { skipPayment: true }))
    await assertFails(
      updateDoc(ref(as('member'), 'invoices', 'i1'), { amountPaid: 118000, paymentEvent: 'fake', updatedAt: serverTimestamp(), updatedBy: 'member' }),
    )
  })

  it('cannot pay drafts or void invoices', async () => {
    await assertSucceeds(createDraft(as('member'), 'member', 'i1'))
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay1', 1000))
  })

  it('voiding a payment restores the balance, once', async () => {
    await issuedInvoice()
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay1', 18000))
    await assertFails(voidPayment(as('member'), 'member', 'i1', 'pay1', 10000)) // wrong amount
    await assertFails(voidPayment(as('member'), 'member', 'i1', 'pay1', 0, { skipInvoice: true }))
    await assertSucceeds(voidPayment(as('member'), 'member', 'i1', 'pay1', 0))
    await assertFails(voidPayment(as('member'), 'member', 'i1', 'pay1', 0)) // already void
  })

  it('a recorded payment cannot be replayed', async () => {
    await issuedInvoice()
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay1', 18000))
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay2', 1000, { newPaid: 19000 }))
    await assertFails(
      updateDoc(ref(as('member'), 'invoices', 'i1'), { amountPaid: 37000, paymentEvent: 'pay1', updatedAt: serverTimestamp(), updatedBy: 'member' }),
    )
  })

  it('payments cannot be edited or deleted', async () => {
    await issuedInvoice()
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay1', 18000))
    await assertFails(updateDoc(ref(as('admin'), 'payments', 'pay1'), { amount: 1, updatedAt: serverTimestamp(), updatedBy: 'admin' }))
    await assertFails(deleteDoc(ref(as('admin'), 'payments', 'pay1')))
  })
})

describe('voiding invoices', () => {
  it('only unpaid issued invoices can be voided; voided invoices take no payments', async () => {
    await issuedInvoice()
    await assertSucceeds(recordPayment(as('member'), 'member', 'i1', 'pay1', 18000))
    await assertFails(voidInvoice(as('member'), 'member', 'i1'))
    await assertSucceeds(voidPayment(as('member'), 'member', 'i1', 'pay1', 0))
    await assertSucceeds(voidInvoice(as('member'), 'member', 'i1'))
    await assertFails(recordPayment(as('member'), 'member', 'i1', 'pay2', 1000))
  })
})

describe('org billing details', () => {
  it('admins can set invoice "from" details with limits', async () => {
    const upd = (extra: Record<string, unknown>) =>
      updateDoc(doc(as('admin'), 'orgs', ORG), { ...extra, updatedAt: serverTimestamp(), updatedBy: 'admin' })
    await assertSucceeds(upd({ billingAddress: '1 Main St', taxId: 'GST123', paymentInstructions: 'IBAN …' }))
    await assertFails(upd({ taxId: 'x'.repeat(61) }))
    await assertFails(
      updateDoc(doc(as('member'), 'orgs', ORG), { taxId: 'GST', updatedAt: serverTimestamp(), updatedBy: 'member' }),
    )
  })
})
