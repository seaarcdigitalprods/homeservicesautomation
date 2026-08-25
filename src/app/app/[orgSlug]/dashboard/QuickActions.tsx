import { CalendarClock, FileText, PhoneCall, type LucideIcon } from 'lucide-react';
import Link from 'next/link';

import { Card, CardContent, CardHeader } from '@/components/ui/card';

type QuickAction = {
  label: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

function buildActions(orgSlug: string): QuickAction[] {
  return [
    {
      label: 'View new leads',
      description: 'Triage today’s inbound calls & texts',
      href: `/app/${orgSlug}/leads`,
      icon: PhoneCall,
    },
    {
      label: "Today's schedule",
      description: 'See dispatched jobs & technician status',
      href: `/app/${orgSlug}/schedule`,
      icon: CalendarClock,
    },
    {
      label: 'Pending estimates',
      description: 'Follow up on estimates awaiting approval',
      href: `/app/${orgSlug}/estimates`,
      icon: FileText,
    },
  ];
}

export function QuickActions({ orgSlug }: { orgSlug: string }) {
  const actions = buildActions(orgSlug);
  return (
    <Card className="mt-3">
      <CardHeader>
        <div>
          <h2 className="text-sm font-bold">Quick actions</h2>
          <p className="mt-1 text-xs text-muted">Jump to what needs your attention</p>
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-3">
          {actions.map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.label}
                href={action.href}
                className="group flex items-start gap-3 rounded-lg border p-3.5 transition-colors hover:border-brand"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground group-hover:text-brand">
                    {action.label}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">{action.description}</span>
                </span>
              </Link>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
