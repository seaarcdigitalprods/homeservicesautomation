import { describe, expect, it } from 'vitest';

import { MembershipRole } from '@/generated/prisma/client';
import {
  hasPermission,
  permissions,
  rolePermissions,
} from '@/server/permissions/permissions';

const allRoles = Object.values(MembershipRole) as MembershipRole[];

describe('home-services role permission matrix', () => {
  it('grants OWNER every permission, including organization:ownership', () => {
    expect(hasPermission('OWNER', 'organization:ownership')).toBe(true);
    for (const permission of permissions) {
      expect(hasPermission('OWNER', permission)).toBe(true);
    }
  });

  it('treats ADMIN identically to OWNER for backward compatibility', () => {
    expect(hasPermission('ADMIN', 'organization:ownership')).toBe(true);
    for (const permission of permissions) {
      expect(hasPermission('ADMIN', permission)).toBe(hasPermission('OWNER', permission));
    }
  });

  it('grants MANAGER every permission except organization:ownership', () => {
    expect(hasPermission('MANAGER', 'organization:ownership')).toBe(false);
    for (const permission of permissions) {
      if (permission === 'organization:ownership') continue;
      expect(hasPermission('MANAGER', permission)).toBe(true);
    }
  });

  describe('TECHNICIAN', () => {
    it('can read workspace, schedule, and customers', () => {
      expect(hasPermission('TECHNICIAN', 'workspace:read')).toBe(true);
      expect(hasPermission('TECHNICIAN', 'schedule:read')).toBe(true);
      expect(hasPermission('TECHNICIAN', 'customers:read')).toBe(true);
    });

    it('cannot write leads, estimates, or settings', () => {
      expect(hasPermission('TECHNICIAN', 'leads:write')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'estimates:write')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'settings:write')).toBe(false);
    });

    it('cannot write customers, dispatch, assign leads, or approve estimates', () => {
      expect(hasPermission('TECHNICIAN', 'customers:write')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'schedule:write')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'schedule:dispatch')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'leads:assign')).toBe(false);
      expect(hasPermission('TECHNICIAN', 'estimates:approve')).toBe(false);
    });
  });

  describe('DISPATCHER', () => {
    it('can read leads/customers and manage technicians, schedule, and communications', () => {
      expect(hasPermission('DISPATCHER', 'workspace:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'leads:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'customers:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'technicians:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'technicians:write')).toBe(true);
      expect(hasPermission('DISPATCHER', 'schedule:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'schedule:write')).toBe(true);
      expect(hasPermission('DISPATCHER', 'schedule:dispatch')).toBe(true);
      expect(hasPermission('DISPATCHER', 'communications:read')).toBe(true);
      expect(hasPermission('DISPATCHER', 'communications:write')).toBe(true);
    });

    it('can write schedule but not estimates', () => {
      expect(hasPermission('DISPATCHER', 'schedule:write')).toBe(true);
      expect(hasPermission('DISPATCHER', 'schedule:dispatch')).toBe(true);
      expect(hasPermission('DISPATCHER', 'estimates:read')).toBe(false);
      expect(hasPermission('DISPATCHER', 'estimates:write')).toBe(false);
      expect(hasPermission('DISPATCHER', 'estimates:approve')).toBe(false);
    });

    it('cannot write leads, manage settings/team/reviews/campaigns, or own the organization', () => {
      expect(hasPermission('DISPATCHER', 'leads:write')).toBe(false);
      expect(hasPermission('DISPATCHER', 'leads:assign')).toBe(false);
      expect(hasPermission('DISPATCHER', 'customers:write')).toBe(false);
      expect(hasPermission('DISPATCHER', 'settings:read')).toBe(false);
      expect(hasPermission('DISPATCHER', 'settings:write')).toBe(false);
      expect(hasPermission('DISPATCHER', 'team:read')).toBe(false);
      expect(hasPermission('DISPATCHER', 'team:write')).toBe(false);
      expect(hasPermission('DISPATCHER', 'reviews:read')).toBe(false);
      expect(hasPermission('DISPATCHER', 'campaigns:read')).toBe(false);
      expect(hasPermission('DISPATCHER', 'organization:ownership')).toBe(false);
    });
  });

  it('limits RESPONDER and VIEWER to workspace:read for migrated tenants', () => {
    for (const role of ['RESPONDER', 'VIEWER'] as const) {
      expect(hasPermission(role, 'workspace:read')).toBe(true);
      for (const permission of permissions) {
        if (permission === 'workspace:read') continue;
        expect(hasPermission(role, permission)).toBe(false);
      }
    }
  });

  it('defines a permission set for every MembershipRole and grants workspace:read to all', () => {
    for (const role of allRoles) {
      expect(rolePermissions[role]).toBeInstanceOf(Set);
      expect(hasPermission(role, 'workspace:read')).toBe(true);
    }
  });
});
