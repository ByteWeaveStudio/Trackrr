import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
const ORG = 'org1'
let auditSeq = 0

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-trackrr-payables',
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
    await setDoc(doc(db, 'orgs', ORG, 'vendors', 'v1'), { name: 'Vendor' })
    await setDoc(doc(db, 'orgs', ORG, 'vendors', 'v2'), { name: 'Other vendor' })
    await setDoc(doc(db, 'orgs', ORG, 'projects', 'p1'), { name: 'Project' })
  })
  await env.withSecurityRulesDisabled(async (ctx) => {
    // an outsider org member, to prove isolation
    await setDoc(doc(ctx.firestore(), 'orgs', 'other', 'members', 'outsider'), { uid: 'outsider', role: 'owner' })
  })
})

const as = (uid: string) => env.authenticatedContext(uid).firestore()
const ref = (db: Firestore, ...p: string[]) => doc(db, 'orgs', ORG, ...(p as [string]))
type Batch = ReturnType<typeof writeBatch>

function audit(b: Batch, db: Firestore, uid: string, entity: string, entityId: string, action: string) {
  const id = `audit${++auditSeq}`
  b.set(ref(db, 'auditLog', id), { entity, entityId, action, actorUid: uid, actorName: null, at: serverTimestamp(), changes: {} })
  return id
}

const stamps = (uid: string) => ({ createdAt: serverTimestamp(), createdBy: uid, updatedAt: serverTimestamp(), updatedBy: uid })

function billContent(over: Record<string, unknown> = {}) {
  return {
    vendorId: 'v1', projectId: 'p1', reference: 'V-100', description: 'Hosting', category: 'Software',
    currency: 'INR', fxRateToBase: 1, total: 10000, issueDate: '2026-06-01', dueDate: '2026-06-30',
    attachmentUrl: 'https://drive.example.com/bill.pdf', notes: '', ...over,
  }
}

/** The expense a bill should carry, as the app writes it. */
function mirror(bill: Record<string, unknown>, billId: string, voided = false) {
  return {
    description: bill.description, amount: bill.total, currency: bill.currency, fxRateToBase: bill.fxRateToBase,
    date: bill.issueDate, category: bill.category, projectId: bill.projectId, vendorId: bill.vendorId,
    receiptUrl: bill.attachmentUrl, notes: bill.notes, billId, voided,
  }
}

function createBill(
  db: Firestore,
  uid: string,
  id: string,
  opts: { over?: Record<string, unknown>; expense?: Record<string, unknown>; skipExpense?: boolean; skipAudit?: boolean } = {},
) {
  const b = writeBatch(db)
  const content = billContent(opts.over)
  const a = opts.skipAudit ? 'missing' : audit(b, db, uid, 'bills', id, 'create')
  const eid = `${id}-exp`
  b.set(ref(db, 'bills', id), {
    ...content, status: 'open', expenseId: eid, amountPaid: 0, paymentEvent: null, voidedAt: null,
    ...stamps(uid), lastAuditId: a,
  })
  if (!opts.skipExpense) {
    b.set(ref(db, 'expenses', eid), { ...mirror(content, id), voidedAt: null, ...stamps(uid), lastAuditId: a, ...opts.expense })
  }
  return b.commit()
}

