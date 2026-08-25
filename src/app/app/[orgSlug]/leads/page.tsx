import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createLeadRepository } from '@/server/db/lead-repository';

import { LeadsTable, type LeadRow } from './LeadsTable';

export const metadata = { title: 'Lead inbox' };
export const dynamic = 'force-dynamic';

export default async function LeadsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createLeadRepository();
  const [leads, statusCounts] = await Promise.all([
    repo.listLeads(session.userId, session.organizationId),
    repo.countLeadsByStatus(session.userId, session.organizationId),
  ]);

  const canConvert =
    hasPermission(session.role, 'leads:write') &&
    hasPermission(session.role, 'customers:write');

  const rows: LeadRow[] = leads.map((lead) => ({
    id: lead.id,
    source: lead.source,
    status: lead.status,
    urgency: lead.urgency,
    customerName: lead.customerName,
    customerPhone: lead.customerPhone,
    serviceType: lead.serviceType,
    serviceDescription: lead.serviceDescription,
    createdAt: lead.createdAt.toISOString(),
  }));

  return (
    <AppShell
      activeItem="Leads"
      title="Lead inbox"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
      badgeCounts={{ newLeads: statusCounts.NEW }}
    >
      <div>
        <h1 className="text-xl font-bold tracking-tight">Lead inbox</h1>
        <p className="mt-1 text-sm text-muted">
          Inbound phone &amp; text leads, captured and triaged by AI.
        </p>
      </div>

      <LeadsTable
        orgSlug={session.organizationSlug}
        leads={rows}
        statusCounts={statusCounts}
        canConvert={canConvert}
      />
    </AppShell>
  );
}
