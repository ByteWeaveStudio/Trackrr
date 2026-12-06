import { zodResolver } from '@hookform/resolvers/zod'
import {
  contactFormSchema,
  contactToFormValues,
  currencyName,
  emptyContactForm,
  type Client,
  type ContactFields,
  type ContactFormInput,
  type WithId,
} from '@trackrr/core'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { currencyOptions } from '@/lib/format'
import { saveAudited } from '@/lib/mutations'
import { friendlyError } from '@/lib/utils'
import { useOrg } from '@/org/OrgProvider'
import { CONTACT_AUDIT_FIELDS, CONTACT_KINDS, type ContactKind } from './kinds'

export function ContactFormSheet({
  kind,
  open,
  onOpenChange,
  existing,
  onSaved,
}: {
  kind: ContactKind
  open: boolean
  onOpenChange: (open: boolean) => void
  existing: WithId<Client> | null
  onSaved?: (id: string) => void
}) {
  const org = useOrg()
  const user = useUser()
  const meta = CONTACT_KINDS[kind]
  const formId = `${kind}-form`

  const { register, handleSubmit, reset, formState } = useForm<ContactFormInput, unknown, ContactFields>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: existing ? contactToFormValues(existing) : emptyContactForm(org.baseCurrency),
  })
  const { errors, isSubmitting } = formState

  useEffect(() => {
    if (open) reset(existing ? contactToFormValues(existing) : emptyContactForm(org.baseCurrency))
  }, [open, existing, org.baseCurrency, reset])

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={existing ? `Edit ${meta.singular}` : `New ${meta.singular}`}
      description={existing ? existing.name : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={isSubmitting}>
            {existing ? 'Save changes' : `Add ${meta.singular}`}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          try {
            const id = await saveAudited<Client>({
              orgId: org.id,
              user,
              entity: kind,
              id: existing?.id ?? null,
              data: values,
              before: existing,
              auditFields: CONTACT_AUDIT_FIELDS,
            })
            toast.success(existing ? 'Changes saved' : `${values.name} added`)
            onOpenChange(false)
            onSaved?.(id)
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <Field id="name" label="Name" error={errors.name?.message}>
          <Input id="name" aria-invalid={!!errors.name} placeholder={kind === 'clients' ? 'Acme Corp' : 'Pixel Contractors'} {...register('name')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="contactName" label="Contact person" error={errors.contactName?.message}>
            <Input id="contactName" autoComplete="off" {...register('contactName')} />
          </Field>
          <Field id="currency" label="Default currency" error={errors.currency?.message}>
            <NativeSelect id="currency" {...register('currency')}>
              {currencyOptions(org.baseCurrency, existing?.currency).map((c) => (
                <option key={c} value={c}>
                  {c} — {currencyName(c)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="email" label="Email" error={errors.email?.message}>
            <Input id="email" type="email" autoComplete="off" aria-invalid={!!errors.email} {...register('email')} />
          </Field>
          <Field id="phone" label="Phone" error={errors.phone?.message}>
            <Input id="phone" type="tel" autoComplete="off" {...register('phone')} />
          </Field>
        </div>
        <Field id="address" label="Address" error={errors.address?.message}>
          <Textarea id="address" rows={3} {...register('address')} />
        </Field>
        <Field id="taxId" label="Tax ID" hint="GSTIN, VAT number, EIN…" error={errors.taxId?.message}>
          <Input id="taxId" {...register('taxId')} />
        </Field>
        <Field id="notes" label="Notes" error={errors.notes?.message}>
          <Textarea id="notes" rows={3} {...register('notes')} />
        </Field>
      </form>
    </Sheet>
  )
}
