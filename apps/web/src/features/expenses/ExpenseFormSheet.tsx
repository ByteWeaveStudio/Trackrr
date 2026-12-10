import { zodResolver } from '@hookform/resolvers/zod'
import {
  currencyName,
  emptyExpenseForm,
  expenseToFormValues,
  makeExpenseFormSchema,
  type Expense,
  type ExpenseFields,
  type ExpenseFormInput,
  type WithId,
} from '@trackrr/core'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Field } from '@/components/ui/field'
import { AffixInput, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { saveExpense, voidExpense } from '@/lib/expenses'
import { currencyOptions } from '@/lib/format'
import { fxHint, useFxPrefill } from '@/lib/useFxPrefill'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'
import { CategorySelect } from './CategorySelect'

export function ExpenseFormSheet({
  open,
  onOpenChange,
  existing,
  defaults,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** A direct expense to edit, or null to record a new one. */
  existing: WithId<Expense> | null
  /** Prefills for a new expense (e.g. from a project or vendor page). */
  defaults?: { projectId?: string; vendorId?: string }
}) {
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const { projects, vendors } = useOrgData()
  const schema = useMemo(() => makeExpenseFormSchema(org.baseCurrency), [org.baseCurrency])
  const [confirmVoid, setConfirmVoid] = useState(false)

  const initialValues = (): ExpenseFormInput => {
    if (existing) return expenseToFormValues(existing)
    const vendor = vendors.find((v) => v.id === defaults?.vendorId)
    const project = projects.find((p) => p.id === defaults?.projectId)
    return {
      ...emptyExpenseForm(vendor?.currency ?? project?.currency ?? org.baseCurrency, today),
      projectId: project?.id ?? '',
      vendorId: vendor?.id ?? '',
    }
  }

  const { register, handleSubmit, reset, watch, setValue, formState } = useForm<ExpenseFormInput, unknown, ExpenseFields>({
    resolver: zodResolver(schema),
    defaultValues: initialValues(),
  })
  const { errors, isSubmitting } = formState

  useEffect(() => {
    if (open) reset(initialValues())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id])

  const currency = watch('currency')
  const foreign = currency !== org.baseCurrency
  const fxState = useFxPrefill({
    active: open,
    currency,
    baseCurrency: org.baseCurrency,
    skip: !!existing && currency === existing.currency,
    setRate: (rate, valid) => setValue('fxRate', rate, { shouldValidate: valid }),
  })

  const selectableProjects = projects.filter((p) => !p.archived || p.id === existing?.projectId)
  const selectableVendors = vendors.filter((v) => !v.archived || v.id === existing?.vendorId)

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? 'Edit expense' : 'Record expense'}
      description={existing ? existing.description : 'A cost you paid directly. For vendor invoices you pay later, add a bill instead.'}
      footer={
        <>
          {existing ? (
            <Button variant="ghost" className="mr-auto text-destructive" onClick={() => setConfirmVoid(true)}>
              Void
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="expense-form" loading={isSubmitting}>
            {existing ? 'Save changes' : 'Record expense'}
          </Button>
        </>
      }
    >
      <form
        id="expense-form"
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          try {
            await saveExpense(org.id, user, values, existing)
            toast.success(existing ? 'Changes saved' : 'Expense recorded')
            onOpenChange(false)
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <Field id="description" label="Description" error={errors.description?.message}>
          <Input id="description" placeholder="Flight to client workshop" aria-invalid={!!errors.description} {...register('description')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="amount" label="Amount" error={errors.amount?.message}>
            <AffixInput id="amount" prefix={currency} inputMode="decimal" placeholder="0.00" aria-invalid={!!errors.amount} {...register('amount')} />
          </Field>
          <Field id="date" label="Date" error={errors.date?.message}>
            <Input id="date" type="date" aria-invalid={!!errors.date} {...register('date')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="currency" label="Currency" error={errors.currency?.message}>
            <NativeSelect id="currency" {...register('currency')}>
              {currencyOptions(org.baseCurrency, existing?.currency).map((c) => (
                <option key={c} value={c}>
                  {c} — {currencyName(c)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {foreign ? (
            <Field id="fxRate" label={`Rate: 1 ${currency} = ? ${org.baseCurrency}`} error={errors.fxRate?.message} hint={fxHint(fxState)}>
              <Input id="fxRate" inputMode="decimal" className="tabular" aria-invalid={!!errors.fxRate} {...register('fxRate')} />
            </Field>
          ) : null}
        </div>

        <Field
          id="category"
          label="Category"
          error={errors.category?.message}
          hint={
            <>
              Manage the list in{' '}
              <Link to={`/o/${org.id}/settings`} className="text-primary hover:underline">
                Settings
              </Link>
              .
            </>
          }
        >
          <CategorySelect id="category" current={existing?.category} aria-invalid={!!errors.category} {...register('category')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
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
          <Field id="vendorId" label="Vendor">
            <NativeSelect id="vendorId" {...register('vendorId')}>
              <option value="">None</option>
              {selectableVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.archived ? ' (archived)' : ''}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <Field id="receiptUrl" label="Receipt link" error={errors.receiptUrl?.message} hint="A shareable link from Google Drive, Dropbox, OneDrive…">
          <Input id="receiptUrl" type="url" placeholder="https://" aria-invalid={!!errors.receiptUrl} {...register('receiptUrl')} />
        </Field>

        <Field id="notes" label="Notes" error={errors.notes?.message}>
          <Textarea id="notes" rows={3} {...register('notes')} />
        </Field>
      </form>
      {existing ? (
        <ConfirmDialog
          open={confirmVoid}
          onOpenChange={setConfirmVoid}
          title="Void this expense?"
          description="It stays on record (with its history) but no longer counts towards costs. This can't be undone."
          confirmLabel="Void expense"
          destructive
          onConfirm={async () => {
            try {
              await voidExpense(org.id, user, existing.id)
              toast.success('Expense voided')
              onOpenChange(false)
            } catch (err) {
              toast.error(friendlyError(err))
            }
          }}
        />
      ) : null}
    </Sheet>
  )
}
