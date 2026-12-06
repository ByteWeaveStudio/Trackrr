import { formatMoney } from '@trackrr/core'
import { cn } from '@/lib/utils'

export function Money({
  amount,
  currency,
  className,
  muted,
}: {
  amount: number | null | undefined
  currency: string
  className?: string
  muted?: boolean
}) {
  if (amount == null) return <span className="text-muted-foreground">—</span>
  return (
    <span className={cn('tabular whitespace-nowrap', muted && 'text-muted-foreground', className)}>
      {formatMoney(amount, currency)}
    </span>
  )
}
