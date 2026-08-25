'use client';

import {
  Calendar,
  FileText,
  Globe,
  Inbox,
  MessageSquare,
  PhoneCall,
  Search,
  Share2,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/components/ui/cn';
import type { LeadSource, LeadStatus, Urgency } from '@/generated/prisma/enums';

import {
  LEAD_STATUS_ORDER,
  formatRelativeTime,
  sourceLabel,
  statusBadgeVariant,
  statusLabel,
  urgencyBadgeVariant,
  urgencyLabel,
} from './lead-helpers';
import { convertLeadToCustomerAction } from './actions';

export type LeadRow = {
  id: string;
  source: LeadSource;
  status: LeadStatus;
  urgency: Urgency;
  customerName: string | null;
  customerPhone: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  createdAt: string;
};

type LeadsTableProps = {
  orgSlug: string;
  leads: readonly LeadRow[];
  statusCounts: Record<LeadStatus, number>;
  canConvert: boolean;
};

const SOURCE_ICONS: Record<LeadSource, LucideIcon> = {
  VOICE_CALL: PhoneCall,
  SMS: MessageSquare,
  WEB_FORM: Globe,
  REFERRAL: Users,
  SOCIAL: Share2,
  OTHER: Inbox,
};

type TabKey = 'ALL' | LeadStatus;

export function LeadsTable({ orgSlug, leads, statusCounts, canConvert }: LeadsTableProps) {
  const router = useRouter();
  const { notify } = useToast();
  const [pending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<TabKey>('NEW');
  const [query, setQuery] = useState('');

  const totalLeads = leads.length;

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('en-US');
    return leads.filter((lead) => {
      if (activeTab !== 'ALL' && lead.status !== activeTab) return false;
      if (normalized.length === 0) return true;
      return [
        lead.customerName,
        lead.customerPhone,
        lead.serviceType,
        lead.serviceDescription,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLocaleLowerCase('en-US').includes(normalized));
    });
  }, [leads, activeTab, query]);

  function handleConvert(leadId: string) {
    startTransition(async () => {
      const res = await convertLeadToCustomerAction(leadId);
      if (res.ok) {
        notify('Lead converted to customer.');
        router.refresh();
      } else {
        notify(res.error, 'danger');
      }
    });
  }

  if (totalLeads === 0) {
    return (
      <EmptyState
        title="No leads yet"
        description="Inbound phone calls and text messages will show up here once your AI receptionist starts triaging them."
      />
    );
  }

  const tabs: ReadonlyArray<{ key: TabKey; label: string; count: number }> = [
    { key: 'ALL', label: 'All', count: totalLeads },
    ...LEAD_STATUS_ORDER.map((status) => ({
      key: status,
      label: statusLabel(status),
      count: statusCounts[status] ?? 0,
    })),
  ];

  return (
    <div className="mt-5">
      <div
        className="flex flex-wrap gap-1 rounded-lg bg-background p-1"
        role="tablist"
        aria-label="Lead status filters"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                active
                  ? 'bg-panel text-foreground shadow-sm'
                  : 'text-muted hover:text-foreground',
              )}
            >
              {tab.label}
              <span
                className={cn(
                  'min-w-4 rounded-full px-1 text-[10px] font-bold',
                  active ? 'bg-brand-soft text-brand-dark' : 'bg-panel text-faint',
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative mt-3.5">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, phone, or service"
          aria-label="Search leads"
          className="min-h-9 w-full rounded-lg border bg-panel pl-9 pr-3 text-sm text-foreground placeholder:text-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-brand"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="mt-4">
          <p className="p-8 text-center text-sm text-muted">
            No leads match this filter.
          </p>
        </Card>
      ) : (
        <Card className="mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide text-faint">
                  <th scope="col" className="px-5 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Phone</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Service</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Urgency</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Source</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Created</th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((lead) => {
                  const SourceIcon = SOURCE_ICONS[lead.source];
                  const detailHref = `/app/${orgSlug}/leads/${lead.id}`;
                  return (
                    <tr key={lead.id} className="border-b last:border-0 hover:bg-background">
                      <td className="px-5 py-3 align-top">
                        <Link
                          href={detailHref}
                          className="block font-semibold text-foreground hover:text-brand"
                        >
                          {lead.customerName ?? 'Unknown caller'}
                        </Link>
                        {lead.serviceDescription ? (
                          <p className="mt-0.5 max-w-xs truncate text-xs text-muted">
                            {lead.serviceDescription}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 align-top text-muted">
                        {lead.customerPhone ?? '—'}
                      </td>
                      <td className="px-3 py-3 align-top text-muted">
                        {lead.serviceType ?? '—'}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <Badge variant={urgencyBadgeVariant(lead.urgency)}>
                          {urgencyLabel(lead.urgency)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <Badge variant={statusBadgeVariant(lead.status)}>
                          {statusLabel(lead.status)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <span className="inline-flex items-center gap-1.5 text-xs text-faint">
                          <SourceIcon className="size-3.5" aria-hidden="true" />
                          {sourceLabel(lead.source)}
                        </span>
                      </td>
                      <td className="px-3 py-3 align-top text-xs text-faint">
                        {formatRelativeTime(lead.createdAt)}
                      </td>
                      <td className="px-5 py-3 align-top text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button asChild variant="ghost" size="sm" aria-label="Create estimate">
                            <Link href={`/app/${orgSlug}/estimates/new`}>
                              <FileText className="size-4" aria-hidden="true" />
                            </Link>
                          </Button>
                          <Button asChild variant="ghost" size="sm" aria-label="Schedule job">
                            <Link href={`/app/${orgSlug}/schedule`}>
                              <Calendar className="size-4" aria-hidden="true" />
                            </Link>
                          </Button>
                          {canConvert ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={pending || lead.status === 'CONVERTED'}
                              onClick={() => handleConvert(lead.id)}
                              aria-label="Convert to customer"
                            >
                              <UserPlus className="size-4" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
