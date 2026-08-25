import { Prisma } from '@/generated/prisma/client';
import type { MembershipRole, MembershipStatus } from '@/generated/prisma/client';
import { withTenantRepository } from '@/server/db';

/**
 * Team management repository. The `memberships` table is RLS-locked to the
 * signed-in user's own row (`user_id = app.user_id`), so enumerating or
 * mutating other members cannot go through the runtime Prisma client directly.
 * Instead, the `team_list_members` / `team_remove_member` SECURITY DEFINER
 * functions (provisioned in migration 20260825000001) read and update
 * memberships as the auth provisioner. Pending invites live on the
 * `invitations` table, which uses the standard org-scoped RLS policy and is
 * fully readable/writable from the tenant transaction.
 *
 * Every method runs inside a {@link withTenantRepository} transaction that
 * resolves the caller's active membership and gates on the relevant permission.
 */

export type TeamMember = {
  id: string;
  userId: string;
  email: string;
  name: string | null;
  role: MembershipRole;
  status: MembershipStatus;
  createdAt: string;
};

export type PendingInvitation = {
  id: string;
  email: string;
  role: MembershipRole;
  createdAt: string;
  expiresAt: string;
};

export type TeamRoster = {
  members: TeamMember[];
  invitations: PendingInvitation[];
};

export type MemberOption = {
  id: string;
  label: string;
};

export type CreatedInvitation = {
  id: string;
  email: string;
  expiresAt: string;
};

export type InviteResult =
  | { ok: true; invitation: CreatedInvitation }
  | { ok: false; error: string };

type TeamMemberRow = {
  membership_id: string;
  user_id: string;
  email: string;
  name: string | null;
  membership_role: string;
  membership_status: string;
  created_at: Date;
};

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function toTeamMember(row: TeamMemberRow): TeamMember {
  return {
    id: row.membership_id,
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.membership_role as MembershipRole,
    status: row.membership_status as MembershipStatus,
    createdAt: row.created_at.toISOString(),
  };
}

export interface TeamRepository {
  listTeam(userId: string, organizationId: string): Promise<TeamRoster>;
  listLinkableMemberships(userId: string, organizationId: string): Promise<MemberOption[]>;
  inviteMember(
    userId: string,
    organizationId: string,
    email: string,
    role: MembershipRole,
  ): Promise<InviteResult>;
  removeMember(
    userId: string,
    organizationId: string,
    membershipId: string,
  ): Promise<boolean>;
  revokeInvitation(
    userId: string,
    organizationId: string,
    invitationId: string,
  ): Promise<boolean>;
}

/**
 * Build a {@link TeamRepository} that persists through the base Prisma client
 * via tenant transactions. Holds no mutable state; call once per request.
 */
export function createTeamRepository(): TeamRepository {
  return {
    async listTeam(userId, organizationId) {
      return withTenantRepository({ userId, organizationId }, 'team:read', async (repo) => {
        const memberRows = await repo.db.$queryRaw<TeamMemberRow[]>`
          SELECT membership_id, user_id, email, name, membership_role, membership_status, created_at
          FROM team_list_members(${repo.organizationId}::uuid)
        `;
        const invitations = await repo.db.invitation.findMany({
          where: { organizationId: repo.organizationId, status: 'PENDING' },
          orderBy: { createdAt: 'desc' },
        });
        return {
          members: memberRows.map(toTeamMember),
          invitations: invitations.map((invitation) => ({
            id: invitation.id,
            email: invitation.email,
            role: invitation.role,
            createdAt: invitation.createdAt.toISOString(),
            expiresAt: invitation.expiresAt.toISOString(),
          })),
        };
      });
    },

    async listLinkableMemberships(userId, organizationId) {
      return withTenantRepository({ userId, organizationId }, 'settings:read', async (repo) => {
        const rows = await repo.db.$queryRaw<TeamMemberRow[]>`
          SELECT membership_id, user_id, email, name, membership_role, membership_status, created_at
          FROM team_list_members(${repo.organizationId}::uuid)
        `;
        return rows
          .filter((row) => row.membership_status === 'ACTIVE')
          .map((row) => ({ id: row.membership_id, label: row.name ?? row.email }));
      });
    },

    async inviteMember(userId, organizationId, email, role) {
      return withTenantRepository({ userId, organizationId }, 'team:write', async (repo) => {
        const existing = await repo.db.invitation.findFirst({
          where: { organizationId: repo.organizationId, email, status: 'PENDING' },
          select: { id: true },
        });
        if (existing) {
          return { ok: false, error: 'An invitation is already pending for this email.' };
        }

        const memberRows = await repo.db.$queryRaw<TeamMemberRow[]>`
          SELECT membership_id, user_id, email, name, membership_role, membership_status, created_at
          FROM team_list_members(${repo.organizationId}::uuid)
        `;
        const alreadyMember = memberRows.some(
          (row) => row.email.toLowerCase() === email.toLowerCase(),
        );
        if (alreadyMember) {
          return { ok: false, error: 'This person is already a team member.' };
        }

        const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
        const invitation = await repo.db.invitation.create({
          data: {
            organizationId: repo.organizationId,
            email,
            role,
            inviterId: repo.userId,
            expiresAt,
            status: 'PENDING',
          },
          select: { id: true, email: true, expiresAt: true },
        });
        return {
          ok: true,
          invitation: {
            id: invitation.id,
            email: invitation.email,
            expiresAt: invitation.expiresAt.toISOString(),
          },
        };
      });
    },

    async removeMember(userId, organizationId, membershipId) {
      return withTenantRepository({ userId, organizationId }, 'team:write', async (repo) => {
        const result = await repo.db.$queryRaw<{ ok: boolean }[]>`
          SELECT team_remove_member(${repo.organizationId}::uuid, ${membershipId}::uuid) AS ok
        `;
        return result[0]?.ok === true;
      });
    },

    async revokeInvitation(userId, organizationId, invitationId) {
      return withTenantRepository({ userId, organizationId }, 'team:write', async (repo) => {
        const updated = await repo.db.invitation.updateMany({
          where: {
            organizationId: repo.organizationId,
            id: invitationId,
            status: 'PENDING',
          },
          data: { status: 'REVOKED' },
        });
        return updated.count === 1;
      });
    },
  };
}

/** Roles an operator may grant when inviting a new teammate. */
export const INVITE_ROLES: readonly { value: MembershipRole; label: string }[] = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'DISPATCHER', label: 'Dispatcher' },
  { value: 'TECHNICIAN', label: 'Technician' },
];

export function membershipStatusLabels(status: MembershipStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'Active';
    case 'INVITED':
      return 'Invited';
    case 'SUSPENDED':
      return 'Suspended';
    case 'REMOVED':
      return 'Removed';
    default:
      return status;
  }
}
