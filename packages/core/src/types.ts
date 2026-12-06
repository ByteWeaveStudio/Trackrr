/**
 * Domain types shared across the app (and any future server code).
 * Timestamps are typed loosely here (`unknown`) because the web SDK and the
 * Admin SDK have different Timestamp classes; callers narrow them.
 */

export const ROLES = ['owner', 'admin', 'member', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export interface AuditFields {
  createdAt: unknown;
  createdBy: string;
  updatedAt: unknown;
  updatedBy: string;
}

export interface UserProfile {
  displayName: string | null;
  email: string | null;
  defaultOrgId: string | null;
  /** Denormalised list of orgs the user belongs to, for the org switcher. */
  orgs: Record<string, { name: string; role: Role }>;
}

export interface Org extends AuditFields {
  name: string;
  baseCurrency: string;
  timezone: string;
  /** Month number 1–12 when the fiscal year starts. */
  fiscalYearStart: number;
  invoicePrefix: string;
  logoPath: string | null;
}

export interface Member {
  uid: string;
  role: Role;
  email: string | null;
  displayName: string | null;
  joinedAt: unknown;
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Contractors',
  'Software & Subscriptions',
  'Hardware & Equipment',
  'Travel',
  'Marketing',
  'Office & Rent',
  'Professional Services',
  'Other',
] as const;

export type WithId<T> = T & { id: string };

/** Fields every audited record carries; rules pair each write with an audit entry. */
export interface Audited extends AuditFields {
  lastAuditId: string;
  archived: boolean;
}

/** Shared shape of clients and vendors. Optional text fields are '' when empty. */
export interface ContactFields {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  /** Default currency for documents with this party. */
  currency: string;
  notes: string;
}

export type Client = ContactFields & Audited;
export type Vendor = ContactFields & Audited;

export const PROJECT_STATUSES = ['planned', 'active', 'on_hold', 'completed', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  planned: 'Planned',
  active: 'Active',
  on_hold: 'On hold',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export interface ProjectFields {
  name: string;
  description: string;
  clientId: string | null;
  currency: string;
  /** 1 unit of `currency` = fxRateToBase units of the org base currency. */
  fxRateToBase: number;
  /** Integer minor units. */
  contractValue: number;
  /** Integer minor units, or null when no budget is set. */
  budget: number | null;
  /** ISO dates (YYYY-MM-DD), timezone-free. */
  startDate: string | null;
  endDate: string | null;
  status: ProjectStatus;
}

export type Project = ProjectFields & Audited;

export const AUDIT_ENTITIES = ['clients', 'vendors', 'projects'] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];
export type AuditAction = 'create' | 'update' | 'archive' | 'restore';

export interface AuditEntry {
  entity: AuditEntity;
  entityId: string;
  action: AuditAction;
  actorUid: string;
  actorName: string | null;
  at: unknown;
  changes: Record<string, { from: unknown; to: unknown }>;
}
