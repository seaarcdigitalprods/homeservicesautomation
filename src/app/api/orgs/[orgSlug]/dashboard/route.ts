import { NextResponse } from 'next/server';

import { hasPermission } from '@/server/permissions/permissions';
import { createDashboardRepository } from '@/server/db/dashboard-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

/**
 * Dashboard aggregate API. Returns the KPIs and chart series for the resolved
 * organization. Gated on `workspace:read` (the baseline dashboard permission)
 * so every role that can reach the dashboard route can read its summary.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(
      org.status,
      org.status === 401 ? 'Sign in required.' : 'Organization not found.',
    );
  }
  if (!hasPermission(org.role, 'workspace:read')) {
    return jsonError(403, 'You do not have permission to view this dashboard.');
  }

  const repo = createDashboardRepository();
  const data = await repo.getDashboardData(org.userId, org.organizationId);
  return NextResponse.json({ ok: true, ...data });
}
