import { zodResolver } from '@hookform/resolvers/zod'
import { sendPasswordResetEmail } from 'firebase/auth'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { auth } from '@/lib/firebase'
import { AuthLayout } from './AuthLayout'

const schema = z.object({ email: z.email('Enter a valid email') })

export function ResetPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(schema) })

  return (
    <AuthLayout
      title="Reset your password"
      subtitle={sentTo ? undefined : "We'll email you a link to choose a new one."}
      footer={
        <Link to="/signin" className="font-medium text-primary hover:underline">
          Back to sign in
        </Link>
      }
    >
      {sentTo ? (
        <p className="text-sm">
          If an account exists for <span className="font-medium">{sentTo}</span>, a reset link is on its way.
        </p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async ({ email }) => {
            // Same message whether or not the account exists, to avoid leaking accounts.
            await sendPasswordResetEmail(auth, email).catch(() => {})
            setSentTo(email)
          })}
        >
          <Field id="email" label="Email" error={formState.errors.email?.message}>
            <Input id="email" type="email" autoComplete="email" {...register('email')} />
          </Field>
          <Button type="submit" className="w-full" loading={formState.isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
