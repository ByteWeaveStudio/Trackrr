import { zodResolver } from '@hookform/resolvers/zod'
import {
  billingSettingsSchema,
  can,
  categoryNameSchema,
  currencyName,
  orgSettingsSchema,
  type BillingSettingsInput,
  type Member,
  type OrgSettingsInput,
  type WithId,
} from '@trackrr/core'
import { arrayRemove, arrayUnion, collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'
import { Lock, Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { useUser } from '@/auth/AuthProvider'
import { PageHeader } from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input, NativeSelect, Textarea } from '@/components/ui/input'
import { db } from '@/lib/firebase'
import { friendlyError } from '@/lib/utils'
import { useOrg } from '@/org/OrgProvider'

const MONTHS = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, i, 1))),
)

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-border py-8 first:pt-0 last:border-0 lg:grid-cols-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="lg:col-span-2">{children}</div>
    </section>
  )
}

function OrganizationForm({ readOnly }: { readOnly: boolean }) {
  const org = useOrg()
  const user = useUser()
  const timezones = useMemo(() => Intl.supportedValuesOf('timeZone'), [])
  const values = (): OrgSettingsInput => ({
    name: org.name,
    timezone: org.timezone,
    fiscalYearStart: String(org.fiscalYearStart),
    invoicePrefix: org.invoicePrefix,
  })
  const { register, handleSubmit, reset, formState } = useForm<OrgSettingsInput, unknown, ReturnType<typeof orgSettingsSchema.parse>>({
    resolver: zodResolver(orgSettingsSchema),
    defaultValues: values(),
  })
  const { errors, isSubmitting, isDirty } = formState

  // Pick up changes made elsewhere (another admin, another tab) when not editing.
  useEffect(() => {
    if (!isDirty) reset(values())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.name, org.timezone, org.fiscalYearStart, org.invoicePrefix])

  return (
    <Card className="p-5">
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          try {
            await updateDoc(doc(db, 'orgs', org.id), { ...v, updatedAt: serverTimestamp(), updatedBy: user.uid })
            reset({ ...v, fiscalYearStart: String(v.fiscalYearStart) })
            toast.success('Organization updated')
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <fieldset disabled={readOnly} className="space-y-4">
          <Field id="org-name" label="Organization name" error={errors.name?.message}>
            <Input id="org-name" aria-invalid={!!errors.name} {...register('name')} />
          </Field>
          <Field id="base" label="Base currency" hint="Fixed at creation: every stored exchange rate is relative to it.">
            <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-muted/50 px-3 text-sm">
              <Lock className="size-3.5 text-muted-foreground" />
              {org.baseCurrency} — {currencyName(org.baseCurrency)}
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="timezone" label="Timezone" error={errors.timezone?.message} hint="Decides when invoices become overdue.">
              <NativeSelect id="timezone" {...register('timezone')}>
                {timezones.includes(org.timezone) ? null : <option value={org.timezone}>{org.timezone}</option>}
                {timezones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz.replace(/_/g, ' ')}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field id="fiscalYearStart" label="Fiscal year starts in" error={errors.fiscalYearStart?.message}>
              <NativeSelect id="fiscalYearStart" {...register('fiscalYearStart')}>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1)}>
                    {m}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field id="invoicePrefix" label="Invoice number prefix" error={errors.invoicePrefix?.message} hint="e.g. INV- gives INV-0001.">
            <Input id="invoicePrefix" className="max-w-40" {...register('invoicePrefix')} />
          </Field>
        </fieldset>
        {!readOnly ? (
          <div className="flex justify-end">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save
            </Button>
          </div>
        ) : null}
      </form>
    </Card>
  )
}

function BillingForm({ readOnly }: { readOnly: boolean }) {
  const org = useOrg()
  const user = useUser()
  const values = (): BillingSettingsInput => ({
    billingAddress: org.billingAddress ?? '',
    billingEmail: org.billingEmail ?? '',
    billingPhone: org.billingPhone ?? '',
    taxId: org.taxId ?? '',
    paymentInstructions: org.paymentInstructions ?? '',
  })
  const { register, handleSubmit, reset, formState } = useForm<BillingSettingsInput>({
    resolver: zodResolver(billingSettingsSchema),
    defaultValues: values(),
  })
  const { errors, isSubmitting, isDirty } = formState

  useEffect(() => {
    if (!isDirty) reset(values())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.billingAddress, org.billingEmail, org.billingPhone, org.taxId, org.paymentInstructions])

  return (
    <Card className="p-5">
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async (v) => {
          try {
            await updateDoc(doc(db, 'orgs', org.id), { ...v, updatedAt: serverTimestamp(), updatedBy: user.uid })
            reset(v)
            toast.success('Invoice details updated')
          } catch (err) {
            toast.error(friendlyError(err))
          }
        })}
      >
        <fieldset disabled={readOnly} className="space-y-4">
          <Field id="billingAddress" label="Address" error={errors.billingAddress?.message}>
            <Textarea id="billingAddress" rows={3} {...register('billingAddress')} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="billingEmail" label="Email" error={errors.billingEmail?.message}>
              <Input id="billingEmail" type="email" aria-invalid={!!errors.billingEmail} {...register('billingEmail')} />
            </Field>
            <Field id="billingPhone" label="Phone" error={errors.billingPhone?.message}>
              <Input id="billingPhone" type="tel" {...register('billingPhone')} />
            </Field>
          </div>
          <Field id="orgTaxId" label="Tax ID" hint="GSTIN, VAT number, EIN…" error={errors.taxId?.message}>
            <Input id="orgTaxId" className="max-w-xs" {...register('taxId')} />
          </Field>
          <Field
            id="paymentInstructions"
            label="Payment instructions"
            hint="Bank details, UPI ID or payment link, printed on every invoice."
            error={errors.paymentInstructions?.message}
          >
            <Textarea id="paymentInstructions" rows={4} {...register('paymentInstructions')} />
          </Field>
        </fieldset>
        {!readOnly ? (
          <div className="flex justify-end">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save
            </Button>
          </div>
        ) : null}
      </form>
    </Card>
  )
}

