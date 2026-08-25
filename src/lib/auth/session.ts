import { getServerSession } from 'next-auth';
import { notFound, redirect } from 'next/navigation';

import type { MembershipRole } from '@/generated/prisma/client';
import { authOptions } from '@/lib/auth/options';
import { activeMemberships, type ActiveOrganization } from '@/lib/auth/service';
import { withTenantRepository } from '@/server/db';
import type { Permission } from '@/server/permissions/permissions';

export type SessionContext = Readonly<{
  userId: string;
  organizationId: string;
  organizationSlug: string;
  role: MembershipRole;
}>;

export function membershipRoleLabel(role: SessionContext['role']): string {
  return role === 'RESPONDER'
    ? 'Team Member'
    : role === 'VIEWER'
      ? 'Read Only'
      : role.slice(0, 1) + role.slice(1).toLowerCase();
}

export function organizationOptions(organizations: readonly ActiveOrganization[]) {
  return organizations.map((organization) => ({
    slug: organization.slug,
    role: membershipRoleLabel(organization.role),
  }));
}

export async function getSessionContext(): Promise<SessionContext | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user?.id || !user.organizationId || !user.organizationSlug || !user.role)
    return null;
  return {
    userId: user.id,
    organizationId: user.organizationId,
    organizationSlug: user.organizationSlug,
    role: user.role,
  };
}

export async function requireSessionContext(): Promise<SessionContext> {
  const context = await getSessionContext();
  if (!context) redirect('/sign-in');
  try {
    await withTenantRepository(context, 'workspace:read', async () => undefined);
  } catch {
    redirect('/sign-in');
  }
  return context;
}

/**
 * Resolves a route tenant from the signed-in user's active memberships. The
 * route slug is never trusted on its own; it only selects an already-authorized
 * organization for this session.
 */
export async function resolveSessionOrganization(
  organizationSlug: string,
): Promise<SessionContext & { organizations: ActiveOrganization[] }> {
  const session = await getSessionContext();
  if (!session) redirect('/sign-in');
  return resolveUserOrganization(session.userId, organizationSlug);
}

/**
 * Resolves a route tenant from an authenticated user's active memberships.
 * Keeping this identity lookup separate from session retrieval makes page
 * loaders testable without replacing Next.js request internals.
 */
export async function resolveUserOrganization(
  userId: string,
  organizationSlug: string,
): Promise<SessionContext & { organizations: ActiveOrganization[] }> {
  const organizations = await activeMemberships(userId);
  const organization = organizations.find((item) => item.slug === organizationSlug);
  if (!organization) notFound();
  return {
    userId,
    organizationId: organization.id,
    organizationSlug: organization.slug,
    role: organization.role,
    organizations,
  };
}

/** Reuse the verified Auth.js context for a single tenant transaction per page/query. */
export async function withSessionRepository<Result>(
  permission: Permission,
  callback: Parameters<typeof withTenantRepository<Result>>[2],
): Promise<Result> {
  const context = await getSessionContext();
  if (!context) redirect('/sign-in');
  return withTenantRepository(context, permission, callback);
}
