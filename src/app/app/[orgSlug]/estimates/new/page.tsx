import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { createEstimateRepository } from '@/server/db/estimate-repository';
import type { JobTemplateRecord } from '@/server/services/estimate-generation';

import { EstimateBuilderForm } from './EstimateBuilderForm';

export const metadata = { title: 'New estimate' };
export const dynamic = 'force-dynamic';

export default async function NewEstimatePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createEstimateRepository();
  const templates = await repo.listJobTemplates(session.organizationId);

  // Trim to the serializable fields the client form needs.
  const templateOptions: Pick<JobTemplateRecord, 'id' | 'name' | 'category'>[] =
    templates.map((t) => ({ id: t.id, name: t.name, category: t.category }));

  return (
    <AppShell
      activeItem="Estimates"
      title="New estimate"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <h1 className="text-xl font-bold tracking-tight">Estimate builder</h1>
      <p className="mt-1 text-sm text-muted">
        Describe the job and let AI draft the line items. Optionally choose a template and
        add photos for a damage assessment.
      </p>

      <EstimateBuilderForm
        orgSlug={session.organizationSlug}
        templates={templateOptions}
      />
    </AppShell>
  );
}
