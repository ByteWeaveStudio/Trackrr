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
