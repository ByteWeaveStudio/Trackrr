import { z } from 'zod';
import { hasRole } from './permissions.ts';
import type { Role } from './types.ts';

export const INVITE_ROLES = ['admin', 'member', 'viewer'] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];
export const INVITE_TTL_DAYS = 14;

export const ROLE_LABELS: Record<Role, string> = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Everything, including granting the admin role.',
  admin: 'Manage settings, invites and members, plus all records.',
  member: 'Create and edit clients, projects, invoices, bills and expenses.',
  viewer: 'Read-only access to everything.',
};

export type InviteStatus = 'pending' | 'accepted' | 'revoked';

export interface Invite {
  email: string;
  role: InviteRole;
  status: InviteStatus;
  orgName: string;
  invitedBy: string;
  invitedByName: string | null;
  createdAt: unknown;
  expiresAt: unknown;
  acceptedBy?: string;
  acceptedAt?: unknown;
  revokedBy?: string;
  revokedAt?: unknown;
}

/** Roles `actor` may hand out, mirroring canAssign in firestore.rules. */
export function assignableRoles(actor: Role | null | undefined): InviteRole[] {
  if (hasRole(actor, 'owner')) return ['admin', 'member', 'viewer'];
  if (hasRole(actor, 'admin')) return ['member', 'viewer'];
  return [];
}

/** Can `actor` change the role of, or remove, someone who has role `target`? */
export function canManageMember(actor: Role | null | undefined, target: Role, isSelf: boolean): boolean {
  if (isSelf || target === 'owner') return false;
  return (assignableRoles(actor) as Role[]).includes(target);
}

export const inviteFormSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Enter a valid email address'),
  role: z.enum(INVITE_ROLES),
});
export type InviteFormInput = z.input<typeof inviteFormSchema>;
export type InviteFormValues = z.output<typeof inviteFormSchema>;
