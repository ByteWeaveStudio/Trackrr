import type { User } from 'firebase/auth'
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'

const actor = (user: User) => user.displayName ?? user.email ?? null

/** Voids an incoming or outgoing payment and restores its invoice's or bill's balance. */
export async function voidPayment(orgId: string, paymentId: string, user: User): Promise<void> {
  await runTransaction(db, async (tx) => {
    const payRef = doc(db, 'orgs', orgId, 'payments', paymentId)
    const pay = (await tx.get(payRef)).data()
    if (!pay || pay.voided) throw new Error('Payment is already void')
    const parentRef =
      pay.direction === 'in'
        ? doc(db, 'orgs', orgId, 'invoices', pay.invoiceId as string)
        : doc(db, 'orgs', orgId, 'bills', pay.billId as string)
    const parent = (await tx.get(parentRef)).data() as { amountPaid: number }
    const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
    tx.set(auditRef, {
      entity: 'payments', entityId: paymentId, action: 'void', actorUid: user.uid, actorName: actor(user),
      at: serverTimestamp(), changes: { voided: { from: false, to: true } },
    })
    tx.update(payRef, {
      voided: true, voidedAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: user.uid, lastAuditId: auditRef.id,
    })
    tx.update(parentRef, {
      amountPaid: parent.amountPaid - (pay.amount as number), paymentEvent: `${paymentId}:void`,
      updatedAt: serverTimestamp(), updatedBy: user.uid,
    })
  })
}
