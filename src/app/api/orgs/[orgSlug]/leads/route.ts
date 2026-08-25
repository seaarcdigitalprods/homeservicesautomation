import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import { createLeadRepository } from '@/server/db/lead-repository';
import type { LeadStatus } from '@/generated/prisma/enums';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

const LEAD_STATUSES: readonly LeadStatus[] = [
  'NEW',
  'QUALIFYING',
  'QUALIFIED',
  'SCHEDULED',
  'CONVERTED',
  'LOST',
  'SPAM',
];

const createLeadSchema = z.object({
  source: z.enum(['VOICE_CALL', 'SMS', 'WEB_FORM', 'REFERRAL', 'SOCIAL', 'OTHER']).default('WEB_FORM'),
  urgency: z.enum(['LOW', 'NORMAL', 'HIGH', 'EMERGENCY']).default('NORMAL'),
  customerName: z.string().trim().nullish(),
  customerPhone: z.string().trim().nullish(),
  customerEmail: z.string().trim().nullish(),
  customerAddress: z.string().trim().nullish(),
  serviceType: z.string().trim().nullish(),
  serviceDescription: z.string().trim().nullish(),
  notes: z.string().trim().nullish(),
});

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'leads:read')) {
    return jsonError(403, 'You do not have permission to view leads.');
  }

  const statusParam = new URL(request.url).searchParams.get('status');
  const statusFilter =
    statusParam && (LEAD_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as LeadStatus)
      : null;

  const repo = createLeadRepository();
  let leads = await repo.listLeads(org.userId, org.organizationId);
  if (statusFilter) leads = leads.filter((lead) => lead.status === statusFilter);

  return NextResponse.json({ ok: true, leads });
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
  if (!hasPermission(org.role, 'leads:write')) {
    return jsonError(403, 'You do not have permission to create leads.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }

  const parsed = createLeadSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid lead details.');
  }
  const data = parsed.data;

  const repo = createLeadRepository();
  const lead = await repo.createLead(org.userId, {
    organizationId: org.organizationId,
    source: data.source,
    urgency: data.urgency,
    customerName: data.customerName ?? null,
    customerPhone: data.customerPhone ?? null,
    customerEmail: data.customerEmail ?? null,
    customerAddress: data.customerAddress ?? null,
    serviceType: data.serviceType ?? null,
    serviceDescription: data.serviceDescription ?? null,
    notes: data.notes ?? null,
  });

  return NextResponse.json({ ok: true, lead }, { status: 201 });
}
