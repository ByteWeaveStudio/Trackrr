import { can, computeFinancials, formatMoney, lastMonths, monthlyTrend, toBase, type Expense, type WithId } from '@trackrr/core'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { Archive, ArchiveRestore, FileText, Pencil, Plus, Receipt, SearchX } from 'lucide-react'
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
import { TrendChart } from '@/components/TrendChart'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { dateRange } from '@/lib/format'
import { setArchived } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { ExpenseFormSheet } from '@/features/expenses/ExpenseFormSheet'
import { ExpensesTable } from '@/features/expenses/ExpensesTable'
import { InvoicesTable } from '@/features/invoices/InvoicesTable'
import { BillsTable } from '@/features/payables/BillsTable'
import { projectFieldLabels } from './fields'
import { ProjectFormSheet } from './ProjectFormSheet'

export function ProjectDetailPage() {
  const { id = '' } = useParams()
  const org = useOrg()
  const user = useUser()
  const { projects, clients, invoices, bills, expenses, payments, loading } = useOrgData()
  const today = useToday()
  const [editing, setEditing] = useState(false)
  const [expenseSheet, setExpenseSheet] = useState<{ existing: WithId<Expense> | null } | null>(null)
  const [confirmArchive, setConfirmArchive] = useState(false)
  const canEdit = can.editRecords(org.role)

  const project = projects.find((p) => p.id === id)
  const projectInvoices = useMemo(() => invoices.filter((i) => i.projectId === id), [invoices, id])
  const projectBills = useMemo(() => bills.filter((b) => b.projectId === id), [bills, id])
  const projectExpenses = useMemo(() => expenses.filter((e) => e.projectId === id && !e.voided), [expenses, id])
  const fin = useMemo(
    () => computeFinancials({ invoices: projectInvoices, expenses: projectExpenses, bills: projectBills }, org.baseCurrency, today),
    [projectInvoices, projectExpenses, projectBills, org.baseCurrency, today],
  )
  const trend = useMemo(() => {
    const parents = new Set([...projectInvoices.map((i) => i.id), ...projectBills.map((b) => b.id)])
    const projectPayments = payments.filter((p) => parents.has(p.invoiceId ?? p.billId ?? ''))
    const records = { invoices: projectInvoices, expenses: projectExpenses, bills: projectBills, payments: projectPayments }
    return monthlyTrend(records, org.baseCurrency, lastMonths(today, 12))
  }, [projectInvoices, projectExpenses, projectBills, payments, org.baseCurrency, today])
  const hasActivity = projectInvoices.length > 0 || projectExpenses.length > 0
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
  const budgetBase = project.budget == null ? null : toBase(project.budget, project.currency, org.baseCurrency, project.fxRateToBase)
  const budgetUsed = budgetBase ? Math.round((fin.costs / budgetBase) * 100) : null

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
            <h2 className="mb-3 text-sm font-semibold">Financials <span className="font-normal text-muted-foreground">in {org.baseCurrency}</span></h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="Invoiced"
                value={<Money amount={fin.invoiced} currency={org.baseCurrency} />}
                hint={contractBase > 0 ? `${Math.round((fin.invoiced / contractBase) * 100)}% of contract` : undefined}
              />
              <StatCard
                label="Received"
                value={<Money amount={fin.received} currency={org.baseCurrency} />}
                hint={
                  fin.receivable ? (
                    <span className={fin.overdueReceivable ? 'text-negative' : undefined}>
                      {formatMoney(fin.receivable, org.baseCurrency)} outstanding{fin.overdueReceivable ? ', some overdue' : ''}
                    </span>
                  ) : undefined
                }
              />
              <StatCard
                label="Costs"
                value={<Money amount={fin.costs} currency={org.baseCurrency} />}
                hint={
                  budgetUsed != null ? (
                    <span className={budgetUsed > 100 ? 'text-negative' : undefined}>{budgetUsed}% of budget</span>
                  ) : fin.payable ? (
                    `${formatMoney(fin.payable, org.baseCurrency)} still to pay`
                  ) : undefined
                }
              />
              <StatCard
                label="Profit"
                value={<Money amount={fin.profit} currency={org.baseCurrency} className={fin.profit < 0 ? 'text-negative' : ''} />}
                hint={fin.margin != null ? `${Math.round(fin.margin * 100)}% margin · cash ${formatMoney(fin.cashProfit, org.baseCurrency)}` : 'Invoiced minus costs'}
              />
            </div>
          </section>

          {hasActivity ? (
            <Card className="p-5">
              <TrendChart data={trend} currency={org.baseCurrency} />
            </Card>
          ) : null}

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

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Bills</h2>
              {canEdit ? (
                <Button variant="secondary" size="sm" asChild>
                  <Link to={`/o/${org.id}/payables?new=1&project=${project.id}`}>
                    <Plus />
                    Add bill
                  </Link>
                </Button>
              ) : null}
            </div>
            <BillsTable
              bills={projectBills}
              empty={<EmptyState icon={FileText} title="No bills yet" description="Vendor and contractor bills for this project will appear here." />}
            />
          </section>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Expenses</h2>
              {canEdit ? (
                <Button variant="secondary" size="sm" onClick={() => setExpenseSheet({ existing: null })}>
                  <Plus />
                  Record expense
                </Button>
              ) : null}
            </div>
            <ExpensesTable
              expenses={projectExpenses}
              showProject={false}
              onEdit={canEdit ? (e) => setExpenseSheet({ existing: e }) : undefined}
              empty={
                <EmptyState icon={Receipt} title="No expenses yet" description="Costs for this project, including bills, will appear here." />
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
      <ExpenseFormSheet
        open={!!expenseSheet}
        onOpenChange={(o) => !o && setExpenseSheet(null)}
        existing={expenseSheet?.existing ?? null}
        defaults={{ projectId: project.id }}
      />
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
