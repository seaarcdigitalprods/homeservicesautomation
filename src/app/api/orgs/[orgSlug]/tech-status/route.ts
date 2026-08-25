import { NextResponse } from 'next/server';

import { hasPermission } from '@/server/permissions/permissions';
import { createCommunicationRepository } from '@/server/db/communication-repository';
import { createTechTrackingRepository } from '@/server/db/tech-tracking-repository';
import { getEmailProvider } from '@/server/providers/email';
import { getSmsProvider } from '@/server/providers/sms';
import { getActiveTechStatuses } from '@/server/services/tech-tracking';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

/**
 * Dispatcher polling endpoint for real-time technician status.
 *
 * Returns the current status of every active technician in the organization —
 * the dispatcher board polls this every 15–30s. Each entry carries the tech
 * name, status, last-updated timestamp, and the in-flight job (only when the
 * tech is `ON_SITE` or `EN_ROUTE`). Readable by any role with `schedule:read`
 * or `technicians:read` (covers DISPATCHER, TECHNICIAN, MANAGER, and above).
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
  if (
    !hasPermission(org.role, 'schedule:read') &&
    !hasPermission(org.role, 'technicians:read')
  ) {
    return jsonError(403, 'You do not have permission to view technician status.');
  }

  const statuses = await getActiveTechStatuses(
    {
      repo: createTechTrackingRepository(),
      communications: {
        sms: getSmsProvider(),
        email: getEmailProvider(),
        repo: createCommunicationRepository(),
      },
    },
    org.userId,
    org.organizationId,
  );
  return NextResponse.json({ ok: true, statuses });
}
