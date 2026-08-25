import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { createDashboardRepository } from '@/server/db/dashboard-repository';

import { DashboardCharts } from './DashboardCharts';
import { DashboardKPIs } from './DashboardKPIs';
import { QuickActions } from './QuickActions';

export const metadata = { title: 'Dashboard' };
export const dynamic = 'force-dynamic';

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createDashboardRepository();
  const data = await repo.getDashboardData(session.userId, session.organizationId);

  return (
    <AppShell
      activeItem="Dashboard"
      title="Dashboard"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
      badgeCounts={{ newLeads: data.kpis.leadsToday }}
    >
      <div>
        <h1 className="text-xl font-bold tracking-tight">Operations overview</h1>
        <p className="mt-1 text-sm text-muted">
          How {session.organizationSlug.split('-').map((word) => word[0]?.toUpperCase() + word.slice(1)).join(' ')}{' '}
          is performing today.
        </p>
      </div>

      <div className="mt-5">
        <DashboardKPIs kpis={data.kpis} />
      </div>

      <DashboardCharts
        leadsBySource={data.leadsBySource}
        jobsByStatus={data.jobsByStatus}
        revenueTrend={data.revenueTrend}
      />

      <QuickActions orgSlug={session.organizationSlug} />
    </AppShell>
  );
}
