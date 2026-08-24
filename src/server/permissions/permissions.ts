import type { MembershipRole } from '@/generated/prisma/client';

/**
 * Minimal permission surface for the foundation shell. Task 4 rewrites this for
 * the home-services role matrix (OWNER / MANAGER / DISPATCHER / TECHNICIAN) and
 * the full domain permission set.
 */
export const permissions = [
  'workspace:read',
  'settings:read',
  'settings:write',
  'team:read',
  'team:write',
  'organization:ownership',
] as const;

export type Permission = (typeof permissions)[number];

const allPermissions = new Set<Permission>(permissions);

const baselinePermissions: Permission[] = ['workspace:read'];

/** The single authoritative server-side role matrix. */
export const rolePermissions: Readonly<Record<MembershipRole, ReadonlySet<Permission>>> = {
  OWNER: allPermissions,
  ADMIN: new Set(
    permissions.filter((permission) => permission !== 'organization:ownership'),
  ),
  MANAGER: new Set([...baselinePermissions, 'settings:read', 'team:read']),
  RESPONDER: new Set(baselinePermissions),
  VIEWER: new Set(baselinePermissions),
};

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return rolePermissions[role].has(permission);
}
