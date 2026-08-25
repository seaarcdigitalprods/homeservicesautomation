import {
  CircleCheck,
  DollarSign,
  MessageSquareWarning,
  PhoneCall,
  CalendarClock,
  type LucideIcon,
} from 'lucide-react';

import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/server/services/estimate-generation';
import type { DashboardKpis } from '@/server/db/dashboard-repository';

type KpiCard = {
  label: string;
  icon: LucideIcon;
  value: string;
  context: string;
};

function buildKpiCards(kpis: DashboardKpis): KpiCard[] {
  return [
    {
      label: 'Leads today',
      icon: PhoneCall,
      value: String(kpis.leadsToday),
      context: `${kpis.leadsThisWeek} this week`,
    },
    {
      label: 'Jobs scheduled today',
      icon: CalendarClock,
      value: String(kpis.jobsScheduledToday),
      context: 'On today’s calendar',
    },
    {
      label: 'Jobs completed this week',
      icon: CircleCheck,
      value: String(kpis.jobsCompletedThisWeek),
      context: 'Since Monday',
    },
    {
      label: 'Revenue pipeline',
      icon: DollarSign,
      value: formatCurrency(kpis.revenuePipeline),
      context: 'Approved estimates',
    },
    {
      label: 'Unread messages',
      icon: MessageSquareWarning,
      value: String(kpis.unreadCommunications),
      context: kpis.unreadCommunications === 0 ? 'All caught up' : 'Needs response',
    },
  ];
}

export function DashboardKPIs({ kpis }: { kpis: DashboardKpis }) {
  const cards = buildKpiCards(kpis);
  return (
    <section aria-label="Key operations metrics">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <div className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted">{card.label}</span>
                  <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-brand">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold tracking-tight tabular-nums">
                  {card.value}
                </p>
                <p className="mt-1 text-[11px] text-faint">{card.context}</p>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