function editBill(
  db: Firestore,
  uid: string,
  id: string,
  changes: Record<string, unknown>,
  opts: { expense?: Record<string, unknown> | null; base?: Record<string, unknown> } = {},
) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'bills', id, 'update')
  const content = { ...billContent(opts.base), ...changes }
  b.update(ref(db, 'bills', id), { ...changes, updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  if (opts.expense !== null) {
    b.update(ref(db, 'expenses', `${id}-exp`), {
      ...mirror(content, id), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a, ...opts.expense,
    })
  }
  return b.commit()
}

function voidBill(db: Firestore, uid: string, id: string, opts: { skipExpense?: boolean } = {}) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'bills', id, 'void')
  b.update(ref(db, 'bills', id), { status: 'void', voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  if (!opts.skipExpense) {
    b.update(ref(db, 'expenses', `${id}-exp`), {
      voided: true, voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a,
    })
  }
  return b.commit()
}

function payBill(
  db: Firestore,
  uid: string,
  billId: string,
  pid: string,
  amount: number,
  opts: { newPaid?: number; skipBill?: boolean; direction?: string; invoiceId?: string | null; currency?: string } = {},
) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'payments', pid, 'create')
  b.set(ref(db, 'payments', pid), {
    direction: opts.direction ?? 'out', invoiceId: opts.invoiceId ?? null, billId, amount, currency: opts.currency ?? 'INR',
    date: '2026-06-10', method: 'bank_transfer', reference: '', notes: '', voided: false, voidedAt: null,
    ...stamps(uid), lastAuditId: a,
  })
  if (!opts.skipBill) {
    b.update(ref(db, 'bills', billId), {
      amountPaid: opts.newPaid ?? amount, paymentEvent: pid, updatedAt: serverTimestamp(), updatedBy: uid,
    })
  }
  return b.commit()
}

function voidBillPayment(db: Firestore, uid: string, billId: string, pid: string, newPaid: number) {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'payments', pid, 'void')
  b.update(ref(db, 'payments', pid), { voided: true, voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  b.update(ref(db, 'bills', billId), { amountPaid: newPaid, paymentEvent: `${pid}:void`, updatedAt: serverTimestamp(), updatedBy: uid })
  return b.commit()
}

function expenseContent(over: Record<string, unknown> = {}) {
  return {
    description: 'Taxi', amount: 450, currency: 'INR', fxRateToBase: 1, date: '2026-06-02', category: 'Travel',
    projectId: 'p1', vendorId: null, receiptUrl: '', notes: '', ...over,
  }
}

function createExpense(db: Firestore, uid: string, id: string, over: Record<string, unknown> = {}, opts: { skipAudit?: boolean } = {}) {
  const b = writeBatch(db)
  const a = opts.skipAudit ? 'missing' : audit(b, db, uid, 'expenses', id, 'create')
  b.set(ref(db, 'expenses', id), { ...expenseContent(), billId: null, voided: false, voidedAt: null, ...stamps(uid), lastAuditId: a, ...over })
  return b.commit()
}

function updateExpense(db: Firestore, uid: string, id: string, changes: Record<string, unknown>, action = 'update') {
  const b = writeBatch(db)
  const a = audit(b, db, uid, 'expenses', id, action)
  b.update(ref(db, 'expenses', id), { ...changes, updatedAt: serverTimestamp(), updatedBy: uid, lastAuditId: a })
  return b.commit()
}

describe('direct expenses', () => {
  it('members can record, edit and void them; viewers and outsiders cannot', async () => {
    await assertSucceeds(createExpense(as('member'), 'member', 'e1'))
    await assertFails(createExpense(as('viewer'), 'viewer', 'e2'))
    await assertFails(createExpense(as('outsider'), 'outsider', 'e3'))
    await assertSucceeds(updateExpense(as('member'), 'member', 'e1', { amount: 500, description: 'Airport taxi' }))
    await assertSucceeds(updateExpense(as('member'), 'member', 'e1', { voided: true, voidedAt: serverTimestamp() }, 'void'))
  })

  it('need an audit entry', async () => {
    await assertFails(createExpense(as('member'), 'member', 'e1', {}, { skipAudit: true }))
    await assertSucceeds(createExpense(as('member'), 'member', 'e1'))
    await assertFails(updateDoc(ref(as('member'), 'expenses', 'e1'), { amount: 1, updatedAt: serverTimestamp(), updatedBy: 'member' }))
  })

  it('validate amount, currency rate, date, links and references', async () => {
    const db = as('member')
    await assertFails(createExpense(db, 'member', 'e1', { amount: 0 }))
    await assertFails(createExpense(db, 'member', 'e1', { amount: 10.5 }))
    await assertFails(createExpense(db, 'member', 'e1', { currency: 'USD', fxRateToBase: 1 * 0 }))
    await assertFails(createExpense(db, 'member', 'e1', { fxRateToBase: 2 }))
    await assertFails(createExpense(db, 'member', 'e1', { date: '2026-02-31x' }))
    await assertFails(createExpense(db, 'member', 'e1', { receiptUrl: 'javascript:alert(1)' }))
    await assertFails(createExpense(db, 'member', 'e1', { receiptUrl: 'http://insecure.example.com' }))
    await assertFails(createExpense(db, 'member', 'e1', { projectId: 'ghost' }))
    await assertFails(createExpense(db, 'member', 'e1', { vendorId: 'ghost' }))
    await assertFails(createExpense(db, 'member', 'e1', { category: '' }))
    await assertFails(createExpense(db, 'member', 'e1', { extra: true }))
    await assertSucceeds(createExpense(db, 'member', 'e1', { currency: 'USD', fxRateToBase: 83.2, vendorId: 'v1', receiptUrl: 'https://x.example.com/r' }))
  })

  it('cannot start voided, be un-voided, edited after voiding, or deleted', async () => {
    const db = as('member')
    await assertFails(createExpense(db, 'member', 'e1', { voided: true }))
    await assertSucceeds(createExpense(db, 'member', 'e1'))
    await assertSucceeds(updateExpense(db, 'member', 'e1', { voided: true, voidedAt: serverTimestamp() }, 'void'))
    await assertFails(updateExpense(db, 'member', 'e1', { voided: false, voidedAt: null }, 'restore'))
    await assertFails(updateExpense(db, 'member', 'e1', { amount: 1 }))
    await assertFails(deleteDoc(ref(db, 'expenses', 'e1')))
  })

  it('voiding cannot sneak in other changes', async () => {
    await assertSucceeds(createExpense(as('member'), 'member', 'e1'))
    await assertFails(updateExpense(as('member'), 'member', 'e1', { voided: true, voidedAt: serverTimestamp(), amount: 1 }, 'void'))
  })

  it('cannot be attached to a bill after the fact', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(createExpense(as('member'), 'member', 'e1'))
    await assertFails(updateExpense(as('member'), 'member', 'e1', { billId: 'b1' }))
  })
})

