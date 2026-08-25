import {
  Calendar,
  FileText,
  LayoutDashboard,
  MessageSquare,
  PhoneCall,
  Send,
  Settings,
  Star,
  Users,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

import type { MembershipRole } from '@/generated/prisma/client';

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /**
   * Membership roles allowed to see this item. The role matrix mirrors the
   * server-side permission surface in `src/server/permissions/permissions.ts`
   * so the sidebar never advertises a route a user cannot access.
   */
  roles: readonly MembershipRole[];
  /**
   * When set, a count badge renders beside the label whenever
   * `badgeCounts[badgeKey]` is a positive number (e.g. new leads).
   */
  badgeKey?: string;
};

export type NavigationSection = {
  heading: string;
  items: readonly NavigationItem[];
};

/** Roles with full operator access — they see every navigation item. */
const operatorRoles: readonly MembershipRole[] = ['OWNER', 'ADMIN', 'MANAGER'];

/** Field-operations surface: operator roles plus the dispatcher. */
const dispatcherRoles: readonly MembershipRole[] = [...operatorRoles, 'DISPATCHER'];

/** The dispatcher surface plus technician self-service (their own jobs). */
const scheduleRoles: readonly MembershipRole[] = [...dispatcherRoles, 'TECHNICIAN'];

/** Dashboard stays visible to legacy read-only roles (workspace:read baseline). */
const dashboardRoles: readonly MembershipRole[] = [
  ...dispatcherRoles,
  'RESPONDER',
  'VIEWER',
];

/**
 * Home-services navigation grouped into the four product sections. Routes use
 * the `{orgSlug}` placeholder that the app shell substitutes for the active
 * tenant at render time.
 */
export const navigationSections: readonly NavigationSection[] = [
  {
    heading: 'Workspace',
    items: [
      {
        label: 'Dashboard',
        href: '/app/{orgSlug}/dashboard',
        icon: LayoutDashboard,
        roles: dashboardRoles,
      },
      {
        label: 'Leads',
        href: '/app/{orgSlug}/leads',
        icon: PhoneCall,
        roles: dispatcherRoles,
        badgeKey: 'newLeads',
      },
      {
        label: 'Schedule',
        href: '/app/{orgSlug}/schedule',
        icon: Calendar,
        roles: scheduleRoles,
      },
      {
        label: 'Estimates',
        href: '/app/{orgSlug}/estimates',
        icon: FileText,
        roles: operatorRoles,
      },
    ],
  },
  {
    heading: 'Customers',
    items: [
      {
        label: 'Customers',
        href: '/app/{orgSlug}/customers',
        icon: Users,
        roles: dispatcherRoles,
      },
      {
        label: 'Communications',
        href: '/app/{orgSlug}/communications',
        icon: MessageSquare,
        roles: dispatcherRoles,
      },
    ],
  },
  {
    heading: 'Growth',
    items: [
      {
        label: 'Reviews',
        href: '/app/{orgSlug}/reviews',
        icon: Star,
        roles: operatorRoles,
      },
      {
        label: 'Campaigns',
        href: '/app/{orgSlug}/campaigns',
        icon: Send,
        roles: operatorRoles,
      },
    ],
  },
  {
    heading: 'Manage',
    items: [
      {
        label: 'Technicians',
        href: '/app/{orgSlug}/technicians',
        icon: Wrench,
        roles: dispatcherRoles,
      },
      {
        label: 'Settings',
        href: '/app/{orgSlug}/settings',
        icon: Settings,
        roles: operatorRoles,
      },
      {
        label: 'Team',
        href: '/app/{orgSlug}/team',
        icon: UsersRound,
        roles: operatorRoles,
      },
    ],
  },
];

/**
 * Returns the navigation sections visible to `role`, dropping any section that
 * has no visible items so owners and technicians never see an empty heading.
 */
export function visibleNavigationSections(
  role: MembershipRole,
): readonly NavigationSection[] {
  return navigationSections
    .map((section) => ({
      heading: section.heading,
      items: section.items.filter((item) => item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0);
}

const roleLabelToEnum: Readonly<Record<string, MembershipRole>> = {
  owner: 'OWNER',
  admin: 'ADMIN',
  manager: 'MANAGER',
  dispatcher: 'DISPATCHER',
  technician: 'TECHNICIAN',
  responder: 'RESPONDER',
  viewer: 'VIEWER',
  'team member': 'RESPONDER',
  'read only': 'VIEWER',
};

/**
 * Resolves the human-readable role label (or raw enum) carried by the app shell
 * into the canonical `MembershipRole` used for visibility filtering. Accepts the
 * display labels produced by `membershipRoleLabel` ("Owner", "Dispatcher",
 * "Team Member", ...) as well as the raw enum values ("OWNER", "DISPATCHER").
 * Unknown values fall back to OWNER so the shell always renders a usable nav.
 */
export function resolveMembershipRole(role: string): MembershipRole {
  return roleLabelToEnum[role.trim().toLowerCase()] ?? 'OWNER';
}
