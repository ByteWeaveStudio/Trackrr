import { zodResolver } from '@hookform/resolvers/zod'
import { signInWithEmailAndPassword } from 'firebase/auth'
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
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

export function SignInPage() {
  const location = useLocation()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, formState } = useForm({ resolver: zodResolver(schema) })
  const { errors, isSubmitting } = formState

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back to Trackrr."
      footer={
        <>
          New here?{' '}
          <Link to="/signup" state={location.state} className="font-medium text-primary hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <GoogleButton onError={setFormError} />
      <OrDivider />
      <form
        noValidate
        className="space-y-4"
        onSubmit={handleSubmit(async ({ email, password }) => {
          setFormError(null)
          try {
            await signInWithEmailAndPassword(auth, email, password)
          } catch (err) {
            setFormError(friendlyError(err))
          }
        })}
      >
        <Field id="email" label="Email" error={errors.email?.message}>
          <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
        </Field>
        <Field id="password" label="Password" error={errors.password?.message}>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
            {...register('password')}
          />
        </Field>
        <div className="-mt-1 text-right">
          <Link to="/reset-password" className="text-xs text-muted-foreground hover:text-foreground">
            Forgot password?
          </Link>
        </div>
        {formError ? (
          <p role="alert" className="rounded-md bg-destructive-soft px-3 py-2 text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
    </AuthLayout>
  )
}
