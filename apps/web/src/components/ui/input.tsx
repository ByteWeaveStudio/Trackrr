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

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldBase, 'h-auto min-h-20 py-2 leading-relaxed', className)} {...props} />
}

/** Text input with a fixed prefix (currency code, symbol). */
export function AffixInput({ prefix, className, ...props }: ComponentProps<'input'> & { prefix: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-muted-foreground">
        {prefix}
      </span>
      <input className={cn(fieldBase, 'tabular pl-12', className)} {...props} />
    </div>
  )
}