describe('bills', () => {
  it('are created together with a mirroring expense', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertFails(createBill(as('viewer'), 'viewer', 'b2'))
  })

  it('cannot be created without their expense, or with one that differs', async () => {
    const db = as('member')
    await assertFails(createBill(db, 'member', 'b1', { skipExpense: true }))
    await assertFails(createBill(db, 'member', 'b1', { expense: { amount: 1 } }))
    await assertFails(createBill(db, 'member', 'b1', { expense: { projectId: null } }))
    await assertFails(createBill(db, 'member', 'b1', { expense: { category: 'Travel' } }))
    await assertFails(createBill(db, 'member', 'b1', { skipAudit: true }))
  })

  it('a bill expense cannot be created on its own', async () => {
    const db = as('member')
    const b = writeBatch(db)
    b.set(ref(db, 'expenses', 'lonely'), { ...expenseContent(), billId: 'ghostBill', voided: false, voidedAt: null, ...stamps('member'), lastAuditId: 'x' })
    await assertFails(b.commit())
  })

  it('validate vendor, dates and amounts', async () => {
    const db = as('member')
    await assertFails(createBill(db, 'member', 'b1', { over: { vendorId: 'ghost' } }))
    await assertFails(createBill(db, 'member', 'b1', { over: { vendorId: null } }))
    await assertFails(createBill(db, 'member', 'b1', { over: { total: 0 } }))
    await assertFails(createBill(db, 'member', 'b1', { over: { dueDate: '2026-05-01' } }))
    await assertFails(createBill(db, 'member', 'b1', { over: { attachmentUrl: 'ftp://x' } }))
  })

  it('edits must carry the expense along', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(editBill(as('member'), 'member', 'b1', { total: 12000, vendorId: 'v2' }))
    await assertFails(editBill(as('member'), 'member', 'b1', { total: 15000 }, { expense: null, base: { total: 12000, vendorId: 'v2' } }))
    await assertFails(
      editBill(as('member'), 'member', 'b1', { total: 15000 }, { expense: { amount: 12000 }, base: { total: 12000, vendorId: 'v2' } }),
    )
  })

  it("a bill's expense cannot be edited or voided directly", async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertFails(updateExpense(as('member'), 'member', 'b1-exp', { amount: 1 }))
    await assertFails(updateExpense(as('member'), 'member', 'b1-exp', { voided: true, voidedAt: serverTimestamp() }, 'void'))
    const db = as('member')
    const b = writeBatch(db)
    b.update(ref(db, 'expenses', 'b1-exp'), { amount: 1, updatedAt: serverTimestamp(), updatedBy: 'member', lastAuditId: 'audit1' })
    await assertFails(b.commit())
  })

  it('records partial and full payments; rejects overpayment and mismatches', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(payBill(as('member'), 'member', 'b1', 'pay1', 4000))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 7000, { newPaid: 11000 }))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 1000, { newPaid: 6000 }))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 1000, { skipBill: true }))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 1000, { newPaid: 5000, currency: 'USD' }))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 1000, { newPaid: 5000, direction: 'in' }))
    await assertSucceeds(payBill(as('member'), 'member', 'b1', 'pay2', 6000, { newPaid: 10000 }))
    await assertFails(payBill(as('viewer'), 'viewer', 'b1', 'pay3', 1, { newPaid: 10001 }))
  })

  it('voiding a bill payment restores the balance', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(payBill(as('member'), 'member', 'b1', 'pay1', 4000))
    await assertFails(voidBillPayment(as('member'), 'member', 'b1', 'pay1', 0 + 1))
    await assertSucceeds(voidBillPayment(as('member'), 'member', 'b1', 'pay1', 0))
  })

  it('currency is fixed once paid; total cannot drop below what is paid', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(payBill(as('member'), 'member', 'b1', 'pay1', 4000))
    await assertFails(editBill(as('member'), 'member', 'b1', { currency: 'USD', fxRateToBase: 83 }))
    await assertFails(editBill(as('member'), 'member', 'b1', { total: 3000 }))
    await assertSucceeds(editBill(as('member'), 'member', 'b1', { description: 'Hosting (annual)' }))
  })

  it('void only while unpaid, together with the expense; then frozen', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertSucceeds(payBill(as('member'), 'member', 'b1', 'pay1', 4000))
    await assertFails(voidBill(as('member'), 'member', 'b1'))
    await assertSucceeds(voidBillPayment(as('member'), 'member', 'b1', 'pay1', 0))
    await assertFails(voidBill(as('member'), 'member', 'b1', { skipExpense: true }))
    await assertSucceeds(voidBill(as('member'), 'member', 'b1'))
    await assertFails(editBill(as('member'), 'member', 'b1', { description: 'x' }))
    await assertFails(payBill(as('member'), 'member', 'b1', 'pay2', 100))
    await assertFails(deleteDoc(ref(as('admin'), 'bills', 'b1')))
  })

  it('outsiders cannot read or write', async () => {
    await assertSucceeds(createBill(as('member'), 'member', 'b1'))
    await assertFails(createBill(as('outsider'), 'outsider', 'b2'))
    await assertFails(setDoc(ref(as('outsider'), 'bills', 'b1'), { status: 'void' }, { merge: true }))
  })
})
