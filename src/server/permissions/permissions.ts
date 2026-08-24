import type { MembershipRole } from '@/generated/prisma/client';

/**
 * Home-services permission surface. Every membership role maps to the set of
 * domain permissions it grants on the server; `hasPermission` is the single
 * authorization check used by tenant repository transactions.
 *
 * DISPATCHER and TECHNICIAN are new field-operations roles. RESPONDER and
 * VIEWER are legacy roles retained for migrated tenants and grant only
 * `workspace:read`.
 */
export const permissions = [
  'workspace:read',
  'leads:read',
  'leads:write',
  'leads:assign',
  'customers:read',
  'customers:write',
  'estimates:read',
  'estimates:write',
  'estimates:approve',
  'technicians:read',
  'technicians:write',
  'schedule:read',
  'schedule:write',
  'schedule:dispatch',
  'communications:read',
  'communications:write',
  'reviews:read',
  'reviews:write',
  'campaigns:read',
  'campaigns:write',
  'settings:read',
  'settings:write',
  'team:read',
  'team:write',
  'organization:ownership',
] as const;

export type Permission = (typeof permissions)[number];

const allPermissions = new Set<Permission>(permissions);

const managerPermissions = new Set<Permission>(
  permissions.filter((permission) => permission !== 'organization:ownership'),
);

const dispatcherPermissions = new Set<Permission>([
  'workspace:read',
  'leads:read',
  'customers:read',
  'technicians:read',
  'technicians:write',
  'schedule:read',
  'schedule:write',
  'schedule:dispatch',
  'communications:read',
  'communications:write',
]);

const technicianPermissions = new Set<Permission>([
  'workspace:read',
  'schedule:read',
  'customers:read',
]);

const baselinePermissions = new Set<Permission>(['workspace:read']);

/** The single authoritative server-side role matrix. */
export const rolePermissions: Readonly<Record<MembershipRole, ReadonlySet<Permission>>> =
  {
    OWNER: allPermissions,
    // ADMIN is kept equivalent to OWNER for backward compatibility with legacy tenants.
    ADMIN: allPermissions,
    MANAGER: managerPermissions,
    DISPATCHER: dispatcherPermissions,
    TECHNICIAN: technicianPermissions,
    RESPONDER: baselinePermissions,
    VIEWER: baselinePermissions,
  };

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return rolePermissions[role].has(permission);
}
