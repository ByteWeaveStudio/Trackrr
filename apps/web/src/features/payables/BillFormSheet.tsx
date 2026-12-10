import { zodResolver } from '@hookform/resolvers/zod'
import {
  addDays,
  billToFormValues,
  currencyName,
  emptyBillForm,
  makeBillFormSchema,
  type Bill,
  type BillContent,
  type BillFormInput,
  type WithId,
} from '@trackrr/core'
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { AffixInput, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { CategorySelect } from '@/features/expenses/CategorySelect'
import { currencyOptions } from '@/lib/format'
import { saveBill } from '@/lib/payables'
import { fxHint, useFxPrefill } from '@/lib/useFxPrefill'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

const TERMS = [
  { label: 'On receipt', days: 0 },
  { label: '15 days', days: 15 },
  { label: '30 days', days: 30 },
  { label: '45 days', days: 45 },
]

export function BillFormSheet({
  open,
  onOpenChange,
  existing,
  defaults,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  existing: WithId<Bill> | null
  defaults?: { projectId?: string; vendorId?: string }
  onSaved?: (id: string) => void
}) {
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const { vendors, projects } = useOrgData()
  const paid = existing?.amountPaid ?? 0
  const schema = useMemo(() => makeBillFormSchema(org.baseCurrency, paid), [org.baseCurrency, paid])

  const initialValues = (): BillFormInput => {
    if (existing) return billToFormValues(existing)
    const vendor = vendors.find((v) => v.id === defaults?.vendorId)
    return {
      ...emptyBillForm(vendor?.currency ?? org.baseCurrency, today),
      vendorId: vendor?.id ?? '',
      projectId: defaults?.projectId ?? '',
    }
  }

  const { register, handleSubmit, reset, watch, setValue, getFieldState, formState } = useForm<BillFormInput, unknown, BillContent>({
    resolver: zodResolver(schema),
    defaultValues: initialValues(),
  })
  const { errors, isSubmitting } = formState

  useEffect(() => {
    if (open) reset(initialValues())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id])

  const currency = watch('currency')
  const vendorId = watch('vendorId')
  const issueDate = watch('issueDate')
  const foreign = currency !== org.baseCurrency
  const currencyLocked = paid > 0

  // New bill: follow the vendor's default currency until the user picks one.
  useEffect(() => {
    if (existing || getFieldState('currency').isDirty) return
    const vendor = vendors.find((v) => v.id === vendorId)
    if (vendor) setValue('currency', vendor.currency)
  }, [vendorId, vendors, existing, getFieldState, setValue])

  const fxState = useFxPrefill({
    active: open,
    currency,
    baseCurrency: org.baseCurrency,
    skip: !!existing && currency === existing.currency,
    setRate: (rate, valid) => setValue('fxRate', rate, { shouldValidate: valid }),
  })

  const selectableVendors = vendors.filter((v) => !v.archived || v.id === existing?.vendorId)
  const selectableProjects = projects.filter((p) => !p.archived || p.id === existing?.projectId)

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? 'Edit bill' : 'Add bill'}
      description={existing ? existing.description : 'A vendor invoice you need to pay. Its cost is booked as an expense automatically.'}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="bill-form" loading={isSubmitting}>
            {existing ? 'Save changes' : 'Add bill'}
          </Button>
        </>
      }
    >
      <form
        id="bill-form"
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          try {
            const id = await saveBill(org.id, user, values, existing)
            toast.success(existing ? 'Changes saved' : 'Bill added')
            onOpenChange(false)
            onSaved?.(id)
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            id="vendorId"
            label="Vendor"
            error={errors.vendorId?.message}
            hint={
              vendors.length ? undefined : (
                <>
                  <Link to={`/o/${org.id}/vendors?new=1`} className="text-primary hover:underline">
                    Add a vendor
                  </Link>{' '}
                  first.
                </>
              )
            }
          >
            <NativeSelect id="vendorId" aria-invalid={!!errors.vendorId} {...register('vendorId')}>
              <option value="">Choose…</option>
              {selectableVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.archived ? ' (archived)' : ''}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="reference" label="Vendor's invoice no." error={errors.reference?.message}>
            <Input id="reference" placeholder="e.g. INV-2041" {...register('reference')} />
          </Field>
        </div>

        <Field id="description" label="Description" error={errors.description?.message}>
          <Input id="description" placeholder="Illustrations for website, phase 1" aria-invalid={!!errors.description} {...register('description')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="category" label="Category" error={errors.category?.message}>
            <CategorySelect id="category" current={existing?.category} aria-invalid={!!errors.category} {...register('category')} />
          </Field>
          <Field id="projectId" label="Project" hint="Leave empty for overheads.">
            <NativeSelect id="projectId" {...register('projectId')}>
              <option value="">No project (overhead)</option>
              {selectableProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.archived ? ' (archived)' : ''}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="total" label="Amount due" error={errors.total?.message} hint={paid > 0 ? 'Can’t be less than what’s already been paid.' : 'Total including tax.'}>
            <AffixInput id="total" prefix={currency} inputMode="decimal" placeholder="0.00" aria-invalid={!!errors.total} {...register('total')} />
          </Field>
          <Field id="currency" label="Currency" error={errors.currency?.message} hint={currencyLocked ? 'Fixed once a payment is recorded.' : undefined}>
            {currencyLocked ? (
              // not registered: RHF drops disabled inputs, and the stored value must be kept
              <Input id="currency" readOnly value={`${currency} — ${currencyName(currency)}`} className="bg-muted" />
            ) : (
              <NativeSelect id="currency" {...register('currency')}>
                {currencyOptions(org.baseCurrency, existing?.currency).map((c) => (
                  <option key={c} value={c}>
                    {c} — {currencyName(c)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
        {foreign ? (
          <Field id="fxRate" label={`Rate: 1 ${currency} = ? ${org.baseCurrency}`} error={errors.fxRate?.message} hint={fxHint(fxState)}>
            <Input id="fxRate" inputMode="decimal" className="tabular" aria-invalid={!!errors.fxRate} {...register('fxRate')} />
          </Field>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="issueDate" label="Bill date" error={errors.issueDate?.message}>
            <Input id="issueDate" type="date" aria-invalid={!!errors.issueDate} {...register('issueDate')} />
          </Field>
          <Field id="dueDate" label="Due date" error={errors.dueDate?.message}>
            <Input id="dueDate" type="date" aria-invalid={!!errors.dueDate} {...register('dueDate')} />
          </Field>
        </div>
        <div className="-mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Terms:</span>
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

        <Field id="attachmentUrl" label="Link to the bill" error={errors.attachmentUrl?.message} hint="A shareable link from Google Drive, Dropbox, OneDrive…">
          <Input id="attachmentUrl" type="url" placeholder="https://" aria-invalid={!!errors.attachmentUrl} {...register('attachmentUrl')} />
        </Field>

        <Field id="notes" label="Notes" error={errors.notes?.message}>
          <Textarea id="notes" rows={3} {...register('notes')} />
        </Field>
      </form>
    </Sheet>
  )
}
