import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import { createCampaignRepository } from '@/server/db/campaign-repository';
import type { CampaignFilterCriteria } from '@/server/services/campaigns';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  type: z.enum(['REVIEW_REQUEST', 'SEASONAL_MAINTENANCE', 'RE_ENGAGEMENT', 'CUSTOM']),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).nullish(),
  templateId: z.uuid().nullish(),
  filterCriteria: z
    .object({
      tags: z.array(z.string().trim().min(1)).optional(),
      serviceType: z.string().trim().min(1).optional(),
      lastJobAfter: z.string().trim().min(1).optional(),
      lastJobBefore: z.string().trim().min(1).optional(),
      excludeDoNotContact: z.boolean().optional(),
    })
    .optional(),
  scheduledAt: z.string().datetime().nullish(),
  status: z.enum(['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PAUSED']).optional(),
});

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

/** Build a {@link CampaignFilterCriteria} from query string parameters. */
function filterFromQuery(url: URL): CampaignFilterCriteria {
  const filter: CampaignFilterCriteria = {};
  const tagsParam = url.searchParams.get('tags');
  if (tagsParam) {
    filter.tags = tagsParam
      .split(',')
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
  }
  const serviceType = url.searchParams.get('serviceType');
  if (serviceType) filter.serviceType = serviceType;
  const lastJobAfter = url.searchParams.get('lastJobAfter');
  if (lastJobAfter) filter.lastJobAfter = lastJobAfter;
  const lastJobBefore = url.searchParams.get('lastJobBefore');
  if (lastJobBefore) filter.lastJobBefore = lastJobBefore;
  filter.excludeDoNotContact = url.searchParams.get('excludeDoNotContact') === 'false' ? false : true;
  return filter;
}

/**
 * Campaigns API.
 *
 * - `GET` (no query) → list campaigns for the organization.
 * - `GET ?previewRecipients=1` → resolve the recipient filter to a total count
 *   and sample (used by the campaign builder preview step).
 * - `POST` → create a campaign (DRAFT by default, SCHEDULED when `scheduledAt`
 *   is supplied).
 */
export async function GET(
  request: Request,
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
  if (!hasPermission(org.role, 'campaigns:read')) {
    return jsonError(403, 'You do not have permission to view campaigns.');
  }

  const url = new URL(request.url);
  const repo = createCampaignRepository();

  if (url.searchParams.get('previewRecipients') === '1') {
    const filter = filterFromQuery(url);
    const preview = await repo.previewRecipients(org.userId, org.organizationId, filter);
    return NextResponse.json({ ok: true, ...preview });
  }

  const campaigns = await repo.listCampaigns(org.userId, org.organizationId);
  return NextResponse.json({ ok: true, campaigns });
}

export async function POST(
  request: Request,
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
  if (!hasPermission(org.role, 'campaigns:write')) {
    return jsonError(403, 'You do not have permission to create campaigns.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, parsed.error.issues[0]?.message ?? 'Invalid campaign details.');
  }
  const data = parsed.data;

  const repo = createCampaignRepository();
  const campaign = await repo.createCampaign(org.userId, {
    organizationId: org.organizationId,
    type: data.type,
    name: data.name,
    description: data.description ?? null,
    templateId: data.templateId ?? null,
    filterCriteria: data.filterCriteria ?? {},
    scheduledAt: data.scheduledAt ? new Date(data.scheduledAt) : null,
    status: data.status,
  });

  return NextResponse.json({ ok: true, campaign }, { status: 201 });
}
