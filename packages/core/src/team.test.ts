import { describe, expect, it } from 'vitest';
import { assignableRoles, canManageMember, inviteFormSchema } from './team.ts';

describe('team permissions', () => {
  it('owners hand out admin; admins only member and viewer', () => {
    expect(assignableRoles('owner')).toEqual(['admin', 'member', 'viewer']);
    expect(assignableRoles('admin')).toEqual(['member', 'viewer']);
    expect(assignableRoles('member')).toEqual([]);
  });

  it('nobody manages the owner or themselves', () => {
    expect(canManageMember('owner', 'admin', false)).toBe(true);
    expect(canManageMember('admin', 'admin', false)).toBe(false);
    expect(canManageMember('admin', 'viewer', false)).toBe(true);
    expect(canManageMember('owner', 'owner', false)).toBe(false);
    expect(canManageMember('admin', 'member', true)).toBe(false);
  });

  it('normalises invite emails', () => {
    expect(inviteFormSchema.parse({ email: '  Dana@Example.COM ', role: 'member' }).email).toBe('dana@example.com');
    expect(inviteFormSchema.safeParse({ email: 'dana', role: 'member' }).success).toBe(false);
    expect(inviteFormSchema.safeParse({ email: 'dana@example.com', role: 'owner' }).success).toBe(false);
  });
});
