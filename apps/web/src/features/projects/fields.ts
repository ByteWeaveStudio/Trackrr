import { PROJECT_STATUS_LABELS, formatIsoDate, type ProjectStatus } from '@trackrr/core'
import type { FieldFormatter } from '@/components/ActivityFeed'

export const PROJECT_AUDIT_FIELDS = [
  'name',
  'description',
  'clientId',
  'currency',
  'fxRateToBase',
  'contractValue',
  'budget',
  'startDate',
  'endDate',
  'status',
  'archived',
] as const

export function projectFieldLabels(opts: {
  clientName: (id: string) => string
  money: (amount: number) => string
}): FieldFormatter {
  return {
    name: { label: 'Name' },
    description: { label: 'Description' },
    clientId: { label: 'Client', format: (v) => opts.clientName(String(v)) },
    currency: { label: 'Currency' },
    fxRateToBase: { label: 'Exchange rate' },
    contractValue: { label: 'Contract value', format: (v) => opts.money(Number(v)) },
    budget: { label: 'Budget', format: (v) => opts.money(Number(v)) },
    startDate: { label: 'Start date', format: (v) => formatIsoDate(String(v)) },
    endDate: { label: 'End date', format: (v) => formatIsoDate(String(v)) },
    status: { label: 'Status', format: (v) => PROJECT_STATUS_LABELS[v as ProjectStatus] ?? String(v) },
  }
}
