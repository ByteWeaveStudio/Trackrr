import { can, sumInBase, type Client, type WithId } from '@trackrr/core'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { DataTable, type Column } from '@/components/DataTable'
import { EmptyState } from '@/components/EmptyState'
import { Money } from '@/components/Money'
import { PageHeader } from '@/components/PageHeader'
import { FilterTabs, SearchInput, Toolbar } from '@/components/Toolbar'
import { Button } from '@/components/ui/button'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { ContactFormSheet } from './ContactFormSheet'
import { CONTACT_KINDS, type ContactKind } from './kinds'

type Row = WithId<Client> & { projectCount: number; contractTotal: number }

export function ContactsPage({ kind }: { kind: ContactKind }) {
  const org = useOrg()
  const data = useOrgData()
  const navigate = useNavigate()
  const meta = CONTACT_KINDS[kind]
  const [search, setSearch] = useState('')
  const [view, setView] = useState<'active' | 'archived'>('active')
  // "?new=1" opens the form (used from the bill form when no vendor exists yet).
  const [params, setParams] = useSearchParams()
  const creating = params.get('new') === '1'
  const setCreating = (open: boolean) =>
    setParams((p) => {
      if (open) p.set('new', '1')
      else p.delete('new')
      return p
    })
  const canEdit = can.editRecords(org.role)

  const all = kind === 'clients' ? data.clients : data.vendors

  const rows = useMemo<Row[]>(() => {
    const q = search.trim().toLowerCase()
    return all
      .filter((c) => (view === 'archived' ? c.archived : !c.archived))
      .filter((c) => !q || [c.name, c.contactName, c.email].some((f) => f.toLowerCase().includes(q)))
      .map((c) => {
        const projects = kind === 'clients' ? data.projects.filter((p) => p.clientId === c.id && !p.archived) : []
        return {
          ...c,
          projectCount: projects.length,
          contractTotal: sumInBase(projects, (p) => p.contractValue, org.baseCurrency),
        }
      })
  }, [all, data.projects, kind, org.baseCurrency, search, view])

  const archivedCount = all.filter((c) => c.archived).length

  const columns: Column<Row>[] = [
    {
      id: 'name',
      header: 'Name',
      sortValue: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{r.name}</p>
          {r.contactName ? <p className="truncate text-xs text-muted-foreground">{r.contactName}</p> : null}
        </div>
      ),
    },
    {
      id: 'email',
      header: 'Email',
      hideBelow: 'md',
      sortValue: (r) => r.email.toLowerCase() || null,
      cell: (r) => <span className="text-muted-foreground">{r.email || '—'}</span>,
    },
    { id: 'currency', header: 'Currency', hideBelow: 'lg', cell: (r) => <span className="text-muted-foreground">{r.currency}</span> },
    ...(kind === 'clients'
      ? ([
          {
            id: 'projects',
            header: 'Projects',
            align: 'right',
            hideBelow: 'sm',
            sortValue: (r) => r.projectCount,
            cell: (r) => <span className="tabular">{r.projectCount}</span>,
          },
          {
            id: 'contract',
            header: `Contract value (${org.baseCurrency})`,
            align: 'right',
            sortValue: (r) => r.contractTotal,
            cell: (r) => <Money amount={r.contractTotal} currency={org.baseCurrency} muted={!r.contractTotal} />,
          },
        ] satisfies Column<Row>[])
      : []),
  ]

  const isEmptyOrg = !data.loading && all.length === 0

  return (
    <div>
      <PageHeader
        title={meta.plural}
        description={meta.description}
        actions={
          canEdit ? (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              New {meta.singular}
            </Button>
          ) : null
        }
      />

      {isEmptyOrg ? (
        <EmptyState
          icon={meta.icon}
          title={`No ${meta.plural.toLowerCase()} yet`}
          description={meta.emptyHint}
          action={
            canEdit ? (
              <Button onClick={() => setCreating(true)}>
                <Plus />
                Add your first {meta.singular}
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          <Toolbar>
            <FilterTabs
              value={view}
              onChange={setView}
              options={[
                { value: 'active', label: 'Active', count: all.length - archivedCount },
                { value: 'archived', label: 'Archived', count: archivedCount },
              ]}
            />
            <SearchInput value={search} onChange={setSearch} placeholder={`Search ${meta.plural.toLowerCase()}…`} />
          </Toolbar>
          {data.loading ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
          ) : (
            <DataTable
              rows={rows}
              columns={columns}
              initialSort={{ id: 'name' }}
              onRowClick={(r) => navigate(r.id)}
              empty={
                <p className="rounded-lg border border-dashed border-border bg-surface py-10 text-center text-sm text-muted-foreground">
                  {search ? `No ${meta.plural.toLowerCase()} match “${search}”.` : `No ${view} ${meta.plural.toLowerCase()}.`}
                </p>
              }
            />
          )}
        </>
      )}

      <ContactFormSheet
        kind={kind}
        open={creating}
        onOpenChange={setCreating}
        existing={null}
        onSaved={(id) => navigate(id)}
      />
    </div>
  )
}
