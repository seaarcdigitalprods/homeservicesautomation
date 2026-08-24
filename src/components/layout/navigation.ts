import { FileBarChart, Gauge, Inbox, Repeat2, Settings, type LucideIcon } from 'lucide-react';

export type NavigationItem = {
  label: string;
  href: string;
  icon: LucideIcon;
};

/**
 * Foundation placeholder navigation. Task 10 rebuilds this with the complete
 * home-services structure (Leads, Schedule, Estimates, Customers,
 * Communications, Reviews, Campaigns, Technicians, Team) and badge counts.
 */
export const navigationItems: NavigationItem[] = [
  { label: 'Dashboard', href: '/app/{orgSlug}/dashboard', icon: Gauge },
  { label: 'Leads', href: '/app/{orgSlug}/leads', icon: Inbox },
  { label: 'Schedule', href: '/app/{orgSlug}/schedule', icon: Repeat2 },
  { label: 'Estimates', href: '/app/{orgSlug}/estimates', icon: FileBarChart },
  { label: 'Settings', href: '/app/{orgSlug}/settings', icon: Settings },
];

export const workflowNavigationItems = navigationItems.filter((item) =>
  ['Dashboard', 'Leads', 'Schedule', 'Estimates'].includes(item.label),
);

export const administrationNavigationItems = navigationItems.filter(
  (item) => !workflowNavigationItems.includes(item),
);

export const syncIcon = Repeat2;
