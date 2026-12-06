import { can, formatMoney, toBase } from '@trackrr/core'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Archive, ArchiveRestore, Pencil, SearchX } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { ActivityFeed } from '@/components/ActivityFeed'
import { EmptyState } from '@/components/EmptyState'
import { InfoList, StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { ArchivedBadge, ProjectStatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { dateRange } from '@/lib/format'
import { setArchived } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { projectFieldLabels } from './fields'
import { ProjectFormSheet } from './ProjectFormSheet'

export function ProjectDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const { projects, clients, loading } = useOrgData()
  const [editing, setEditing] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const canEdit = can.editRecords(org.role)

  const project = projects.find((p) => p.id === id)
  const client = project?.clientId ? clients.find((c) => c.id === project.clientId) : undefined

  const fieldLabels = useMemo(
    () =>
      projectFieldLabels({
        clientName: (cid) => clients.find((c) => c.id === cid)?.name ?? 'Unknown client',
        money: (amount) => (project ? formatMoney(amount, project.currency) : String(amount)),
      }),
    [clients, project],
  )

  const back = { to: `/o/${org.id}/projects`, label: 'Projects' }
  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
  if (!project) {
    return (
      <>
        <PageHeader title="Project not found" back={back} />
        <EmptyState icon={SearchX} title="This project doesn't exist" description="It may have been removed, or the link is wrong." />
      </>
    )
  }

  const foreign = project.currency !== org.baseCurrency
  const plannedMargin = project.budget == null ? null : project.contractValue - project.budget
  const marginPct = plannedMargin != null && project.contractValue > 0 ? (plannedMargin / project.contractValue) * 100 : null

  let timelineHint: string | undefined
  if (project.endDate) {
    const days = differenceInCalendarDays(parseISO(project.endDate), new Date())
    timelineHint = days > 0 ? `${days} days left` : days === 0 ? 'Ends today' : `Ended ${-days} days ago`
  }

  return (
    <div>
      <PageHeader
        title={project.name}
        back={back}
        badges={
          <>
            <ProjectStatusBadge status={project.status} />
            {project.archived ? <ArchivedBadge /> : null}
          </>
        }
        description={
          client ? (
            <Link to={`/o/${org.id}/clients/${client.id}`} className="hover:text-foreground hover:underline">
              {client.name}
            </Link>
          ) : (
            'Internal project'
          )
        }
        actions={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={() => setConfirmArchive(true)}>
                {project.archived ? <ArchiveRestore /> : <Archive />}
                {project.archived ? 'Restore' : 'Archive'}
              </Button>
              <Button onClick={() => setEditing(true)}>
                <Pencil />
                Edit
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              label="Contract value"
              value={<Money amount={project.contractValue} currency={project.currency} />}
              hint={foreign ? `≈ ${formatMoney(toBase(project.contractValue, project.currency, org.baseCurrency, project.fxRateToBase), org.baseCurrency)}` : undefined}
            />
            <StatCard
              label="Budget"
              value={<Money amount={project.budget} currency={project.currency} />}
              hint={project.budget == null ? 'Not set' : undefined}
            />
            <StatCard
              label="Planned margin"
              value={
                plannedMargin == null ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <Money amount={plannedMargin} currency={project.currency} className={plannedMargin < 0 ? 'text-negative' : ''} />
                )
              }
              hint={marginPct != null ? `${marginPct.toFixed(0)}% of contract` : 'Needs a budget'}
            />
            <StatCard label="Timeline" value={<span className="text-base">{dateRange(project.startDate, project.endDate)}</span>} hint={timelineHint} />
          </div>

          <Card className="px-5 py-8 text-center">
            <p className="text-sm font-medium">Financials</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              Invoices, payments, expenses and actual profitability for this project will appear here as you record them.
            </p>
          </Card>
        </div>

        <div className="space-y-6">
          <InfoList
            title="Details"
            items={[
              { label: 'Client', value: client ? <Link className="text-primary hover:underline" to={`/o/${org.id}/clients/${client.id}`}>{client.name}</Link> : 'Internal' },
              { label: 'Currency', value: project.currency },
              { label: 'Exchange rate', value: foreign ? `1 ${project.currency} = ${project.fxRateToBase} ${org.baseCurrency}` : '' },
              { label: 'Description', value: project.description },
            ]}
          />
          <ActivityFeed orgId={org.id} entity="projects" entityId={project.id} fields={fieldLabels} />
        </div>
      </div>

      <ProjectFormSheet open={editing} onOpenChange={setEditing} existing={project} />
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={project.archived ? `Restore ${project.name}?` : `Archive ${project.name}?`}
        description={
          project.archived
            ? 'It will appear in your active projects and totals again.'
            : 'It will be hidden from lists and excluded from totals. You can restore it any time.'
        }
        confirmLabel={project.archived ? 'Restore' : 'Archive'}
        onConfirm={async () => {
          try {
            await setArchived({ orgId: org.id, user, entity: 'projects', id: project.id, archived: !project.archived })
            toast.success(project.archived ? 'Restored' : 'Archived')
          } catch (err) {
            toast.error(friendlyError(err))
          }
        }}
      />
    </div>
  )
}
