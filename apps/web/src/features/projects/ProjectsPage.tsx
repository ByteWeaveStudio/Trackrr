import { can, financialsByProject, PROJECT_STATUS_LABELS, PROJECT_STATUSES, sumInBase, toBase, type ProjectStatus } from '@trackrr/core'
import { FolderKanban, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { ProjectStatusBadge } from '@/components/StatusBadge'
import { FilterTabs, SearchInput, Toolbar } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { dateRange } from '@/lib/format'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { ProjectFormSheet } from './ProjectFormSheet'

type View = 'all' | ProjectStatus | 'archived'

export function ProjectsPage() {
  const org = useOrg()
  const { projects, clients, invoices, expenses, bills, loading } = useOrgData()
  const today = useToday()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [view, setView] = useState<View>('all')
  const canEdit = can.editRecords(org.role)

  // "?new=1&client=<id>" opens the form (used from a client's page).
  const creating = params.get('new') === '1'
  const setCreating = (open: boolean) =>
    setParams((p) => {
      if (open) p.set('new', '1')
      else {
        p.delete('new')
        p.delete('client')
      }
      return p
    })

  const clientName = useMemo(() => new Map(clients.map((c) => [c.id, c.name])), [clients])
  const fin = useMemo(
    () => financialsByProject({ invoices, expenses, bills }, org.baseCurrency, today),
    [invoices, expenses, bills, org.baseCurrency, today],
  )
  const live = projects.filter((p) => !p.archived)

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return projects
      .filter((p) => (view === 'archived' ? p.archived : !p.archived && (view === 'all' || p.status === view)))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.clientId && clientName.get(p.clientId)?.toLowerCase().includes(q)),
      )
  }, [projects, view, search, clientName])

  const total = sumInBase(rows, (p) => p.contractValue, org.baseCurrency)

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Contract value, budget and timeline for each project."
        actions={
          canEdit ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New project
            </Button>
          ) : null
        }
      />

      {!loading && projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Create a project to start tracking its contract value, budget, invoices and costs."
          action={
            canEdit ? (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                Create your first project
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <Toolbar>
            <FilterTabs<View>
              value={view}
              onChange={setView}
              options={[
                { value: 'all', label: 'All', count: live.length },
                ...PROJECT_STATUSES.map((s) => ({
                  value: s,
                  label: PROJECT_STATUS_LABELS[s],
                  count: live.filter((p) => p.status === s).length,
                })),
                { value: 'archived', label: 'Archived', count: projects.length - live.length },
              ]}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Search projects or clients…" />
          </Toolbar>
          {loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <DataTable
              rows={rows}
              initialSort={{ id: 'name' }}
              onRowClick={(p) => navigate(p.id)}
              empty={
                <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                  No projects match.
                </p>
              }
              columns={[
                {
                  id: 'name',
                  header: 'Project',
                  sortValue: (p) => p.name.toLowerCase(),
                  cell: (p) => (
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.clientId ? (clientName.get(p.clientId) ?? 'Unknown client') : 'Internal'}
                      </p>
                    </div>
                  ),
                },
                {
                  id: 'status',
                  header: 'Status',
                  hideBelow: 'sm',
                  sortValue: (p) => PROJECT_STATUSES.indexOf(p.status),
                  cell: (p) => <ProjectStatusBadge status={p.status} />,
                },
                {
                  id: 'dates',
                  header: 'Timeline',
                  hideBelow: 'lg',
                  sortValue: (p) => p.startDate,
                  cell: (p) => <span className="text-muted-foreground">{dateRange(p.startDate, p.endDate)}</span>,
                },
                {
                  id: 'budget',
                  header: 'Budget',
                  align: 'right',
                  hideBelow: 'md',
                  sortValue: (p) => (p.budget == null ? null : toBase(p.budget, p.currency, org.baseCurrency, p.fxRateToBase)),
                  cell: (p) => <Money amount={p.budget} currency={p.currency} muted />,
                },
                {
                  id: 'profit',
                  header: `Profit (${org.baseCurrency})`,
                  align: 'right',
                  hideBelow: 'md',
                  sortValue: (p) => fin.get(p.id)?.profit ?? 0,
                  cell: (p) => {
                    const f = fin.get(p.id)
                    if (!f) return <span className="text-muted-foreground">—</span>
                    return (
                      <div>
                        <Money amount={f.profit} currency={org.baseCurrency} className={f.profit < 0 ? 'text-negative' : ''} />
                        {f.margin != null ? <p className="text-xs text-muted-foreground">{Math.round(f.margin * 100)}% margin</p> : null}
                      </div>
                    )
                  },
                },
                {
                  id: 'value',
                  header: 'Contract value',
                  align: 'right',
                  sortValue: (p) => toBase(p.contractValue, p.currency, org.baseCurrency, p.fxRateToBase),
                  cell: (p) => <Money amount={p.contractValue} currency={p.currency} className="font-medium" />,
                },
              ]}
              footer={
                rows.length > 1 ? (
                  <tr>
                    <td className="px-4 py-2.5 text-xs font-medium text-muted-foreground" colSpan={1}>
                      {rows.length} projects
                    </td>
                    <td className="hidden sm:table-cell" />
                    <td className="hidden lg:table-cell" />
                    <td className="hidden md:table-cell" />
                    <td className="hidden md:table-cell" />
                    <td className="px-4 py-2.5 text-right text-sm font-semibold">
                      <Money amount={total} currency={org.baseCurrency} />
                    </td>
                  </tr>
                ) : null
              }
            />
          )}
        </>
      )}

      <ProjectFormSheet
        open={creating}
        onOpenChange={setCreating}
        existing={null}
        defaultClientId={params.get('client') ?? undefined}
        onSaved={(id) => navigate(`/o/${org.id}/projects/${id}`)}
      />
    </div>
  )
}
