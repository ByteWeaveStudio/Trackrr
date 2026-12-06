import { Hammer } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'
import type { NavItem } from '@/layout/nav'
import { useOrg } from '@/org/OrgProvider'

/** Placeholder for sections delivered in later phases. */
export function SectionPage({ item }: { item: NavItem }) {
  const org = useOrg()
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{item.label}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
      </div>
      <EmptyState
        icon={item.path === 'dashboard' ? item.icon : Hammer}
        title={item.path === 'dashboard' ? `${org.name} is set up` : `${item.label} is coming in phase ${item.phase}`}
        description={
          item.path === 'dashboard'
            ? `Figures will appear here as you add projects, invoices and expenses. Amounts are reported in ${org.baseCurrency}.`
            : 'This section is part of the build plan and will land soon.'
        }
      />
    </div>
  )
}
