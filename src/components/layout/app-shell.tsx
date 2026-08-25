'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { HomeservicesMark } from '@/components/brand/homeservices-mark';
import { OrganizationSwitcher } from '@/components/layout/organization-switcher';
import type { OrganizationOption } from '@/components/layout/organization-switcher';
import {
  resolveMembershipRole,
  visibleNavigationSections,
  type NavigationItem,
  type NavigationSection,
} from '@/components/layout/navigation';
import { Button } from '@/components/ui/button';
import { cn } from '@/components/ui/cn';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { ToastProvider } from '@/components/ui/toast';

type AppShellProps = {
  children: ReactNode;
  activeItem?: string;
  title?: string;
  orgSlug?: string;
  organizations?: readonly OrganizationOption[];
  role?: string;
  /** Runtime counts rendered as badges, keyed by navigation `badgeKey`. */
  badgeCounts?: Readonly<Record<string, number>>;
};

function NavList({
  sections,
  activeItem,
  orgSlug,
  badgeCounts,
  mobile = false,
}: {
  sections: readonly NavigationSection[];
  activeItem: string;
  orgSlug?: string;
  badgeCounts?: Readonly<Record<string, number>>;
  mobile?: boolean;
}) {
  const renderItems = (items: readonly NavigationItem[]) =>
    items.map((item) => {
      const Icon = item.icon;
      const active = item.label === activeItem;
      const href = orgSlug ? item.href.replace('{orgSlug}', orgSlug) : '/onboarding';
      const badgeCount = item.badgeKey ? badgeCounts?.[item.badgeKey] : undefined;
      return (
        <a
          key={item.label}
          href={href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
            active
              ? 'bg-[#292b37] text-white'
              : 'text-[#9da2ad] hover:bg-[#292b37] hover:text-white',
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span className={cn(!mobile && 'lg:hidden xl:inline')}>{item.label}</span>
          {badgeCount ? (
            <span className="ml-auto rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-4 text-white">
              {badgeCount}
            </span>
          ) : null}
        </a>
      );
    });

  return (
    <nav aria-label="Primary navigation" className="space-y-5">
      {sections.map((section) => (
        <div key={section.heading}>
          <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.13em] text-[#9da2ad]">
            {section.heading}
          </p>
          <div className="space-y-0.5">{renderItems(section.items)}</div>
        </div>
      ))}
    </nav>
  );
}

export function AppShell({
  children,
  activeItem = 'Dashboard',
  title = 'Workspace',
  orgSlug,
  organizations,
  role = 'Owner',
  badgeCounts,
}: AppShellProps) {
  const organizationName = orgSlug
    ? orgSlug
        .split('-')
        .filter(Boolean)
        .map((word) => word[0]?.toUpperCase() + word.slice(1))
        .join(' ')
    : 'Your organization';
  const sections = visibleNavigationSections(resolveMembershipRole(role));
  return (
    <ToastProvider>
      <div className="min-h-screen bg-background lg:grid lg:grid-cols-[72px_1fr] xl:grid-cols-[232px_1fr]">
        <aside className="sticky top-0 hidden h-screen flex-col bg-navigation px-3 py-5 lg:flex">
          <Link href="/" className="mb-5 px-2">
            <HomeservicesMark dark />
          </Link>
          <div className="mb-4">
            <OrganizationSwitcher
              organization={organizationName}
              organizations={organizations}
            />
          </div>
          <NavList
            sections={sections}
            activeItem={activeItem}
            orgSlug={orgSlug}
            badgeCounts={badgeCounts}
          />
          <div className="mt-auto border-t border-white/10 px-2 pt-4 lg:hidden xl:block">
            <p className="text-xs font-semibold text-white">Alex Morgan</p>
            <p className="mt-1 text-[10px] text-[#858a96]">{role}</p>
          </div>
        </aside>

        <main className="min-w-0">
          <header className="flex h-16 items-center gap-3 border-b bg-panel px-4 md:px-7">
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Open navigation"
                >
                  <Menu className="size-5" />
                </Button>
              </DialogTrigger>
              <DialogContent className="left-0 top-0 h-full w-72 max-w-none translate-x-0 translate-y-0 rounded-none border-0 bg-navigation p-4 text-white">
                <DialogTitle className="mb-5">
                  <HomeservicesMark dark />
                </DialogTitle>
                <div className="mb-4">
                  <OrganizationSwitcher
                    organization={organizationName}
                    organizations={organizations}
                  />
                </div>
                <NavList
                  sections={sections}
                  activeItem={activeItem}
                  orgSlug={orgSlug}
                  badgeCounts={badgeCounts}
                  mobile
                />
              </DialogContent>
            </Dialog>
            <p className="min-w-0 flex-1 truncate text-sm font-bold">{title}</p>
          </header>

          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-7 md:py-8">
            {children}
          </div>
        </main>
      </div>
    </ToastProvider>
  );
}
