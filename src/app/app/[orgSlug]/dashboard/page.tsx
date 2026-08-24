import { AppShell } from '@/components/layout/app-shell';
import { EmptyState } from '@/components/ui/empty-state';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  return (
    <AppShell
      activeItem="Dashboard"
      title="Workspace"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <h1 className="sr-only">Dashboard</h1>
      <EmptyState
        title="Your workspace is ready"
        description="Domain workflows will appear here as they are implemented."
      />
    </AppShell>
  );
}
