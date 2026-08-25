import type {
  CommunicationChannel,
  CommunicationType,
} from '@/generated/prisma/enums';

import type { CampaignType, CampaignStatus } from '@/generated/prisma/enums';

export type { CampaignStatus, CampaignType } from '@/generated/prisma/enums';

import type { CommunicationDeps } from './communications';
import {
  buildIdempotencyKey,
  dispatchTemplatedMessage,
  resolveTemplate,
  type CommunicationTemplateRecord,
  type TemplateVariables,
} from './communications';

// ---------------------------------------------------------------------------
// Persistence boundary
// ---------------------------------------------------------------------------

export type CampaignRecord = {
  id: string;
  organizationId: string;
  type: CampaignType;
  status: CampaignStatus;
  name: string;
  description: string | null;
  templateId: string | null;
  filterCriteria: CampaignFilterCriteria;
  scheduledAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  totalRecipients: number;
  sentCount: number;
  createdAt: Date;
};

export type CampaignFilterCriteria = {
  /** Match customers tagged with any of these labels. */
  tags?: string[];
  /** Match customers whose last job matched this service type. */
  serviceType?: string;
  /** ISO date string; match customers with a job completed on/after this date. */
  lastJobAfter?: string;
  /** ISO date string; match customers whose last job was before this date. */
  lastJobBefore?: string;
  /** Exclude do-not-contact customers (default `true`). */
  excludeDoNotContact?: boolean;
};

export type CampaignRecipient = {
  customerId: string;
  customerName: string;
  phone: string | null;
  email: string | null;
};

export type CampaignCompanyBranding = {
  name: string;
  fromPhone: string | null;
  fromEmail: string | null;
  /** Optional review link injected into REVIEW_REQUEST campaign templates. */
  reviewLink?: string | null;
};

export type CreateCampaignInput = {
  organizationId: string;
  type: CampaignType;
  name: string;
  description?: string | null;
  templateId?: string | null;
  filterCriteria?: CampaignFilterCriteria;
  scheduledAt?: Date | null;
};

export type UpdateCampaignStatusInput = Partial<{
  status: CampaignStatus;
  startedAt: Date | null;
  completedAt: Date | null;
  totalRecipients: number;
  sentCount: number;
}>;

/**
 * Repository contract for the campaign engine. The service depends on this
 * interface (not on Prisma) so recipient resolution and send accounting are
 * fully unit-testable with an in-memory fake.
 */
export interface CampaignRepository {
  createCampaign(input: CreateCampaignInput): Promise<CampaignRecord>;
  getCampaign(organizationId: string, campaignId: string): Promise<CampaignRecord | null>;
  updateCampaignStatus(id: string, patch: UpdateCampaignStatusInput): Promise<CampaignRecord>;
  listCampaigns(organizationId: string): Promise<CampaignRecord[]>;
  findTemplate(
    organizationId: string,
    templateId: string,
  ): Promise<CommunicationTemplateRecord | null>;
  resolveRecipients(
    organizationId: string,
    filter: CampaignFilterCriteria,
  ): Promise<CampaignRecipient[]>;
}

export type CampaignDeps = CommunicationDeps & {
  campaignRepo: CampaignRepository;
};

// ---------------------------------------------------------------------------
// Campaign type → communication type
// ---------------------------------------------------------------------------

/**
 * Map a campaign type onto the CommunicationType recorded for each send.
 * `CUSTOM` campaigns record as `MANUAL` since there is no dedicated enum value.
 */
export function mapCampaignTypeToCommunicationType(
  type: CampaignType,
): CommunicationType {
  switch (type) {
    case 'REVIEW_REQUEST':
      return 'REVIEW_REQUEST';
    case 'SEASONAL_MAINTENANCE':
      return 'SEASONAL_MAINTENANCE';
    case 'RE_ENGAGEMENT':
      return 'RE_ENGAGEMENT';
    case 'CUSTOM':
    default:
      return 'MANUAL';
  }
}

// ---------------------------------------------------------------------------
// Default campaign templates
// ---------------------------------------------------------------------------

const DEFAULT_CAMPAIGN_TEMPLATES: Record<
  CampaignType,
  { name: string; subject: string | null; body: string }
> = {
  REVIEW_REQUEST: {
    name: 'Review request',
    subject: null,
    body: 'Hi {{customerName}}, thanks again for choosing {{companyName}}. A quick review helps us a lot: {{reviewLink}}',
  },
  SEASONAL_MAINTENANCE: {
    name: 'Seasonal tune-up offer',
    subject: null,
    body: 'Hi {{customerName}}, it is tune-up season at {{companyName}}. Reply to book your maintenance visit and keep things running smoothly.',
  },
  RE_ENGAGEMENT: {
    name: 'Re-engagement',
    subject: null,
    body: 'Hi {{customerName}}, we have not seen you at {{companyName}} in a while. Reply to schedule a visit and we will take care of you.',
  },
  CUSTOM: {
    name: 'Custom message',
    subject: null,
    body: 'Hi {{customerName}}, this is {{companyName}}. {{message}}',
  },
};

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

