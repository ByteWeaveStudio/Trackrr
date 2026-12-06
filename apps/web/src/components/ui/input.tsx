import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const fieldBase =
  'flex h-9 w-full rounded-md border border-border bg-surface px-3 text-sm placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-ring disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(fieldBase, className)} {...props} />
}

/** Native select: accessible, fine on mobile, no extra dependency. */
export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(fieldBase, 'pr-8', className)} {...props} />
}
