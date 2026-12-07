import { formatInvoiceNumber, type Invoice, type PaymentFormOutput } from '@trackrr/core'
import type { User } from 'firebase/auth'
import { collection, deleteDoc, doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'

const actor = (user: User) => user.displayName ?? user.email ?? null

/**
 * draft → issued. In one transaction: read the counter, reserve
 * invoiceNumbers/{n}, bump the counter, number the invoice, write the audit
 * entry. Rules accept the counter bump only together with the reservation, and
 * the reservation only if it matches the counter — so numbers never repeat.
 */
export async function issueInvoice(orgId: string, invoiceId: string, user: User): Promise<string> {
  return runTransaction(db, async (tx) => {
    const orgRef = doc(db, 'orgs', orgId)
    const counterRef = doc(db, 'orgs', orgId, 'counters', 'invoice')
    const invRef = doc(db, 'orgs', orgId, 'invoices', invoiceId)
    const [orgSnap, counterSnap, invSnap] = await Promise.all([tx.get(orgRef), tx.get(counterRef), tx.get(invRef)])
    if (invSnap.data()?.status !== 'draft') throw new Error('Only drafts can be issued')
    const seq = (counterSnap.data()?.next as number | undefined) ?? 1
    const number = formatInvoiceNumber((orgSnap.data()?.invoicePrefix as string) ?? '', seq)
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    tx.set(doc(db, 'orgs', orgId, 'invoiceNumbers', String(seq)), { invoiceId })
    tx.update(counterRef, { next: seq + 1 })
    tx.set(auditRef, {
      entity: 'invoices', entityId: invoiceId, action: 'issue', actorUid: user.uid, actorName: actor(user),
      at: serverTimestamp(), changes: { number: { from: null, to: number } },
    })
    tx.update(invRef, {
      status: 'issued', seq, number, issuedAt: serverTimestamp(),
      updatedAt: serverTimestamp(), updatedBy: user.uid, lastAuditId: auditRef.id,
    })
    return number
  })
}

export async function voidInvoice(orgId: string, invoiceId: string, user: User): Promise<void> {
  await runTransaction(db, async (tx) => {
    const invRef = doc(db, 'orgs', orgId, 'invoices', invoiceId)
    const inv = (await tx.get(invRef)).data() as Invoice | undefined
    if (inv?.status !== 'issued') throw new Error('Only issued invoices can be voided')
    if (inv.amountPaid > 0) throw new Error('Void its payments first')
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    tx.set(auditRef, {
      entity: 'invoices', entityId: invoiceId, action: 'void', actorUid: user.uid, actorName: actor(user),
      at: serverTimestamp(), changes: { status: { from: 'issued', to: 'void' } },
    })
    tx.update(invRef, {
      status: 'void', voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: user.uid, lastAuditId: auditRef.id,
    })
  })
}

export function deleteDraft(orgId: string, invoiceId: string): Promise<void> {
  return deleteDoc(doc(db, 'orgs', orgId, 'invoices', invoiceId))
}

/** Payment + invoice.amountPaid + audit entry, atomically (rules check all three agree). */
export async function recordInvoicePayment(
  orgId: string,
  invoiceId: string,
  values: PaymentFormOutput,
  user: User,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const invRef = doc(db, 'orgs', orgId, 'invoices', invoiceId)
    const inv = (await tx.get(invRef)).data() as Invoice | undefined
    if (inv?.status !== 'issued') throw new Error('Payments can only be recorded on issued invoices')
    if (inv.amountPaid + values.amount > inv.total) throw new Error('Payment exceeds the balance due')
    const payRef = doc(collection(db, 'orgs', orgId, 'payments'))
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    tx.set(auditRef, {
      entity: 'payments', entityId: payRef.id, action: 'create', actorUid: user.uid, actorName: actor(user),
      at: serverTimestamp(), changes: { amount: { from: null, to: values.amount } },
    })
    tx.set(payRef, {
      direction: 'in', invoiceId, billId: null, amount: values.amount, currency: inv.currency, date: values.date,
      method: values.method, reference: values.reference, notes: values.notes, voided: false, voidedAt: null,
      createdAt: serverTimestamp(), createdBy: user.uid, updatedAt: serverTimestamp(), updatedBy: user.uid,
      lastAuditId: auditRef.id,
    })
    tx.update(invRef, {
      amountPaid: inv.amountPaid + values.amount, paymentEvent: payRef.id,
      updatedAt: serverTimestamp(), updatedBy: user.uid,
    })
  })
}

export async function voidInvoicePayment(orgId: string, paymentId: string, user: User): Promise<void> {
  await runTransaction(db, async (tx) => {
    const payRef = doc(db, 'orgs', orgId, 'payments', paymentId)
    const pay = (await tx.get(payRef)).data()
    if (!pay || pay.voided) throw new Error('Payment is already void')
    const invRef = doc(db, 'orgs', orgId, 'invoices', pay.invoiceId as string)
    const inv = (await tx.get(invRef)).data() as Invoice
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    tx.set(auditRef, {
      entity: 'payments', entityId: paymentId, action: 'void', actorUid: user.uid, actorName: actor(user),
      at: serverTimestamp(), changes: { voided: { from: false, to: true } },
    })
    tx.update(payRef, {
      voided: true, voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: user.uid, lastAuditId: auditRef.id,
    })
    tx.update(invRef, {
      amountPaid: inv.amountPaid - (pay.amount as number), paymentEvent: `${paymentId}:void`,
      updatedAt: serverTimestamp(), updatedBy: user.uid,
    })
  })
}