/** Create a campaign in DRAFT status. */
export async function createCampaign(
  deps: CampaignDeps,
  input: CreateCampaignInput,
): Promise<CampaignRecord> {
  return deps.campaignRepo.createCampaign({
    organizationId: input.organizationId,
    type: input.type,
    name: input.name,
    description: input.description ?? null,
    templateId: input.templateId ?? null,
    filterCriteria: input.filterCriteria ?? {},
    scheduledAt: input.scheduledAt ?? null,
  });
}

/** Transition a RUNNING campaign to PAUSED. No-op for other statuses. */
export async function pauseCampaign(
  deps: CampaignDeps,
  organizationId: string,
  campaignId: string,
): Promise<CampaignRecord | null> {
  const campaign = await deps.campaignRepo.getCampaign(organizationId, campaignId);
  if (!campaign || campaign.status !== 'RUNNING') return campaign ?? null;
  return deps.campaignRepo.updateCampaignStatus(campaignId, { status: 'PAUSED' });
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

export type CampaignSendOutcome = {
  customerId: string;
  channel: CommunicationChannel;
  dispatched: boolean;
  skipped: boolean;
  error?: string;
};

export type CampaignRunResult = {
  campaignId: string;
  status: CampaignStatus;
  totalRecipients: number;
  sentCount: number;
  skippedCount: number;
  outcomes: CampaignSendOutcome[];
};

/**
 * Execute a campaign end to end:
 *   - resolve recipients from the filter criteria (excluding do-not-contact);
 *   - render the configured (or default) template per recipient;
 *   - dispatch through the idempotent communication engine, scoped to the
 *     campaign id so a re-run never double-sends;
 *   - account sent vs. skipped and flip the campaign to COMPLETED.
 *
 * A campaign whose template targets a channel a recipient lacks contact info
 * for is skipped for that recipient (not counted as a failure).
 */
export async function runCampaign(
  deps: CampaignDeps,
  input: { organizationId: string; campaignId: string; company: CampaignCompanyBranding },
): Promise<CampaignRunResult> {
  const campaign = await deps.campaignRepo.getCampaign(
    input.organizationId,
    input.campaignId,
  );
  if (!campaign) {
    throw new Error('Campaign not found.');
  }
  if (campaign.status === 'COMPLETED') {
    return {
      campaignId: campaign.id,
      status: campaign.status,
      totalRecipients: campaign.totalRecipients,
      sentCount: campaign.sentCount,
      skippedCount: 0,
      outcomes: [],
    };
  }

  const communicationType = mapCampaignTypeToCommunicationType(campaign.type);

  // Resolve the template + channel once.
  const storedTemplate = campaign.templateId
    ? await deps.campaignRepo.findTemplate(input.organizationId, campaign.templateId)
    : null;
  const channel: CommunicationChannel = storedTemplate?.channel ?? 'SMS';
  const template =
    storedTemplate && storedTemplate.isActive
      ? { name: storedTemplate.name, subject: storedTemplate.subject, body: storedTemplate.body }
      : DEFAULT_CAMPAIGN_TEMPLATES[campaign.type];

  await deps.campaignRepo.updateCampaignStatus(campaign.id, {
    status: 'RUNNING',
    startedAt: new Date(),
  });

  const recipients = await deps.campaignRepo.resolveRecipients(
    input.organizationId,
    campaign.filterCriteria,
  );
  await deps.campaignRepo.updateCampaignStatus(campaign.id, {
    totalRecipients: recipients.length,
  });

  const outcomes: CampaignSendOutcome[] = [];
  let sentCount = 0;
  let skippedCount = 0;

  for (const recipient of recipients) {
    const contact = channel === 'EMAIL' ? recipient.email : recipient.phone;
    if (!contact) {
      skippedCount += 1;
      outcomes.push({
        customerId: recipient.customerId,
        channel,
        dispatched: false,
        skipped: true,
      });
      continue;
    }

    const variables: TemplateVariables = {
      customerName: recipient.customerName,
      companyName: input.company.name,
      reviewLink: input.company.reviewLink ?? null,
    };

    const outcome = await dispatchTemplatedMessage(deps, {
      organizationId: input.organizationId,
      customerId: recipient.customerId,
      scope: campaign.id,
      jobId: null,
      type: communicationType,
      channel,
      to: contact,
      from: channel === 'EMAIL' ? input.company.fromEmail : input.company.fromPhone,
      template,
      variables,
    });

    if (outcome.dispatched) {
      sentCount += 1;
    } else {
      skippedCount += 1;
    }
    outcomes.push({
      customerId: recipient.customerId,
      channel,
      dispatched: outcome.dispatched,
      skipped: outcome.skipped,
      error: outcome.error,
    });
  }

  const completed = await deps.campaignRepo.updateCampaignStatus(campaign.id, {
    status: 'COMPLETED',
    completedAt: new Date(),
    sentCount,
  });

  return {
    campaignId: completed.id,
    status: completed.status,
    totalRecipients: recipients.length,
    sentCount,
    skippedCount,
    outcomes,
  };
}

/**
 * Preview the recipients a campaign would target without dispatching anything.
 * Used by the campaign builder to show reach before saving.
 */
export async function previewCampaignRecipients(
  deps: CampaignDeps,
  input: { organizationId: string; filter: CampaignFilterCriteria },
): Promise<CampaignRecipient[]> {
  return deps.campaignRepo.resolveRecipients(input.organizationId, input.filter);
}

export { buildIdempotencyKey, resolveTemplate };
