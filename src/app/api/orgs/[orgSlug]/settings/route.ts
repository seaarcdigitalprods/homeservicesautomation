import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import {
  createSettingsRepository,
  type SettingsInput,
} from '@/server/db/settings-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

const settingsSchema = z.object({
  companyName: z.string(),
  logoUrl: z.string().nullish(),
  timezone: z.string().min(1),
  businessHours: z.record(z.string(), z.unknown()),
  serviceTypes: z.array(z.string()),
  voiceAiEnabled: z.boolean(),
  voiceAiProvider: z.string().min(1),
  voiceAiModel: z.string().min(1),
  voiceAiSystemPrompt: z.string().nullish(),
  emergencyKeywords: z.array(z.string()),
  onCallTechMembershipId: z.string().nullish(),
  defaultLaborRate: z.coerce.number().min(0),
  defaultMarkupPercent: z.coerce.number().min(0),
  defaultTaxRate: z.coerce.number().min(0),
  estimateValidityDays: z.number().int().min(1),
  smsAutoReplyEnabled: z.boolean(),
  smsAutoReplyMessage: z.string().nullish(),
  fromPhone: z.string().nullish(),
  fromEmail: z.string().nullish(),
  emailProvider: z.string().min(1),
  brandVoice: z.string().nullish(),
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
  if (!hasPermission(org.role, 'settings:read')) {
    return jsonError(403, 'You do not have permission to view settings.');
  }

  const repo = createSettingsRepository();
  const settings = await repo.getSettings(org.userId, org.organizationId);
  return NextResponse.json({ ok: true, settings });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'settings:write')) {
    return jsonError(403, 'You do not have permission to update settings.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid settings payload.');
  }
  const data = parsed.data;
  const input: SettingsInput = {
    companyName: data.companyName,
    logoUrl: data.logoUrl ?? null,
    timezone: data.timezone,
    businessHours: data.businessHours,
    serviceTypes: data.serviceTypes,
    voiceAiEnabled: data.voiceAiEnabled,
    voiceAiProvider: data.voiceAiProvider,
    voiceAiModel: data.voiceAiModel,
    voiceAiSystemPrompt: data.voiceAiSystemPrompt ?? null,
    emergencyKeywords: data.emergencyKeywords,
    onCallTechMembershipId: data.onCallTechMembershipId ?? null,
    defaultLaborRate: data.defaultLaborRate,
    defaultMarkupPercent: data.defaultMarkupPercent,
    defaultTaxRate: data.defaultTaxRate,
    estimateValidityDays: data.estimateValidityDays,
    smsAutoReplyEnabled: data.smsAutoReplyEnabled,
    smsAutoReplyMessage: data.smsAutoReplyMessage ?? null,
    fromPhone: data.fromPhone ?? null,
    fromEmail: data.fromEmail ?? null,
    emailProvider: data.emailProvider,
    brandVoice: data.brandVoice ?? null,
  };

  const repo = createSettingsRepository();
  const settings = await repo.saveSettings(org.userId, org.organizationId, input);
  return NextResponse.json({ ok: true, settings });
}
