import { zodResolver } from '@hookform/resolvers/zod'
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  formatMoney,
  makePaymentFormSchema,
  minorToDecimalString,
  type Invoice,
  type PaymentFormInput,
  type PaymentFormOutput,
  type WithId,
} from '@trackrr/core'
import { useEffect, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { AffixInput, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { Sheet } from '@/components/ui/sheet'
import { recordInvoicePayment } from '@/lib/invoices'
import { friendlyError } from '@/lib/utils'
import { useOrg } from '@/org/OrgProvider'
import { useToday } from '@/org/useToday'

export function PaymentFormSheet({
  invoice,
  open,
  onOpenChange,
}: {
  invoice: WithId<Invoice>
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const org = useOrg()
  const user = useUser()
  const today = useToday()
  const balance = invoice.total - invoice.amountPaid
  const schema = useMemo(() => makePaymentFormSchema(invoice.currency, balance), [invoice.currency, balance])
  const defaults = (): PaymentFormInput => ({
    amount: minorToDecimalString(balance, invoice.currency),
    date: today,
    method: 'bank_transfer',
    reference: '',
    notes: '',
  })
  const { register, handleSubmit, reset, setValue, formState } = useForm<PaymentFormInput, unknown, PaymentFormOutput>({
    resolver: zodResolver(schema),
    defaultValues: defaults(),
  })
  const { errors, isSubmitting } = formState

  useEffect(() => {
    if (open) reset(defaults())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Record payment"
      description={`${invoice.number} · ${formatMoney(balance, invoice.currency)} due`}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="payment-form" loading={isSubmitting}>
            Record payment
          </Button>
        </>
      }
    >
      <form
        id="payment-form"
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          try {
            await recordInvoicePayment(org.id, invoice.id, values, user)
            toast.success(`${formatMoney(values.amount, invoice.currency)} recorded`)
            onOpenChange(false)
          } catch (err) {
            toast.error(err instanceof Error && !('code' in err) ? err.message : friendlyError(err))
          }
        })}
      >
        <Field id="amount" label="Amount received" error={errors.amount?.message}>
          <AffixInput id="amount" prefix={invoice.currency} inputMode="decimal" aria-invalid={!!errors.amount} {...register('amount')} />
        </Field>
        <div className="-mt-2 flex gap-2 text-xs">
          <button type="button" className="text-primary hover:underline" onClick={() => setValue('amount', minorToDecimalString(balance, invoice.currency))}>
            Full balance
          </button>
          <span className="text-muted-foreground">·</span>
          <button
            type="button"
            className="text-primary hover:underline"
            onClick={() => setValue('amount', minorToDecimalString(Math.round(balance / 2), invoice.currency))}
          >
            Half
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="date" label="Date received" error={errors.date?.message}>
            <Input id="date" type="date" max={today} {...register('date')} />
          </Field>
          <Field id="method" label="Method">
            <NativeSelect id="method" {...register('method')}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field id="reference" label="Reference" hint="Transaction ID, cheque number…" error={errors.reference?.message}>
          <Input id="reference" {...register('reference')} />
        </Field>
        <Field id="notes" label="Notes" error={errors.notes?.message}>
          <Textarea id="notes" rows={3} {...register('notes')} />
        </Field>
      </form>
    </Sheet>
  )
}
