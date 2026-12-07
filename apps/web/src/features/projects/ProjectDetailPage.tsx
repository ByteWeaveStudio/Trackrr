import { can, formatMoney, summarizeReceivables, toBase } from '@trackrr/core'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Archive, ArchiveRestore, FileText, Pencil, Plus, SearchX } from 'lucide-react'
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { dateRange } from '@/lib/format'
import { setArchived } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { InvoicesTable } from '@/features/invoices/InvoicesTable'
import { projectFieldLabels } from './fields'
import { ProjectFormSheet } from './ProjectFormSheet'

export function ProjectDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const { projects, clients, invoices, loading } = useOrgData()
  const today = useToday()
  const [editing, setEditing] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const canEdit = can.editRecords(org.role)

  const project = projects.find((p) => p.id === id)
  const projectInvoices = useMemo(() => invoices.filter((i) => i.projectId === id), [invoices, id])
  const rec = useMemo(() => summarizeReceivables(projectInvoices, org.baseCurrency, today), [projectInvoices, org.baseCurrency, today])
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
  const contractBase = toBase(project.contractValue, project.currency, org.baseCurrency, project.fxRateToBase)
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
              hint={foreign ? `≈ ${formatMoney(contractBase, org.baseCurrency)}` : undefined}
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

          <section>
            <h2 className="mb-3 text-sm font-semibold">Receivables <span className="font-normal text-muted-foreground">in {org.baseCurrency}</span></h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Invoiced"
                value={<Money amount={rec.invoiced} currency={org.baseCurrency} />}
                hint={contractBase > 0 ? `${Math.round((rec.invoiced / contractBase) * 100)}% of contract` : undefined}
              />
              <StatCard label="Received" value={<Money amount={rec.received} currency={org.baseCurrency} />} />
              <StatCard label="Outstanding" value={<Money amount={rec.outstanding} currency={org.baseCurrency} />} />
              <StatCard
                label="Overdue"
                value={<Money amount={rec.overdue} currency={org.baseCurrency} className={rec.overdue ? 'text-negative' : ''} />}
                hint={rec.overdueCount ? `${rec.overdueCount} invoice${rec.overdueCount === 1 ? '' : 's'}` : undefined}
              />
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Invoices</h2>
              {canEdit && project.clientId ? (
                <Button variant="secondary" size="sm" asChild>
                  <Link to={`/o/${org.id}/receivables/new?project=${project.id}`}>
                    <Plus />
                    New invoice
                  </Link>
                </Button>
              ) : null}
            </div>
            <InvoicesTable
              invoices={projectInvoices}
              showClient={false}
              empty={
                <EmptyState
                  icon={FileText}
                  title="No invoices yet"
                  description={project.clientId ? 'Invoices for this project will appear here.' : 'Link this project to a client to invoice it.'}
                />
              }
            />
          </section>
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
