import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import {
  INVITE_ROLES,
  createTeamRepository,
  membershipStatusLabels,
} from '@/server/db/team-repository';
import type { MembershipRole, MembershipStatus } from '@/generated/prisma/enums';

import { InviteForm } from './InviteForm';
import { RemoveMemberButton } from './RemoveMemberButton';

export const metadata = { title: 'Team' };
export const dynamic = 'force-dynamic';

function roleBadgeVariant(role: MembershipRole): 'brand' | 'success' | 'warning' | 'neutral' {
  switch (role) {
    case 'OWNER':
    case 'ADMIN':
      return 'brand';
    case 'MANAGER':
      return 'success';
    case 'DISPATCHER':
      return 'warning';
    default:
      return 'neutral';
  }
}

function statusBadgeVariant(status: MembershipStatus): 'success' | 'warning' | 'neutral' {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'SUSPENDED':
      return 'warning';
    default:
      return 'neutral';
  }
}

export default async function TeamPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);

  const repo = createTeamRepository();
  const { members, invitations } = await repo.listTeam(
    session.userId,
    session.organizationId,
  );

  const canWrite = hasPermission(session.role, 'team:write');
  const inviteRoles = INVITE_ROLES.map((role) => ({ value: role.value, label: role.label }));
  const hasRoster = members.length > 0 || invitations.length > 0;

  return (
    <AppShell
      activeItem="Team"
      title="Team"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Team</h1>
          <p className="mt-1 text-sm text-muted">
            Invite teammates, assign roles, and manage access to this workspace.
          </p>
        </div>
        {canWrite ? <InviteForm orgSlug={session.organizationSlug} roles={inviteRoles} /> : null}
      </div>

      {!hasRoster ? (
        <EmptyState
          title="No teammates yet"
          description="Invite your first team member so they can help answer calls, dispatch jobs, and manage customers."
        />
      ) : (
        <Card className="mt-5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide text-faint">
                  <th scope="col" className="px-5 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Role</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Joined / invited</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    {canWrite ? 'Actions' : ''}
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-b last:border-0 hover:bg-background">
                    <td className="px-5 py-3 align-top">
                      <p className="font-semibold text-foreground">
                        {member.name ?? member.email}
                      </p>
                      <p className="mt-0.5 text-xs text-faint">{member.email}</p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge variant={roleBadgeVariant(member.role)}>
                        {membershipRoleLabel(member.role)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge variant={statusBadgeVariant(member.status)}>
                        {membershipStatusLabels(member.status)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      {new Date(member.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-3 text-right align-top">
                      {canWrite ? (
                        <RemoveMemberButton
                          orgSlug={session.organizationSlug}
                          id={member.id}
                          kind="member"
                          disabled={member.userId === session.userId}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}

                {invitations.map((invitation) => (
                  <tr key={invitation.id} className="border-b last:border-0 hover:bg-background">
                    <td className="px-5 py-3 align-top">
                      <p className="font-semibold text-foreground">{invitation.email}</p>
                      <p className="mt-0.5 text-xs text-faint">Pending invitation</p>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge variant={roleBadgeVariant(invitation.role)}>
                        {membershipRoleLabel(invitation.role)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge variant="neutral">Invited</Badge>
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      Expires {new Date(invitation.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="px-3 py-3 text-right align-top">
                      {canWrite ? (
                        <RemoveMemberButton
                          orgSlug={session.organizationSlug}
                          id={invitation.id}
                          kind="invitation"
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
