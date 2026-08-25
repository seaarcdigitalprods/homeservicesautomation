import { FileText, Plus } from 'lucide-react';
import Link from 'next/link';

import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { createEstimateRepository } from '@/server/db/estimate-repository';
import {
  formatCurrency,
  type EstimateStatus,
  type EstimateSummary,
} from '@/server/services/estimate-generation';

export const metadata = { title: 'Estimates' };
export const dynamic = 'force-dynamic';

function statusBadgeVariant(
  status: EstimateStatus,
): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'APPROVED':
      return 'success';
    case 'REJECTED':
      return 'danger';
    case 'DRAFT':
      return 'warning';
    default:
      return 'neutral';
  }
}

function statusLabel(status: EstimateStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

function formatListDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export default async function EstimatesPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createEstimateRepository();
  const estimates = await repo.listEstimates(session.organizationId);

  return (
    <AppShell
      activeItem="Estimates"
      title="Estimates"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="sr-only">Estimates</h1>
          <p className="text-sm text-muted">
            {estimates.length === 0
              ? 'No estimates yet — create your first one below.'
              : `${estimates.length} estimate${estimates.length === 1 ? '' : 's'}`}
          </p>
        </div>
        <Button asChild variant="primary" size="sm">
          <Link href={`/app/${session.organizationSlug}/estimates/new`}>
            <Plus className="size-4" aria-hidden="true" />
            New estimate
          </Link>
        </Button>
      </div>

      {estimates.length === 0 ? (
        <EmptyState
          title="Build your first estimate"
          description="Describe a job and let AI draft the line items. Add photos for a damage assessment, then send the estimate to your customer."
        />
      ) : (
        <Card className="mt-5 overflow-hidden">
          <ul className="divide-y">
            {estimates.map((estimate: EstimateSummary) => (
              <li key={estimate.id}>
                <Link
                  href={`/app/${session.organizationSlug}/estimates/${estimate.id}`}
                  className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-background"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                    <FileText className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{estimate.title}</p>
                    <p className="mt-0.5 truncate text-xs text-faint">
                      {estimate.customerName ?? 'No customer'} ·{' '}
                      {formatListDate(estimate.createdAt)}
                      {estimate.version > 1 ? ` · v${estimate.version}` : ''}
                    </p>
                  </div>
                  <Badge
                    variant={statusBadgeVariant(estimate.status)}
                    className="shrink-0"
                  >
                    {statusLabel(estimate.status)}
                  </Badge>
                  <span className="w-24 shrink-0 text-right text-sm font-bold tabular-nums">
                    {formatCurrency(estimate.total)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </AppShell>
  );
}
