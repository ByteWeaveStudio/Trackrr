import { zodResolver } from '@hookform/resolvers/zod'
import {
  addDays,
  can,
  computeInvoiceTotals,
  currencyName,
  emptyInvoiceForm,
  emptyInvoiceLine,
  formatMoney,
  invoiceToFormValues,
  makeInvoiceFormSchema,
  parsePercent,
  parseQuantity,
  parseToMinor,
  type Invoice,
  type InvoiceContent,
  type InvoiceFormInput,
} from '@trackrr/core'
import { Plus, SearchX, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFieldArray, useForm, useWatch, type Control } from 'react-hook-form'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { AffixInput, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { currencyOptions } from '@/lib/format'
import { fetchFxRate } from '@/lib/fx'
import { issueInvoice } from '@/lib/invoices'
import { saveAudited } from '@/lib/mutations'
import { cn, friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

const INVOICE_AUDIT_FIELDS = [
  'clientId', 'projectId', 'currency', 'fxRateToBase', 'issueDate', 'dueDate', 'subtotal', 'discount', 'taxRate', 'total', 'notes',
] as const

const TERMS = [
  { label: 'On receipt', days: 0 },
  { label: '7 days', days: 7 },
  { label: '15 days', days: 15 },
  { label: '30 days', days: 30 },
  { label: '60 days', days: 60 },
]

/** Lenient live totals while typing (invalid lines count as zero). */
function useLiveTotals(control: Control<InvoiceFormInput, unknown, InvoiceContent>) {
  const [lines, discount, taxRate, currency] = useWatch({ control, name: ['lineItems', 'discount', 'taxRate', 'currency'] })
  return useMemo(() => {
    const parsed = (lines ?? []).map((l) => ({
      description: l.description,
      quantity: parseQuantity(l.quantity ?? '') ?? 0,
      unitPrice: Math.max(0, parseToMinor(l.unitPrice ?? '', currency) ?? 0),
    }))
    const d = discount ? Math.max(0, parseToMinor(discount, currency) ?? 0) : 0
    return computeInvoiceTotals(parsed, d, parsePercent(taxRate ?? '') ?? 0)
  }, [lines, discount, taxRate, currency])
}

export function InvoiceEditorPage() {
  const { id } = useParams()
  const org = useOrg()
  const { invoices, loading } = useOrgData()
  if (!can.editRecords(org.role)) return <Navigate to={`/o/${org.id}/receivables`} replace />
  if (!id) return <InvoiceEditor existing={null} />
  if (loading) return <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
  const existing = invoices.find((i) => i.id === id)
  if (!existing || existing.status !== 'draft') {
    return (
      <EmptyState
        icon={SearchX}
        title={existing ? 'Only drafts can be edited' : 'Invoice not found'}
        description={existing ? 'Issued invoices are locked. Void it and create a new one to make changes.' : 'It may have been deleted.'}
        action={
          <Button asChild variant="secondary">
            <Link to={`/o/${org.id}/receivables${existing ? `/${existing.id}` : ''}`}>Back</Link>
          </Button>
        }
      />
    )
  }
  return <InvoiceEditor key={existing.id} existing={existing} />
}

function InvoiceEditor({ existing }: { existing: (Invoice & { id: string }) | null }) {
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { clients, projects } = useOrgData()
  const [fxState, setFxState] = useState<'idle' | 'loading' | 'unavailable'>('idle')
  // ref: read by the submit handler (closure-safe); state: drives the button spinners
  const intent = useRef<'draft' | 'issue'>('draft')
  const [submitting, setSubmitting] = useState<'draft' | 'issue'>('draft')
  const choose = (v: 'draft' | 'issue') => {
    intent.current = v
    setSubmitting(v)
  }
  const schema = useMemo(() => makeInvoiceFormSchema(org.baseCurrency), [org.baseCurrency])

  const defaults = useMemo<InvoiceFormInput>(() => {
    if (existing) return invoiceToFormValues(existing)
    const project = projects.find((p) => p.id === params.get('project'))
    const client = clients.find((c) => c.id === (params.get('client') ?? project?.clientId))
    return {
      ...emptyInvoiceForm(project?.currency ?? client?.currency ?? org.baseCurrency, today),
      clientId: client?.id ?? '',
      projectId: project?.id ?? '',
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const form = useForm<InvoiceFormInput, unknown, InvoiceContent>({ resolver: zodResolver(schema), defaultValues: defaults })
  const { register, control, handleSubmit, setValue, getValues, getFieldState, formState } = form
  const { errors, isSubmitting } = formState
  const lines = useFieldArray({ control, name: 'lineItems' })
  const [clientId, projectId, currency, issueDate] = useWatch({ control, name: ['clientId', 'projectId', 'currency', 'issueDate'] })
  const totals = useLiveTotals(control)
  const foreign = currency !== org.baseCurrency
  const m = (n: number) => formatMoney(n, currency)

  const clientProjects = projects.filter((p) => p.clientId === clientId && (!p.archived || p.id === projectId))
  const selectableClients = clients.filter((c) => !c.archived || c.id === clientId)

  // Client change: drop a project from another client; follow the client's currency on new invoices.
  useEffect(() => {
    const pid = getValues('projectId')
    if (pid && projects.find((p) => p.id === pid)?.clientId !== clientId) setValue('projectId', '')
    if (!existing && !getFieldState('currency').isDirty) {
      const c = clients.find((x) => x.id === clientId)
      if (c) setValue('currency', c.currency)
    }
  }, [clientId, clients, existing, getFieldState, getValues, projects, setValue])

  // Project change: invoice in the project's currency unless the user picked one.
  useEffect(() => {
    const p = projects.find((x) => x.id === projectId)
    if (p && !getFieldState('currency').isDirty) setValue('currency', p.currency)
  }, [projectId, projects, getFieldState, setValue])

  // Exchange-rate prefill whenever the currency changes.
  useEffect(() => {
    if (!foreign) return
    if (existing && currency === existing.currency) return
    let cancelled = false
    setFxState('loading')
    void fetchFxRate(currency, org.baseCurrency).then((rate) => {
      if (cancelled) return
      setFxState(rate === null ? 'unavailable' : 'idle')
      setValue('fxRate', rate === null ? '' : String(Math.round(rate * 1e6) / 1e6), { shouldValidate: rate !== null })
    })
    return () => {
      cancelled = true
    }
  }, [currency, foreign, existing, org.baseCurrency, setValue])

  const onSubmit = handleSubmit(async (values) => {
    try {
      const id = await saveAudited<Invoice>({
        orgId: org.id,
        user,
        entity: 'invoices',
        id: existing?.id ?? null,
        data: values,
        before: existing,
        auditFields: INVOICE_AUDIT_FIELDS,
        archivable: false,
        createDefaults: {
          status: 'draft', number: null, seq: null, amountPaid: 0, paymentEvent: null, issuedAt: null, voidedAt: null,
        },
      })
      if (intent.current === 'issue') {
        const number = await issueInvoice(org.id, id, user)
        toast.success(`Invoice ${number} issued`)
      } else {
        toast.success(existing ? 'Draft saved' : 'Draft created')
      }
      navigate(`/o/${org.id}/receivables/${id}`, { replace: !!existing })
    } catch (err) {
      toast.error(friendlyError(err))
    }
  })

  return (
    <form noValidate onSubmit={onSubmit}>
      <PageHeader
        title={existing ? 'Edit draft invoice' : 'New invoice'}
        back={existing ? { to: `/o/${org.id}/receivables/${existing.id}`, label: 'Invoice' } : { to: `/o/${org.id}/receivables`, label: 'Receivables' }}
        actions={
          <>
            <Button type="submit" variant="secondary" loading={isSubmitting && submitting === 'draft'} disabled={isSubmitting} onClick={() => choose('draft')}>
              Save draft
            </Button>
            <Button type="submit" loading={isSubmitting && submitting === 'issue'} disabled={isSubmitting} onClick={() => choose('issue')}>
              Save and issue
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="clientId" label="Client" error={errors.clientId?.message}
                hint={clients.length ? undefined : <Link className="text-primary hover:underline" to={`/o/${org.id}/clients`}>Add a client first</Link>}>
                <NativeSelect id="clientId" aria-invalid={!!errors.clientId} {...register('clientId')}>
                  <option value="">Choose a client…</option>
                  {selectableClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {c.archived ? ' (archived)' : ''}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field id="projectId" label="Project" hint={clientId && !clientProjects.length ? 'This client has no projects.' : undefined}>
                <NativeSelect id="projectId" disabled={!clientId} {...register('projectId')}>
                  <option value="">No project</option>
                  {clientProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field id="issueDate" label="Issue date" error={errors.issueDate?.message}>
                <Input id="issueDate" type="date" {...register('issueDate')} />
              </Field>
              <Field id="dueDate" label="Due date" error={errors.dueDate?.message}>
                <Input id="dueDate" type="date" aria-invalid={!!errors.dueDate} {...register('dueDate')} />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground">Payment terms:</span>
              {TERMS.map((t) => (
                <button
                  key={t.days}
                  type="button"
                  className="rounded-full border border-border px-2.5 py-1 hover:bg-muted"
                  onClick={() => issueDate && setValue('dueDate', addDays(issueDate, t.days), { shouldValidate: true })}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold">Line items</h2>
            <div className="hidden grid-cols-[1fr_5rem_8rem_7rem_2rem] gap-2 px-0.5 pb-1.5 text-xs font-medium text-muted-foreground sm:grid">
              <span>Description</span>
              <span className="text-right">Qty</span>
              <span className="text-right">Unit price</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            <ol className="space-y-3 sm:space-y-2">
              {lines.fields.map((f, i) => {
                const e = errors.lineItems?.[i]
                return (
                  <li key={f.id} className="grid grid-cols-[1fr_auto] gap-2 rounded-md border border-border p-2.5 sm:grid-cols-[1fr_5rem_8rem_7rem_2rem] sm:border-0 sm:p-0">
                    <div className="col-span-2 sm:col-span-1">
                      <Textarea
                        rows={1}
                        className="min-h-9 resize-y py-1.5"
                        placeholder="Description"
                        aria-label={`Line ${i + 1} description`}
                        aria-invalid={!!e?.description}
                        {...register(`lineItems.${i}.description`)}
                      />
                      {e?.description ? <p className="mt-0.5 text-xs text-destructive">{e.description.message}</p> : null}
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:contents">
                      <Input
                        inputMode="decimal"
                        className="tabular text-right"
                        aria-label={`Line ${i + 1} quantity`}
                        aria-invalid={!!e?.quantity}
                        {...register(`lineItems.${i}.quantity`)}
                      />
                      <Input
                        inputMode="decimal"
                        className="tabular text-right"
                        placeholder="0.00"
                        aria-label={`Line ${i + 1} unit price`}
                        aria-invalid={!!e?.unitPrice}
                        {...register(`lineItems.${i}.unitPrice`)}
                      />
                    </div>
                    <p className="tabular flex h-9 items-center justify-end text-sm">{m(totals.lineItems[i]?.amount ?? 0)}</p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9 text-muted-foreground"
                      aria-label={`Remove line ${i + 1}`}
                      disabled={lines.fields.length === 1}
                      onClick={() => lines.remove(i)}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                )
              })}
            </ol>
            {errors.lineItems?.message || errors.lineItems?.root?.message ? (
              <p className="mt-2 text-xs text-destructive">{errors.lineItems.message ?? errors.lineItems.root?.message}</p>
            ) : null}
            <Button type="button" variant="secondary" size="sm" className="mt-3" disabled={lines.fields.length >= 50} onClick={() => lines.append(emptyInvoiceLine())}>
              <Plus />
              Add line
            </Button>
          </Card>

          <Card className="p-5">
            <Field id="notes" label="Notes" hint="Shown on the invoice: thanks, terms, references." error={errors.notes?.message}>
              <Textarea id="notes" rows={3} {...register('notes')} />
            </Field>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="space-y-4 p-5">
            <Field id="currency" label="Currency" error={errors.currency?.message}>
              <NativeSelect id="currency" {...register('currency')}>
                {currencyOptions(org.baseCurrency, defaults.currency).map((c) => (
                  <option key={c} value={c}>
                    {c} — {currencyName(c)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            {foreign ? (
              <Field
                id="fxRate"
                label={`Rate: 1 ${currency} = ? ${org.baseCurrency}`}
                error={errors.fxRate?.message}
                hint={fxState === 'loading' ? 'Fetching today’s rate…' : fxState === 'unavailable' ? 'No published rate; enter it manually.' : 'Used to report this invoice in ' + org.baseCurrency + '.'}
              >
                <Input id="fxRate" inputMode="decimal" className="tabular" aria-invalid={!!errors.fxRate} {...register('fxRate')} />
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-3">
              <Field id="discount" label="Discount" error={errors.discount?.message}>
                <AffixInput id="discount" prefix={currency} inputMode="decimal" placeholder="0.00" aria-invalid={!!errors.discount} {...register('discount')} />
              </Field>
              <Field id="taxRate" label="Tax %" error={errors.taxRate?.message}>
                <Input id="taxRate" inputMode="decimal" placeholder="0" className="tabular" aria-invalid={!!errors.taxRate} {...register('taxRate')} />
              </Field>
            </div>
          </Card>

          <Card className="p-5">
            <dl className="tabular space-y-2 text-sm">
              <TotalRow label="Subtotal" value={m(totals.subtotal)} />
              {totals.discount ? <TotalRow label="Discount" value={`−${m(totals.discount)}`} /> : null}
              {totals.taxAmount ? <TotalRow label="Tax" value={m(totals.taxAmount)} /> : null}
              <div className="border-t border-border pt-2">
                <TotalRow label="Total" value={m(totals.total)} strong />
              </div>
            </dl>
            <p className="mt-4 text-xs text-muted-foreground">
              Drafts can be edited freely. Issuing assigns the next number and locks the invoice.
            </p>
          </Card>
        </div>
      </div>
    </form>
  )
}

function TotalRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={cn('flex justify-between', strong && 'text-base font-semibold')}>
      <dt className={strong ? '' : 'text-muted-foreground'}>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
