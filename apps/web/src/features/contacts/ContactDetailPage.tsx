import { can, formatIsoDate, summarizeReceivables, sumInBase } from '@trackrr/core'
import { Archive, ArchiveRestore, FileText, FolderKanban, Pencil, Plus, SearchX } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { ActivityFeed } from '@/components/ActivityFeed'
import { DataTable } from '@/components/DataTable'
import { EmptyState } from '@/components/EmptyState'
import { InfoList, StatCard } from '@/components/InfoList'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { ArchivedBadge, ProjectStatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { setArchived } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { InvoicesTable } from '@/features/invoices/InvoicesTable'
import { ContactFormSheet } from './ContactFormSheet'
import { CONTACT_FIELD_LABELS, CONTACT_KINDS, type ContactKind } from './kinds'

export function ContactDetailPage({ kind }: { kind: ContactKind }) {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const data = useOrgData()
  const today = useToday()
  const navigate = useNavigate()
  const meta = CONTACT_KINDS[kind]
  const [editing, setEditing] = useState(false)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const canEdit = can.editRecords(org.role)

  const contact = (kind === 'clients' ? data.clients : data.vendors).find((c) => c.id === id)
  const back = { to: `/o/${org.id}/${kind}`, label: meta.plural }

  if (data.loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
  if (!contact) {
    return (
      <>
        <PageHeader title={`${meta.singular[0].toUpperCase()}${meta.singular.slice(1)} not found`} back={back} />
        <EmptyState icon={SearchX} title="This record doesn't exist" description="It may have been removed, or the link is wrong." />
      </>
    )
  }

  const projects = kind === 'clients' ? data.projects.filter((p) => p.clientId === contact.id) : []
  const liveProjects = projects.filter((p) => !p.archived)
  const clientInvoices = kind === 'clients' ? data.invoices.filter((i) => i.clientId === contact.id) : []
  const rec = summarizeReceivables(clientInvoices, org.baseCurrency, today)

  return (
    <div>
      <PageHeader
        title={contact.name}
        back={back}
        badges={contact.archived ? <ArchivedBadge /> : null}
        description={contact.contactName || undefined}
        actions={
          canEdit ? (
            <>
              <Button variant="secondary" onClick={() => setConfirmArchive(true)}>
                {contact.archived ? <ArchiveRestore /> : <Archive />}
                {contact.archived ? 'Restore' : 'Archive'}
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
          {kind === 'clients' ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard
                  label="Contract value"
                  value={<Money amount={sumInBase(liveProjects, (p) => p.contractValue, org.baseCurrency)} currency={org.baseCurrency} />}
                  hint={`${liveProjects.length} project${liveProjects.length === 1 ? '' : 's'}`}
                />
                <StatCard label="Invoiced" value={<Money amount={rec.invoiced} currency={org.baseCurrency} />} />
                <StatCard label="Received" value={<Money amount={rec.received} currency={org.baseCurrency} />} />
                <StatCard
                  label="Outstanding"
                  value={<Money amount={rec.outstanding} currency={org.baseCurrency} />}
                  hint={rec.overdue ? <span className="text-negative">{`${rec.overdueCount} overdue`}</span> : undefined}
                />
              </div>
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Projects</h2>
                  {canEdit && !contact.archived ? (
                    <Button variant="link" size="sm" asChild>
                      <Link to={`/o/${org.id}/projects?new=1&client=${contact.id}`}>New project</Link>
                    </Button>
                  ) : null}
                </div>
                <DataTable
                  rows={projects}
                  initialSort={{ id: 'name' }}
                  onRowClick={(p) => navigate(`/o/${org.id}/projects/${p.id}`)}
                  empty={
                    <EmptyState icon={FolderKanban} title="No projects yet" description={`Projects for ${contact.name} will appear here.`} />
                  }
                  columns={[
                    {
                      id: 'name',
                      header: 'Project',
                      sortValue: (p) => p.name.toLowerCase(),
                      cell: (p) => (
                        <span className="flex items-center gap-2 font-medium">
                          {p.name} {p.archived ? <ArchivedBadge /> : null}
                        </span>
                      ),
                    },
                    { id: 'status', header: 'Status', cell: (p) => <ProjectStatusBadge status={p.status} /> },
                    {
                      id: 'start',
                      header: 'Start',
                      hideBelow: 'md',
                      sortValue: (p) => p.startDate,
                      cell: (p) => <span className="text-muted-foreground">{formatIsoDate(p.startDate)}</span>,
                    },
                    {
                      id: 'value',
                      header: 'Contract value',
                      align: 'right',
                      sortValue: (p) => p.contractValue * p.fxRateToBase,
                      cell: (p) => <Money amount={p.contractValue} currency={p.currency} />,
                    },
                  ]}
                />
              </section>
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Invoices</h2>
                  {canEdit && !contact.archived ? (
                    <Button variant="secondary" size="sm" asChild>
                      <Link to={`/o/${org.id}/receivables/new?client=${contact.id}`}>
                        <Plus />
                        New invoice
                      </Link>
                    </Button>
                  ) : null}
                </div>
                <InvoicesTable
                  invoices={clientInvoices}
                  showClient={false}
                  empty={<EmptyState icon={FileText} title="No invoices yet" description={`Invoices for ${contact.name} will appear here.`} />}
                />
              </section>
            </>
          ) : (
            <Card className="px-5 py-8 text-center text-sm text-muted-foreground">
              Bills, expenses and payments for this vendor will appear here once payables tracking is added.
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <InfoList
            title="Details"
            items={[
              { label: 'Email', value: contact.email ? <a className="text-primary hover:underline" href={`mailto:${contact.email}`}>{contact.email}</a> : '' },
              { label: 'Phone', value: contact.phone },
              { label: 'Address', value: contact.address },
              { label: 'Tax ID', value: contact.taxId },
              { label: 'Currency', value: contact.currency },
              { label: 'Notes', value: contact.notes },
            ]}
          />
          <ActivityFeed orgId={org.id} entity={kind} entityId={contact.id} fields={CONTACT_FIELD_LABELS} />
        </div>
      </div>

      <ContactFormSheet kind={kind} open={editing} onOpenChange={setEditing} existing={contact} />
      <ConfirmDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title={contact.archived ? `Restore ${contact.name}?` : `Archive ${contact.name}?`}
        description={
          contact.archived
            ? `It will appear in your active ${meta.plural.toLowerCase()} again.`
            : `It will be hidden from lists and pickers. Existing records stay linked, and you can restore it any time.`
        }
        confirmLabel={contact.archived ? 'Restore' : 'Archive'}
        onConfirm={async () => {
          try {
            await setArchived({ orgId: org.id, user, entity: kind, id: contact.id, archived: !contact.archived })
            toast.success(contact.archived ? 'Restored' : 'Archived')
          } catch (err) {
            toast.error(friendlyError(err))
          }
        }}
      />
    </div>
  )
}
