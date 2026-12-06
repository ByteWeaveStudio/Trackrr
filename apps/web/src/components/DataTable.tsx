import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface Column<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  /** Value used for sorting; omit to make the column unsortable. */
  sortValue?: (row: T) => string | number | null
  align?: 'left' | 'right'
  /** Hide below the sm/md breakpoint to keep mobile tables readable. */
  hideBelow?: 'sm' | 'md' | 'lg'
  className?: string
}

const HIDE: Record<NonNullable<Column<unknown>['hideBelow']>, string> = {
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
}

/**
 * Small sortable table for in-memory lists. Rows are links when `onRowClick`
 * is given (keyboard accessible via Enter).
 */
export function DataTable<T extends { id: string }>({
  rows,
  columns,
  onRowClick,
  initialSort,
  empty,
  footer,
}: {
  rows: T[]
  columns: Column<T>[]
  onRowClick?: (row: T) => void
  initialSort?: { id: string; desc?: boolean }
  empty?: ReactNode
  footer?: ReactNode
}) {
  const [sort, setSort] = useState(initialSort ?? null)

  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.id === sort.id)
    if (!col?.sortValue) return rows
    const get = col.sortValue
    return rows.slice().sort((a, b) => {
      const va = get(a)
      const vb = get(b)
      if (va == null && vb == null) return 0
      if (va == null) return 1
      if (vb == null) return -1
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb))
      return sort!.desc ? -cmp : cmp
    })
  }, [rows, columns, sort])

  if (!rows.length && empty) return <>{empty}</>

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              {columns.map((col) => {
                const active = sort?.id === col.id
                const Icon = !active ? ChevronsUpDown : sort?.desc ? ArrowDown : ArrowUp
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={active ? (sort?.desc ? 'descending' : 'ascending') : undefined}
                    className={cn(
                      'h-10 px-4 text-xs font-medium text-muted-foreground',
                      col.align === 'right' ? 'text-right' : 'text-left',
                      col.hideBelow && HIDE[col.hideBelow],
                    )}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-foreground',
                          col.align === 'right' && 'flex-row-reverse',
                          active && 'text-foreground',
                        )}
                        onClick={() =>
                          setSort((s) => (s?.id === col.id ? { id: col.id, desc: !s.desc } : { id: col.id, desc: false }))
                        }
                      >
                        {col.header}
                        <Icon className="size-3.5 opacity-60" />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                key={row.id}
                className={cn(
                  'border-b border-border last:border-0',
                  onRowClick && 'cursor-pointer hover:bg-muted/40 focus-visible:bg-muted/60 focus-visible:outline-none',
                )}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
                tabIndex={onRowClick ? 0 : undefined}
              >
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className={cn(
                      'px-4 py-3 align-middle',
                      col.align === 'right' && 'text-right',
                      col.hideBelow && HIDE[col.hideBelow],
                      col.className,
                    )}
                  >
                    {col.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          {footer ? <tfoot className="border-t border-border bg-muted/30">{footer}</tfoot> : null}
        </table>
      </div>
    </div>
  )
}
