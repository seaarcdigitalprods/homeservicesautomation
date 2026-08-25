import { NextResponse } from 'next/server';
import { z } from 'zod';

import { boundedJson } from '@/lib/auth/request-guard';
import { hasPermission } from '@/server/permissions/permissions';
import { createCommunicationRepository } from '@/server/db/communication-repository';
import { createTechTrackingRepository } from '@/server/db/tech-tracking-repository';
import { getEmailProvider } from '@/server/providers/email';
import { getSmsProvider } from '@/server/providers/sms';
import { updateTechStatus } from '@/server/services/tech-tracking';

import { resolveOrgForApi } from '../../../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

const updateStatusSchema = z.object({
  status: z.enum(['OFFLINE', 'AVAILABLE', 'EN_ROUTE', 'ON_SITE', 'ON_BREAK']),
});

/**
 * Technician status update endpoint.
 *
 * Technicians (or dispatchers on their behalf) PATCH their real-time status here.
 * Authorization:
 *   - roles with `technicians:write` (OWNER/ADMIN/MANAGER/DISPATCHER) may set any
 *     technician's status;
 *   - the `TECHNICIAN` role may update only the technician row linked to their own
 *     membership (self-service).
 *
 * On a transition *into* `EN_ROUTE`, the service fires the `tech.en_route` ETA
 * notification to the customer of the tech's active job (idempotent — the
 * communication engine de-duplicates repeated transitions).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string; techId: string }> },
) {
  const { orgSlug, techId } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(
      org.status,
      org.status === 401 ? 'Sign in required.' : 'Organization not found.',
    );
  }

  const repo = createTechTrackingRepository();
  let canUpdate = hasPermission(org.role, 'technicians:write');
  if (!canUpdate && org.role === 'TECHNICIAN') {
    canUpdate = await repo.isTechnicianOwnedByUser(
      org.userId,
      org.organizationId,
      techId,
    );
  }
  if (!canUpdate) {
    return jsonError(403, 'You do not have permission to update this technician status.');
  }

  let body: unknown;
  try {
    body = await boundedJson(request);
  } catch {
    return jsonError(400, 'Invalid request body.');
  }
  const parsed = updateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid status.');
  }

  const result = await updateTechStatus(
    {
      repo,
      communications: {
        sms: getSmsProvider(),
        email: getEmailProvider(),
        repo: createCommunicationRepository(),
      },
    },
    {
      userId: org.userId,
      organizationId: org.organizationId,
      technicianId: techId,
      status: parsed.data.status,
    },
  );
  if (!result.ok || !result.status) {
    return jsonError(404, 'Technician not found.');
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    notification: result.notification,
  });
}
