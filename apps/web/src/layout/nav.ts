import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Building2,
  FolderKanban,
  History,
  LayoutDashboard,
  Receipt,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  path: string
  label: string
  icon: LucideIcon
  description: string
  /** Build phase that delivers the page (for placeholders until then). */
  phase: number
}

export const NAV_SECTIONS: { title?: string; items: NavItem[] }[] = [
  {
    items: [
      { path: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, phase: 4,
        description: 'Revenue, costs, receivables, payables and profit across every project at a glance.' },
    ],
  },
  {
    title: 'Work',
    items: [
      { path: 'projects', label: 'Projects', icon: FolderKanban, phase: 1,
        description: 'Contract value, budget and profitability for each project.' },
      { path: 'clients', label: 'Clients', icon: Users, phase: 1,
        description: 'Everyone you bill, with their projects, invoices and outstanding balance.' },
    ],
  },
  {
    title: 'Money',
    items: [
      { path: 'receivables', label: 'Receivables', icon: ArrowDownLeft, phase: 2,
        description: 'Invoices you send to clients and the payments you receive.' },
      { path: 'payables', label: 'Payables', icon: ArrowUpRight, phase: 3,
        description: 'Vendor and contractor bills you need to pay.' },
      { path: 'expenses', label: 'Expenses', icon: Receipt, phase: 3,
        description: 'Every business and project cost, with receipts.' },
      { path: 'vendors', label: 'Vendors', icon: Building2, phase: 1,
        description: 'Suppliers, contractors and service providers you pay.' },
    ],
  },
  {
    title: 'Insights',
    items: [
      { path: 'reports', label: 'Reports', icon: BarChart3, phase: 5,
        description: 'Trends, project profitability, client revenue and ageing.' },
      { path: 'activity', label: 'Activity', icon: History, phase: 6,
        description: 'Who changed what, across the whole organization.' },
    ],
  },
]

export const SETTINGS_ITEM: NavItem = {
  path: 'settings', label: 'Settings', icon: Settings, phase: 1,
  description: 'Organization details, currency, categories and team members.',
}

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_SECTIONS.flatMap((s) => s.items), SETTINGS_ITEM]
