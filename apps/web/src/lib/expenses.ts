import type { Expense, ExpenseFields } from '@trackrr/core'
import type { User } from 'firebase/auth'
import { serverTimestamp } from 'firebase/firestore'
import { saveAudited } from './mutations'

export const EXPENSE_AUDIT_FIELDS = [
  'description', 'amount', 'currency', 'fxRateToBase', 'date', 'category', 'projectId', 'vendorId', 'receiptUrl', 'notes',
] as const satisfies readonly (keyof ExpenseFields)[]

/** Direct expenses only; bill expenses are written through saveBill. */
export function saveExpense(orgId: string, user: User, values: ExpenseFields, existing: (Expense & { id: string }) | null) {
  return saveAudited<Expense>({
    orgId,
    user,
    entity: 'expenses',
    id: existing?.id ?? null,
    data: values,
    before: existing,
    auditFields: EXPENSE_AUDIT_FIELDS,
    archivable: false,
    createDefaults: { billId: null, voided: false, voidedAt: null },
  })
}

export function voidExpense(orgId: string, user: User, id: string) {
  return saveAudited<{ voided: boolean; voidedAt: unknown }>({
    orgId,
    user,
    entity: 'expenses',
    id,
    data: { voided: true, voidedAt: serverTimestamp() },
    before: { voided: false },
    auditFields: ['voided'],
    action: 'void',
  })
}
