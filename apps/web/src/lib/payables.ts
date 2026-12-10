import { diffFields, expenseFromBill, type Bill, type BillContent, type PaymentFormOutput } from '@trackrr/core'
import type { User } from 'firebase/auth'
import { collection, doc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase'

const actor = (user: User) => user.displayName ?? user.email ?? null

export const BILL_AUDIT_FIELDS = [
  'vendorId', 'projectId', 'reference', 'description', 'category', 'currency', 'fxRateToBase', 'total',
  'issueDate', 'dueDate', 'attachmentUrl', 'notes',
] as const satisfies readonly (keyof BillContent)[]

/**
 * Creates or edits a bill together with its mirrored expense and an audit
 * entry, in one batch. Rules reject the bill unless the expense matches it.
 */
export async function saveBill(
  orgId: string,
  user: User,
  values: BillContent,
  existing: (Bill & { id: string }) | null,
): Promise<string> {
  const billRef = existing ? doc(db, 'orgs', orgId, 'bills', existing.id) : doc(collection(db, 'orgs', orgId, 'bills'))
  const expenseRef = existing
    ? doc(db, 'orgs', orgId, 'expenses', existing.expenseId)
    : doc(collection(db, 'orgs', orgId, 'expenses'))
  const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
  const now = serverTimestamp()
  const batch = writeBatch(db)

  batch.set(auditRef, {
    entity: 'bills', entityId: billRef.id, action: existing ? 'update' : 'create', actorUid: user.uid, actorName: actor(user),
    at: now, changes: diffFields<BillContent>(existing, values, BILL_AUDIT_FIELDS),
  })
  const expense = { ...expenseFromBill(values, billRef.id), updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id }
  if (existing) {
    batch.update(billRef, { ...values, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id })
    batch.update(expenseRef, expense)
  } else {
    const created = { createdAt: now, createdBy: user.uid }
    batch.set(billRef, {
      ...values, status: 'open', expenseId: expenseRef.id, amountPaid: 0, paymentEvent: null, voidedAt: null,
      ...created, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id,
    })
    batch.set(expenseRef, { ...expense, voidedAt: null, ...created })
  }
  await batch.commit()
  return billRef.id
}

/** open → void (only while unpaid); its expense is voided in the same batch. */
export async function voidBill(orgId: string, billId: string, user: User): Promise<void> {
  await runTransaction(db, async (tx) => {
    const billRef = doc(db, 'orgs', orgId, 'bills', billId)
    const bill = (await tx.get(billRef)).data() as Bill | undefined
    if (bill?.status !== 'open') throw new Error('This bill is already void')
    if (bill.amountPaid > 0) throw new Error('Void its payments first')
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    const now = serverTimestamp()
    tx.set(auditRef, {
      entity: 'bills', entityId: billId, action: 'void', actorUid: user.uid, actorName: actor(user),
      at: now, changes: { status: { from: 'open', to: 'void' } },
    })
    tx.update(billRef, { status: 'void', voidedAt: now, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id })
    tx.update(doc(db, 'orgs', orgId, 'expenses', bill.expenseId), {
      voided: true, voidedAt: now, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id,
    })
  })
}

/** Outgoing payment + bill.amountPaid + audit entry, atomically. */
export async function recordBillPayment(orgId: string, billId: string, values: PaymentFormOutput, user: User): Promise<void> {
  await runTransaction(db, async (tx) => {
    const billRef = doc(db, 'orgs', orgId, 'bills', billId)
    const bill = (await tx.get(billRef)).data() as Bill | undefined
    if (bill?.status !== 'open') throw new Error('Payments can only be recorded on open bills')
    if (bill.amountPaid + values.amount > bill.total) throw new Error('Payment exceeds the balance due')
    const payRef = doc(collection(db, 'orgs', orgId, 'payments'))
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    const now = serverTimestamp()
    tx.set(auditRef, {
      entity: 'payments', entityId: payRef.id, action: 'create', actorUid: user.uid, actorName: actor(user),
      at: now, changes: { amount: { from: null, to: values.amount } },
    })
    tx.set(payRef, {
      direction: 'out', invoiceId: null, billId, amount: values.amount, currency: bill.currency, date: values.date,
      method: values.method, reference: values.reference, notes: values.notes, voided: false, voidedAt: null,
      createdAt: now, createdBy: user.uid, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id,
    })
    tx.update(billRef, { amountPaid: bill.amountPaid + values.amount, paymentEvent: payRef.id, updatedAt: now, updatedBy: user.uid })
  })
}
