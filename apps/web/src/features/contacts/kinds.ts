import { Building2, Users, type LucideIcon } from 'lucide-react'

export type ContactKind = 'clients' | 'vendors'

export const CONTACT_KINDS: Record<
  ContactKind,
  { singular: string; plural: string; icon: LucideIcon; description: string; emptyHint: string }
> = {
  clients: {
    singular: 'client',
    plural: 'Clients',
    icon: Users,
    description: 'Everyone you bill, with their projects and contract value.',
    emptyHint: 'Add the businesses and people you work for. Projects and invoices are linked to clients.',
  },
  vendors: {
    singular: 'vendor',
    plural: 'Vendors',
    icon: Building2,
    description: 'Suppliers, contractors and service providers you pay.',
    emptyHint: 'Add contractors, agencies and suppliers. Bills and expenses can be linked to them.',
  },
}

export const CONTACT_AUDIT_FIELDS = [
  'name',
  'contactName',
  'email',
  'phone',
  'address',
  'taxId',
  'currency',
  'notes',
  'archived',
] as const

export const CONTACT_FIELD_LABELS = {
  name: { label: 'Name' },
  contactName: { label: 'Contact person' },
  email: { label: 'Email' },
  phone: { label: 'Phone' },
  address: { label: 'Address' },
  taxId: { label: 'Tax ID' },
  currency: { label: 'Currency' },
  notes: { label: 'Notes' },
}
