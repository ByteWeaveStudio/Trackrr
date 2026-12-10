import {
  BILL_STATUS_LABELS,
  INVOICE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  type BillStatus,
  type InvoiceStatus,
  type ProjectStatus,
} from '@trackrr/core'
import { Badge } from './ui/badge'

const TONE: Record<ProjectStatus, 'blue' | 'green' | 'amber' | 'neutral' | 'red'> = {
  planned: 'neutral',
  active: 'blue',
  on_hold: 'amber',
  completed: 'green',
  cancelled: 'red',
}

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge tone={TONE[status]}>{PROJECT_STATUS_LABELS[status]}</Badge>
}

export function ArchivedBadge() {
  return <Badge tone="slate">Archived</Badge>
}

const INVOICE_TONE: Record<InvoiceStatus, 'blue' | 'green' | 'amber' | 'neutral' | 'red' | 'slate'> = {
  draft: 'neutral',
  unpaid: 'blue',
  partially_paid: 'amber',
  overdue: 'red',
  paid: 'green',
  void: 'slate',
}

export function InvoiceStatusBadge({ status }: { status: InvoiceStatus }) {
  return <Badge tone={INVOICE_TONE[status]}>{INVOICE_STATUS_LABELS[status]}</Badge>
}

export function BillStatusBadge({ status }: { status: BillStatus }) {
  return <Badge tone={INVOICE_TONE[status]}>{BILL_STATUS_LABELS[status]}</Badge>
}
