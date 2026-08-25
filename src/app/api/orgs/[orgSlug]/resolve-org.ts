import type { MembershipRole } from '@/generated/prisma/enums';
import { activeMemberships } from '@/lib/auth/service';
import { getSessionContext } from '@/lib/auth/session';

/**
 * Resolve the route tenant for an API request from the signed-in user's active
 * memberships — the route slug is never trusted on its own. Unlike the page
 * helper `resolveSessionOrganization`, this returns a structured result instead
 * of redirecting/notFound-ing so route handlers can emit proper HTTP status
 * codes (401 unauthenticated vs 404 unknown tenant).
 */
export type ResolveOrgResult =
  | { status: 401 }
  | { status: 404 }
  | { status: 200; userId: string; organizationId: string; role: MembershipRole };

export async function resolveOrgForApi(
  organizationSlug: string,
): Promise<ResolveOrgResult> {
  const session = await getSessionContext();
  if (!session) return { status: 401 };

  const memberships = await activeMemberships(session.userId);
  const membership = memberships.find((item) => item.slug === organizationSlug);
  if (!membership) return { status: 404 };

  return {
    status: 200,
    userId: session.userId,
    organizationId: membership.id,
    role: membership.role,
  };
}
