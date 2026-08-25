import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { createCampaignRepository } from '@/server/db/campaign-repository';

import {
  describeFilter,
  formatDateTime,
  formatListDate,
  statusBadgeVariant,
  statusLabel,
  typeLabel,
} from '../campaign-helpers';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ orgSlug: string; campaignId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { campaignId } = await params;
  return { title: `Campaign ${campaignId.slice(0, 8)}` };
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-t py-3 first:border-0">
      <span className="text-sm text-muted">{label}</span>
      <span className="text-right text-sm font-semibold">{children}</span>
    </div>
  );
}

export default async function CampaignDetailPage({ params }: PageProps) {
  const { orgSlug, campaignId } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createCampaignRepository();
  const campaign = await repo.getCampaign(session.userId, session.organizationId, campaignId);
  if (!campaign) notFound();

  const filterSummary = describeFilter(campaign.filterCriteria);

  return (
    <AppShell
      activeItem="Campaigns"
      title="Campaigns"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <Link
        href={`/app/${session.organizationSlug}/campaigns`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        All campaigns
      </Link>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold tracking-tight">{campaign.name}</h1>
        <Badge variant="brand">{typeLabel(campaign.type)}</Badge>
        <Badge variant={statusBadgeVariant(campaign.status)}>{statusLabel(campaign.status)}</Badge>
      </div>
      {campaign.description ? (
        <p className="mt-2 max-w-2xl text-sm text-muted">{campaign.description}</p>
      ) : null}

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-bold">Details</h2>
              <p className="mt-1 text-xs text-muted">Campaign configuration & timing</p>
            </div>
          </CardHeader>
          <CardContent>
            <DetailRow label="Type">{typeLabel(campaign.type)}</DetailRow>
            <DetailRow label="Template">
              {campaign.templateName ?? 'Default template'}
            </DetailRow>
            <DetailRow label="Status">{statusLabel(campaign.status)}</DetailRow>
            <DetailRow label="Created">{formatListDate(campaign.createdAt)}</DetailRow>
            <DetailRow label="Scheduled">
              {campaign.scheduledAt ? formatDateTime(campaign.scheduledAt) : 'Not scheduled'}
            </DetailRow>
            <DetailRow label="Started">
              {campaign.startedAt ? formatDateTime(campaign.startedAt) : '—'}
            </DetailRow>
            <DetailRow label="Completed">
              {campaign.completedAt ? formatDateTime(campaign.completedAt) : '—'}
            </DetailRow>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-bold">Audience & delivery</h2>
              <p className="mt-1 text-xs text-muted">Customer filter and send progress</p>
            </div>
          </CardHeader>
          <CardContent>
            <DetailRow label="Total recipients">{campaign.totalRecipients}</DetailRow>
            <DetailRow label="Sent">{campaign.sentCount}</DetailRow>
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">
                Customer filter
              </p>
              <ul className="mt-2 space-y-1.5">
                {filterSummary.map((line) => (
                  <li key={line} className="text-sm text-muted">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
