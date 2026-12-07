import type { Role } from './types.ts';

/**
 * UI-side permission checks. These mirror firestore.rules; the rules are the
 * real enforcement — these only decide what to show.
 */
const RANK: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 };

export function hasRole(role: Role | null | undefined, atLeast: Role): boolean {
  return role != null && RANK[role] >= RANK[atLeast];
}

export const can = {
  read: (role: Role | null | undefined) => hasRole(role, 'viewer'),
  editRecords: (role: Role | null | undefined) => hasRole(role, 'member'),
  manageSettings: (role: Role | null | undefined) => hasRole(role, 'admin'),
  manageMembers: (role: Role | null | undefined) => hasRole(role, 'admin'),
  deleteOrg: (role: Role | null | undefined) => hasRole(role, 'owner'),
};

/** Orgs one user may create. Mirrors maxOrgsPerUser() in firestore.rules. */
export const MAX_ORGS_PER_USER = 5;
