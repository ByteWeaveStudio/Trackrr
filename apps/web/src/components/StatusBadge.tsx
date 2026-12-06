import { PROJECT_STATUS_LABELS, type ProjectStatus } from '@trackrr/core'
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
