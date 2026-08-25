import { NextResponse } from 'next/server';
import { z } from 'zod';

import type { MembershipRole } from '@/generated/prisma/client';
import { createInvitationCapability, normalizeEmail } from '@/lib/auth/service';
import { hasPermission } from '@/server/permissions/permissions';
import {
  createTeamRepository,
  INVITE_ROLES,
} from '@/server/db/team-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

const inviteSchema = z.object({
  email: z.string().min(1).email().transform(normalizeEmail),
  role: z.enum(INVITE_ROLES.map((entry) => entry.value) as [MembershipRole, ...MembershipRole[]]),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'team:read')) {
    return jsonError(403, 'You do not have permission to view the team.');
  }

  const repo = createTeamRepository();
  const roster = await repo.listTeam(org.userId, org.organizationId);
  return NextResponse.json({ ok: true, ...roster });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'team:write')) {
    return jsonError(403, 'You do not have permission to invite team members.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Please enter a valid email and role.');
  }
  const { email, role } = parsed.data;

  const repo = createTeamRepository();
  const result = await repo.inviteMember(org.userId, org.organizationId, email, role);
  if (!result.ok) {
    return jsonError(409, result.error);
  }

  // Adapt the foundation invitation workflow: mint the one-time capability
  // token and deliver the accept link (demo mailbox in DEMO_MODE).
  await createInvitationCapability({
    id: result.invitation.id,
    email: result.invitation.email,
    expiresAt: new Date(result.invitation.expiresAt),
  });

  return NextResponse.json({ ok: true, invitation: result.invitation }, { status: 201 });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'team:write')) {
    return jsonError(403, 'You do not have permission to remove team members.');
  }

  const { searchParams } = new URL(request.url);
  const kind = searchParams.get('kind');
  const id = searchParams.get('id');
  if (!id) {
    return jsonError(400, 'Missing member or invitation id.');
  }

  const repo = createTeamRepository();
  if (kind === 'invitation') {
    const ok = await repo.revokeInvitation(org.userId, org.organizationId, id);
    if (!ok) return jsonError(404, 'This invitation could not be found.');
    return NextResponse.json({ ok: true });
  }

  try {
    const ok = await repo.removeMember(org.userId, org.organizationId, id);
    if (!ok) return jsonError(404, 'This team member could not be found.');
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to remove member.';
    return jsonError(
      /last owner/i.test(message) ? 409 : 400,
      /last owner/i.test(message) ? 'You cannot remove the last owner.' : message,
    );
  }
}
