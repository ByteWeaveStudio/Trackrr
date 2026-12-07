import type { AuditAction } from './types.ts';

export type AuditChanges = Record<string, { from: unknown; to: unknown }>;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function isEmpty(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

/**
 * Field-level changes between two versions of a record, limited to `fields`.
 * For a create (`before` null) only non-empty fields are listed.
 */
export function diffFields<T extends object>(
  before: Partial<T> | null,
  after: Partial<T>,
  fields: readonly (keyof T & string)[],
): AuditChanges {
  const changes: AuditChanges = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    const to = after[field];
    const from = before ? before[field] : null;
    if (before === null ? isEmpty(to) : same(from, to)) continue;
    changes[field] = { from: from ?? null, to: to ?? null };
  }
  return changes;
}

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  create: 'created',
  update: 'updated',
  archive: 'archived',
  restore: 'restored',
  issue: 'issued',
  void: 'voided',
};
