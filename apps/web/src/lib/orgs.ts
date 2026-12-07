import { DEFAULT_EXPENSE_CATEGORIES, MAX_ORGS_PER_USER, createOrgInputSchema, type CreateOrgInput } from '@trackrr/core'
import { collection, doc, getDoc, increment, serverTimestamp, writeBatch } from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { db } from './firebase'

/**
 * Creates an organisation with the caller as owner in one atomic batch:
 * org doc, owner membership, invoice counter, default settings and the
 * caller's defaultOrgId and org count. firestore.rules only accept the membership, counter
 * and settings while the org itself is being created in the same batch.
 */
export async function createOrganization(user: User, input: CreateOrgInput): Promise<string> {
  const { name, baseCurrency, timezone } = createOrgInputSchema.parse(input)
  // The rules cap orgs per user; check first so the error is a clear one.
  const profile = await getDoc(doc(db, 'users', user.uid))
  if (((profile.data()?.orgsCreated as number | undefined) ?? 0) >= MAX_ORGS_PER_USER) {
    throw Object.assign(new Error('org limit'), { code: 'trackrr/org-limit' })
  }
  const orgRef = doc(collection(db, 'orgs'))
  const now = serverTimestamp()
  const batch = writeBatch(db)

  batch.set(orgRef, {
    name,
    baseCurrency,
    timezone,
    fiscalYearStart: 1,
    invoicePrefix: 'INV-',
    logoPath: null,
    createdAt: now,
    createdBy: user.uid,
    updatedAt: now,
    updatedBy: user.uid,
  })
  batch.set(doc(orgRef, 'members', user.uid), {
    uid: user.uid,
    role: 'owner',
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    joinedAt: now,
  })
  batch.set(doc(orgRef, 'counters', 'invoice'), { next: 1 })
  batch.set(doc(orgRef, 'settings', 'categories'), { expense: [...DEFAULT_EXPENSE_CATEGORIES] })
  batch.set(
    doc(db, 'users', user.uid),
    {
      displayName: user.displayName ?? null,
      email: user.email ?? null,
      defaultOrgId: orgRef.id,
      orgsCreated: increment(1),
      updatedAt: now,
    },
    { merge: true },
  )

  await batch.commit()
  return orgRef.id
}
