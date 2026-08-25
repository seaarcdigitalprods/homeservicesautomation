import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createSettingsRepository } from '@/server/db/settings-repository';
import { createTeamRepository } from '@/server/db/team-repository';

import { SettingsTabs } from './SettingsTabs';

export const metadata = { title: 'Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);

  const settingsRepo = createSettingsRepository();
  const teamRepo = createTeamRepository();
  const [settings, members] = await Promise.all([
    settingsRepo.getSettings(session.userId, session.organizationId),
    teamRepo.listLinkableMemberships(session.userId, session.organizationId),
  ]);

  const canWrite = hasPermission(session.role, 'settings:write');

  return (
    <AppShell
      activeItem="Settings"
      title="Settings"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div>
        <h1 className="text-xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted">
          Configure your company, services, AI receptionist, and messaging channels.
        </p>
      </div>

      <SettingsTabs
        orgSlug={session.organizationSlug}
        settings={settings}
        members={members}
        canWrite={canWrite}
      />
    </AppShell>
  );
}
