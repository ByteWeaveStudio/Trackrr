import { zodResolver } from '@hookform/resolvers/zod'
import { createUserWithEmailAndPassword, sendEmailVerification, updateProfile } from 'firebase/auth'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { auth } from '@/lib/firebase'
import { friendlyError } from '@/lib/utils'
import { AuthLayout, OrDivider } from './AuthLayout'
import { GoogleButton } from './GoogleButton'

const schema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80),
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters'),
})

export function SignUpPage() {
  const location = useLocation()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(schema) })
  const { errors, isSubmitting } = formState

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Track revenue, costs and profit for every project."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/signin" state={location.state} className="font-medium text-primary hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <GoogleButton onError={setFormError} />
      <OrDivider />
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async ({ name, email, password }) => {
          setFormError(null)
          try {
            const cred = await createUserWithEmailAndPassword(auth, email, password)
            await updateProfile(cred.user, { displayName: name })
            // Force a fresh ID token so the name claim reaches Cloud Functions.
            await cred.user.getIdToken(true)
            void sendEmailVerification(cred.user).catch(() => {})
          } catch (err) {
            setFormError(friendlyError(err))
          }
        })}
      >
        <Field id="name" label="Your name" error={errors.name?.message}>
          <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...register('name')} />
        </Field>
        <Field id="email" label="Work email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field id="password" label="Password" error={errors.password?.message} hint="At least 8 characters.">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
        </Field>
        {formError ? (
          <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  )
}
