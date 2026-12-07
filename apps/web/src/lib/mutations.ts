import { diffFields, type AuditAction, type AuditEntity } from '@trackrr/core'
import type { User } from 'firebase/auth'
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from './firebase'

interface SaveArgs<T extends object> {
  orgId: string
  user: User
  entity: AuditEntity
  /** Existing record id, or null to create. */
  id: string | null
  /** Fields to write (full record on create, changed fields on update). */
  data: Partial<T>
  /** Current record, for the audit diff on update. */
  before: Partial<T> | null
  /** Fields worth recording in the audit trail. */
  auditFields: readonly (keyof T & string)[]
  action?: AuditAction
  /** Records that can be archived get `archived: false` on create. */
  archivable?: boolean
  /** Extra fields written on create only (e.g. initial status). */
  createDefaults?: Record<string, unknown>
}

/**
 * Writes a record and its audit entry in one batch. firestore.rules reject the
 * record write unless it points (lastAuditId) at a new audit entry for itself,
 * and reject the audit entry unless the record points back at it.
 */
export async function saveAudited<T extends object>({
  orgId,
  user,
  entity,
  id,
  data,
  before,
  auditFields,
  action,
  archivable = true,
  createDefaults,
}: SaveArgs<T>): Promise<string> {
  const ref = id ? doc(db, 'orgs', orgId, entity, id) : doc(collection(db, 'orgs', orgId, entity))
  const auditRef = doc(collection(db, 'orgs', orgId, 'auditLog'))
  const now = serverTimestamp()
  const batch = writeBatch(db)

  batch.set(auditRef, {
    entity,
    entityId: ref.id,
    action: action ?? (id ? 'update' : 'create'),
    actorUid: user.uid,
    actorName: user.displayName ?? user.email ?? null,
    at: now,
    changes: diffFields(id ? before : null, data, auditFields),
  })

  if (id) {
    batch.update(ref, { ...data, updatedAt: now, updatedBy: user.uid, lastAuditId: auditRef.id })
  } else {
    batch.set(ref, {
      ...createDefaults,
      ...data,
      ...(archivable ? { archived: false } : {}),
      createdAt: now,
      createdBy: user.uid,
      updatedAt: now,
      updatedBy: user.uid,
      lastAuditId: auditRef.id,
    })
  }

  await batch.commit()
  return ref.id
}

export function setArchived(args: { orgId: string; user: User; entity: AuditEntity; id: string; archived: boolean }) {
  return saveAudited<{ archived: boolean }>({
    ...args,
    data: { archived: args.archived },
    before: { archived: !args.archived },
    auditFields: ['archived'],
    action: args.archived ? 'archive' : 'restore',
  })
}
