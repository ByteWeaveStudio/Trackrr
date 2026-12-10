import { ExternalLink as ExternalIcon, Paperclip } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Link to a receipt or document kept in the user's own storage. */
export function ExternalLink({ href, label, className }: { href: string; label?: string; className?: string }) {
  let host = ''
  try {
    host = new URL(href).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={cn('inline-flex min-w-0 items-center gap-1 text-primary hover:underline', className)}
      title={href}
    >
      {label ? <Paperclip className="size-3.5 shrink-0" /> : null}
      <span className="truncate">{label ?? host}</span>
      <ExternalIcon className="size-3 shrink-0" />
    </a>
  )
}
