import { zodResolver } from '@hookform/resolvers/zod'
import {
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  currencyName,
  emptyProjectForm,
  makeProjectFormSchema,
  projectToFormValues,
  type Project,
  type ProjectFields,
  type ProjectFormInput,
  type WithId,
} from '@trackrr/core'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { AffixInput, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { currencyOptions } from '@/lib/format'
import { fetchFxRate } from '@/lib/fx'
import { saveAudited } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrgData } from '@/org/OrgDataProvider'
import { useOrg } from '@/org/OrgProvider'
import { PROJECT_AUDIT_FIELDS } from './fields'

export function ProjectFormSheet({
  open,
  onOpenChange,
  existing,
  defaultClientId,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  existing: WithId<Project> | null
  defaultClientId?: string
  onSaved?: (id: string) => void
}) {
  const org = useOrg()
  const user = useUser()
  const { clients } = useOrgData()
  const schema = useMemo(() => makeProjectFormSchema(org.baseCurrency), [org.baseCurrency])
  const [fxState, setFxState] = useState<'idle' | 'loading' | 'unavailable'>('idle')

  const initialValues = (): ProjectFormInput => {
    if (existing) return projectToFormValues(existing)
    const client = clients.find((c) => c.id === defaultClientId)
    return { ...emptyProjectForm(client?.currency ?? org.baseCurrency), clientId: client?.id ?? '' }
  }

  const { register, handleSubmit, reset, watch, setValue, getFieldState, formState } = useForm<
    ProjectFormInput,
    unknown,
    ProjectFields
  >({ resolver: zodResolver(schema), defaultValues: initialValues() })
  const { errors, isSubmitting } = formState

  useEffect(() => {
    if (open) {
      reset(initialValues())
      setFxState('idle')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id])

  const currency = watch('currency')
  const clientId = watch('clientId')
  const foreign = currency !== org.baseCurrency

  // New project: follow the chosen client's default currency until the user picks one.
  useEffect(() => {
    if (existing || getFieldState('currency').isDirty) return
    const client = clients.find((c) => c.id === clientId)
    if (client) setValue('currency', client.currency)
  }, [clientId, clients, existing, getFieldState, setValue])

  // Prefill the exchange rate whenever the currency changes (user can override).
  useEffect(() => {
    if (!open || !foreign) return
    if (existing && currency === existing.currency) return
    let cancelled = false
    setFxState('loading')
    void fetchFxRate(currency, org.baseCurrency).then((rate) => {
      if (cancelled) return
      if (rate === null) {
        setFxState('unavailable')
        setValue('fxRate', '')
      } else {
        setFxState('idle')
        setValue('fxRate', String(Math.round(rate * 1e6) / 1e6), { shouldValidate: true })
      }
    })
    return () => {
      cancelled = true
    }
  }, [open, currency, foreign, existing, org.baseCurrency, setValue])

  const selectableClients = clients.filter((c) => !c.archived || c.id === existing?.clientId)

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? 'Edit project' : 'New project'}
      description={existing ? existing.name : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="project-form" loading={isSubmitting}>
            {existing ? 'Save changes' : 'Create project'}
          </Button>
        </>
      }
    >
      <form
        id="project-form"
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          try {
            const id = await saveAudited<Project>({
              orgId: org.id,
              user,
              entity: 'projects',
              id: existing?.id ?? null,
              data: values,
              before: existing,
              auditFields: PROJECT_AUDIT_FIELDS,
            })
            toast.success(existing ? 'Changes saved' : `${values.name} created`)
            onOpenChange(false)
            onSaved?.(id)
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <Field id="name" label="Project name" error={errors.name?.message}>
          <Input id="name" placeholder="Website redesign" aria-invalid={!!errors.name} {...register('name')} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="clientId" label="Client" error={errors.clientId?.message} hint={clients.length ? undefined : 'Add clients first to link them.'}>
            <NativeSelect id="clientId" {...register('clientId')}>
              <option value="">No client (internal)</option>
              {selectableClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.archived ? ' (archived)' : ''}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="status" label="Status" error={errors.status?.message}>
            <NativeSelect id="status" {...register('status')}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROJECT_STATUS_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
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
            <Field
              id="fxRate"
              label={`Rate: 1 ${currency} = ? ${org.baseCurrency}`}
              error={errors.fxRate?.message}
              hint={
                fxState === 'loading'
                  ? 'Fetching today’s rate…'
                  : fxState === 'unavailable'
                    ? 'No published rate for this pair; enter it manually.'
                    : 'Prefilled with today’s ECB rate. Edit if needed.'
              }
            >
              <Input id="fxRate" inputMode="decimal" aria-invalid={!!errors.fxRate} className="tabular" {...register('fxRate')} />
            </Field>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="contractValue" label="Contract value" error={errors.contractValue?.message} hint="What the client pays in total.">
            <AffixInput
              id="contractValue"
              prefix={currency}
              inputMode="decimal"
              placeholder="0.00"
              aria-invalid={!!errors.contractValue}
              {...register('contractValue')}
            />
          </Field>
          <Field id="budget" label="Estimated budget" error={errors.budget?.message} hint="Expected cost. Optional.">
            <AffixInput id="budget" prefix={currency} inputMode="decimal" placeholder="0.00" aria-invalid={!!errors.budget} {...register('budget')} />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="startDate" label="Start date" error={errors.startDate?.message}>
            <Input id="startDate" type="date" {...register('startDate')} />
          </Field>
          <Field id="endDate" label="End date" error={errors.endDate?.message}>
            <Input id="endDate" type="date" aria-invalid={!!errors.endDate} {...register('endDate')} />
          </Field>
        </div>

        <Field id="description" label="Description" error={errors.description?.message}>
          <Textarea id="description" rows={4} {...register('description')} />
        </Field>
      </form>
    </Sheet>
  )
}