function Categories({ readOnly }: { readOnly: boolean }) {
  const org = useOrg()
  const [categories, setCategories] = useState<string[] | null>(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const ref = doc(db, 'orgs', org.id, 'settings', 'categories')

  useEffect(
    () =>
      onSnapshot(
        doc(db, 'orgs', org.id, 'settings', 'categories'),
        (s) => setCategories((s.data()?.expense as string[] | undefined) ?? []),
        () => setCategories([]),
      ),
    [org.id],
  )

  const add = async () => {
    const parsed = categoryNameSchema.safeParse(draft)
    if (!parsed.success) return setError(parsed.error.issues[0].message)
    if (categories?.some((c) => c.toLowerCase() === parsed.data.toLowerCase())) return setError('That category already exists')
    if ((categories?.length ?? 0) >= 100) return setError('You can have up to 100 categories')
    setError(null)
    try {
      await setDoc(ref, { expense: arrayUnion(parsed.data) }, { merge: true })
      setDraft('')
    } catch (err) {
      toast.error(friendlyError(err))
    }
  }

  return (
    <Card className="p-5">
      {categories === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <li key={c} className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-1 pl-3 pr-1.5 text-sm">
              {c}
              {!readOnly ? (
                <button
                  type="button"
                  aria-label={`Remove ${c}`}
                  className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() =>
                    updateDoc(ref, { expense: arrayRemove(c) }).catch((err) => toast.error(friendlyError(err)))
                  }
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </li>
          ))}
          {categories.length === 0 ? <li className="text-sm text-muted-foreground">No categories yet.</li> : null}
        </ul>
      )}
      {!readOnly ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <div className="flex-1">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="New category"
              aria-label="New category"
              aria-invalid={!!error}
            />
            {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
          </div>
          <Button type="submit" variant="secondary">
            <Plus />
            Add
          </Button>
        </form>
      ) : null}
    </Card>
  )
}

function Members() {
  const org = useOrg()
  const user = useUser()
  const [members, setMembers] = useState<WithId<Member>[] | null>(null)

  useEffect(
    () =>
      onSnapshot(
        collection(db, 'orgs', org.id, 'members'),
        (s) => setMembers(s.docs.map((d) => ({ id: d.id, ...(d.data() as Member) }))),
        () => setMembers([]),
      ),
    [org.id],
  )

  return (
    <Card>
      {members === null ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">Loading…</p>
      ) : (
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {m.displayName ?? m.email ?? 'Unnamed'}
                  {m.uid === user.uid ? <span className="font-normal text-muted-foreground"> (you)</span> : null}
                </p>
                {m.displayName && m.email ? <p className="truncate text-xs text-muted-foreground">{m.email}</p> : null}
              </div>
              <Badge tone={m.role === 'owner' ? 'blue' : 'neutral'} className="capitalize">
                {m.role}
              </Badge>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Inviting teammates is coming soon.</p>
    </Card>
  )
}

export function SettingsPage() {
  const org = useOrg()
  const readOnly = !can.manageSettings(org.role)
  return (
    <div className="max-w-5xl">
      <PageHeader
        title="Settings"
        description={readOnly ? 'Only admins can change these settings.' : 'Organization details, categories and team.'}
      />
      <Section title="Organization" description="Name, timezone and numbering used across the app.">
        <OrganizationForm readOnly={readOnly} />
      </Section>
      <Section title="Invoice details" description="Your business details and how clients should pay, printed on invoices.">
        <BillingForm readOnly={readOnly} />
      </Section>
      <Section title="Expense categories" description="Used to group expenses in reports.">
        <Categories readOnly={readOnly} />
      </Section>
      <Section title="Members" description="People who can access this organization.">
        <Members />
      </Section>
    </div>
  )
}
