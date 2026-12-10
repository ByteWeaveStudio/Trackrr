import type { ComponentProps } from 'react'
import { NativeSelect } from '@/components/ui/input'
import { useOrgData } from '@/org/OrgDataProvider'

/** Category picker from settings; keeps a stored value that was since removed. */
export function CategorySelect({ current, ...props }: ComponentProps<'select'> & { current?: string }) {
  const { categories } = useOrgData()
  const options = current && !categories.includes(current) ? [...categories, current] : categories
  return (
    <NativeSelect {...props}>
      <option value="">Choose…</option>
      {options.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </NativeSelect>
  )
}
