import { zodResolver } from '@hookform/resolvers/zod'
import { COMMON_CURRENCIES, createOrgInputSchema, currencyName, type CreateOrgInput } from '@trackrr/core'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { AuthLayout } from '@/auth/AuthLayout'
import { useUser } from '@/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, NativeSelect } from '@/components/ui/input'
import { createOrganization } from '@/lib/orgs'
import { friendlyError } from '@/lib/utils'
import { useMemberships } from '@/org/MembershipsProvider'

const REGION_CURRENCY: Record<string, string> = {
  US: 'USD', IN: 'INR', GB: 'GBP', AU: 'AUD', CA: 'CAD', SG: 'SGD', AE: 'AED', JP: 'JPY',
  CH: 'CHF', NZ: 'NZD', ZA: 'ZAR', HK: 'HKD', SE: 'SEK', NO: 'NOK', DK: 'DKK', BR: 'BRL',
  MX: 'MXN', SA: 'SAR', MY: 'MYR', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR',
  IE: 'EUR', PT: 'EUR', BE: 'EUR', AT: 'EUR', FI: 'EUR',
}

function guessCurrency(): string {
  const region = new Intl.Locale(navigator.language).maximize().region ?? ''
  return REGION_CURRENCY[region] ?? 'USD'
}

export function OnboardingPage() {
  const user = useUser()
  const navigate = useNavigate()
  const { orgs } = useMemberships()
  const [formError, setFormError] = useState<string | null>(null)

  const timezones = useMemo(() => Intl.supportedValuesOf('timeZone'), [])
  const { register, handleSubmit, formState } = useForm<CreateOrgInput>({
    resolver: zodResolver(createOrgInputSchema),
    defaultValues: {
      name: '',
      baseCurrency: guessCurrency(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  })
  const { errors, isSubmitting } = formState
  const firstName = user.displayName?.split(' ')[0]

  return (
    <AuthLayout
      title={orgs.length ? 'Create another organization' : `Welcome${firstName ? `, ${firstName}` : ''}`}
      subtitle="Set up the business you'll track projects and finances for. You can invite your team later."
      footer={
        orgs.length ? (
          <Link to="/" className="font-medium text-primary hover:underline">
            Cancel
          </Link>
        ) : null
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (values) => {
          setFormError(null)
          try {
            const orgId = await createOrganization(user, values)
            navigate(`/o/${orgId}/dashboard`, { replace: true })
          } catch (err) {
            setFormError(friendlyError(err))
          }
        })}
      >
        <Field id="name" label="Organization name" error={errors.name?.message}>
          <Input id="name" placeholder="Acme Studio" aria-invalid={!!errors.name} autoFocus {...register('name')} />
        </Field>
        <Field
          id="baseCurrency"
          label="Base currency"
          error={errors.baseCurrency?.message}
          hint="Reports are shown in this currency. It can't be changed later."
        >
          <NativeSelect id="baseCurrency" {...register('baseCurrency')}>
            {COMMON_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c} — {currencyName(c)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field
          id="timezone"
          label="Timezone"
          error={errors.timezone?.message}
          hint="Used to decide when invoices become overdue."
        >
          <NativeSelect id="timezone" {...register('timezone')}>
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz.replace(/_/g, ' ')}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {formError ? (
          <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create organization
        </Button>
      </form>
    </AuthLayout>
  )
}
