import { Send, Star, Target } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { createCampaignRepository } from '@/server/db/campaign-repository';
import type { CampaignTemplateOption } from '@/server/db/campaign-repository';
import type { CampaignType } from '@/generated/prisma/enums';

import {
  formatListDate,
  statusBadgeVariant,
  statusLabel,
  typeLabel,
  TYPE_LABELS,
} from './campaign-helpers';
import { CampaignWizard } from './CampaignWizard';

export const metadata = { title: 'Campaigns' };
export const dynamic = 'force-dynamic';

const TYPE_ICONS: Readonly<Record<CampaignType, typeof Star>> = {
  REVIEW_REQUEST: Star,
  SEASONAL_MAINTENANCE: Target,
  RE_ENGAGEMENT: Target,
  CUSTOM: Send,
};

export default async function CampaignsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createCampaignRepository();
  const [campaigns, templates] = await Promise.all([
    repo.listCampaigns(session.userId, session.organizationId),
    repo.listTemplates(session.userId, session.organizationId),
  ]);

  const templateOptions: CampaignTemplateOption[] = templates;

  return (
    <AppShell
      activeItem="Campaigns"
      title="Campaigns"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Campaigns</h1>
          <p className="mt-1 text-sm text-muted">
            {campaigns.length === 0
              ? 'Reach past customers with review requests, seasonal offers, and re-engagement.'
              : `${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <CampaignWizard orgSlug={session.organizationSlug} templates={templateOptions} />
      </div>

      {campaigns.length === 0 ? (
        <EmptyState
          title="No campaigns yet"
          description="Create your first campaign to send review requests, seasonal maintenance offers, or re-engagement messages to a targeted group of customers."
        />
      ) : (
        <Card className="mt-5 overflow-hidden">
          <ul className="divide-y">
            {campaigns.map((campaign) => {
              const Icon = TYPE_ICONS[campaign.type];
              return (
                <li key={campaign.id}>
                  <Link
                    href={`/app/${session.organizationSlug}/campaigns/${campaign.id}`}
                    className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-background"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{campaign.name}</p>
                      <p className="mt-0.5 truncate text-xs text-faint">
                        {TYPE_LABELS[campaign.type]}
                        {campaign.templateName ? ` · ${campaign.templateName}` : ' · default template'}
                        {campaign.scheduledAt
                          ? ` · scheduled ${formatListDate(campaign.scheduledAt)}`
                          : ` · created ${formatListDate(campaign.createdAt)}`}
                      </p>
                    </div>
                    <Badge variant={statusBadgeVariant(campaign.status)} className="shrink-0">
                      {statusLabel(campaign.status)}
                    </Badge>
                    <span className="w-28 shrink-0 text-right text-sm font-bold tabular-nums">
                      {campaign.sentCount}/{campaign.totalRecipients}
                      <span className="block text-[10px] font-normal text-faint">sent</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}

