import { describe, expect, it } from 'vitest';

import { TestEmailProvider } from '@/server/providers/email';
import { TestSmsProvider } from '@/server/providers/sms';

import {
  createCampaign,
  mapCampaignTypeToCommunicationType,
  pauseCampaign,
  previewCampaignRecipients,
  runCampaign,
  type CampaignDeps,
  type CampaignFilterCriteria,
  type CampaignRecipient,
  type CampaignRecord,
  type CampaignRepository,
  type CreateCampaignInput,
  type UpdateCampaignStatusInput,
} from './campaigns';

import type {
  CommunicationRecord,
  CommunicationRepository,
  CommunicationTemplateRecord,
  ConversationSummary,
  CreateCommunicationInput,
  UpdateCommunicationResultInput,
} from './communications';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

const ORG_ID = '00000000-0000-0000-0000-000000000001';
const COMPANY = {
  name: 'ABC Heating & Cooling',
  fromPhone: '+15035550000',
  fromEmail: 'hello@abchvac.com',
  reviewLink: 'https://abc-hvac.com/r',
};

function makeRecipient(
  id: string,
  overrides: Partial<CampaignRecipient> = {},
): CampaignRecipient {
  return {
    customerId: id,
    customerName: `Customer ${id.slice(-1)}`,
    phone: `+1503555000${id.slice(-1)}`,
    email: `customer${id.slice(-1)}@example.com`,
    ...overrides,
  };
}

class FakeCampaignRepository implements CampaignRepository {
  campaigns: CampaignRecord[] = [];
  recipients: CampaignRecipient[] = [];
  templates: CommunicationTemplateRecord[] = [];
  private counter = 0;

  async createCampaign(input: CreateCampaignInput): Promise<CampaignRecord> {
    const id = `campaign-${++this.counter}`;
    const record: CampaignRecord = {
      id,
      organizationId: input.organizationId,
      type: input.type,
      status: 'DRAFT',
      name: input.name,
      description: input.description ?? null,
      templateId: input.templateId ?? null,
      filterCriteria: input.filterCriteria ?? {},
      scheduledAt: input.scheduledAt ?? null,
      startedAt: null,
      completedAt: null,
      totalRecipients: 0,
      sentCount: 0,
      createdAt: new Date(),
    };
    this.campaigns.push(record);
    return record;
  }

  async getCampaign(organizationId: string, campaignId: string): Promise<CampaignRecord | null> {
    return (
      this.campaigns.find(
        (c) => c.id === campaignId && c.organizationId === organizationId,
      ) ?? null
    );
  }

  async updateCampaignStatus(
    id: string,
    patch: UpdateCampaignStatusInput,
  ): Promise<CampaignRecord> {
    const existing = this.campaigns.find((c) => c.id === id);
    if (!existing) throw new Error(`campaign ${id} not found`);
    const updated: CampaignRecord = {
      ...existing,
      status: patch.status ?? existing.status,
      startedAt: patch.startedAt !== undefined ? patch.startedAt : existing.startedAt,
      completedAt: patch.completedAt !== undefined ? patch.completedAt : existing.completedAt,
      totalRecipients: patch.totalRecipients ?? existing.totalRecipients,
      sentCount: patch.sentCount ?? existing.sentCount,
    };
    this.campaigns[this.campaigns.indexOf(existing)] = updated;
    return updated;
  }

  async listCampaigns(organizationId: string): Promise<CampaignRecord[]> {
    return this.campaigns.filter((c) => c.organizationId === organizationId);
  }

  async findTemplate(
    _organizationId: string,
    templateId: string,
  ): Promise<CommunicationTemplateRecord | null> {
    return this.templates.find((t) => t.id === templateId) ?? null;
  }

  async resolveRecipients(
    _organizationId: string,
    filter: CampaignFilterCriteria,
  ): Promise<CampaignRecipient[]> {
    let result = this.recipients;
    if (filter.tags && filter.tags.length > 0) {
      // The fake tags recipients by name suffix for a deterministic test match.
      result = result.filter((r) => filter.tags!.some((tag) => r.customerName.includes(tag)));
    }
    if (filter.excludeDoNotContact !== false) {
      result = result.filter((r) => !r.customerName.includes('DNC'));
    }
    return result;
  }
}

class FakeCommunicationRepository implements CommunicationRepository {
  communications: CommunicationRecord[] = [];
  private counter = 0;

  async getOrganizationBranding(_organizationId: string) {
    return { name: 'ABC Heating & Cooling', fromPhone: '+15035550000', fromEmail: 'hello@abchvac.com' };
  }

  async getCustomerContact(): Promise<{ name: string; phone: string | null; email: string | null } | null> {
    return null;
  }

  async findTemplateByType(): Promise<CommunicationTemplateRecord | null> {
    return null;
  }

  async findCommunicationByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<CommunicationRecord | null> {
    return (
      this.communications.find((c) => c.idempotencyKey === idempotencyKey) ?? null
    );
  }

  async createCommunication(input: CreateCommunicationInput): Promise<CommunicationRecord> {
    const id = `comm-${++this.counter}`;
    const record: CommunicationRecord = {
      id,
      organizationId: input.organizationId,
      customerId: input.customerId,
      jobId: input.jobId,
      channel: input.channel,
      direction: input.direction,
      type: input.type,
      subject: input.subject ?? null,
      body: input.body ?? null,
      templateUsed: input.templateUsed ?? null,
      aiGenerated: input.aiGenerated ?? false,
      externalMessageId: input.externalMessageId ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
      externalStatus: input.externalStatus ?? null,
      externalResult: input.externalResult ?? null,
      status: input.status ?? 'SENT',
      statusMetadata: input.statusMetadata ?? {},
      scheduledAt: input.scheduledAt ?? null,
      sentAt: input.sentAt ?? null,
      createdAt: new Date(),
    };
    this.communications.push(record);
    return record;
  }

  async updateCommunicationResult(
    id: string,
    patch: UpdateCommunicationResultInput,
  ): Promise<CommunicationRecord> {
    const existing = this.communications.find((c) => c.id === id);
    if (!existing) throw new Error(`communication ${id} not found`);
    const updated: CommunicationRecord = {
      ...existing,
      externalMessageId:
        patch.externalMessageId !== undefined ? patch.externalMessageId : existing.externalMessageId,
      externalStatus:
        patch.externalStatus !== undefined ? patch.externalStatus : existing.externalStatus,
      externalResult:
        patch.externalResult !== undefined ? patch.externalResult : existing.externalResult,
      status: patch.status ?? existing.status,
      statusMetadata: patch.statusMetadata ?? existing.statusMetadata,
      sentAt: patch.sentAt !== undefined ? patch.sentAt : existing.sentAt,
    };
    this.communications[this.communications.indexOf(existing)] = updated;
    return updated;
  }

  async hasReviewForCustomer(): Promise<boolean> {
    return false;
  }

  async markThreadRead(): Promise<void> {}

  async listConversations(): Promise<ConversationSummary[]> {
    return [];
  }

  async listThreadByCustomer(): Promise<CommunicationRecord[]> {
    return [];
  }

  async listTemplates(): Promise<CommunicationTemplateRecord[]> {
    return [];
  }
}

function makeDeps() {
  const sms = new TestSmsProvider();
  const email = new TestEmailProvider();
  const repo = new FakeCommunicationRepository();
  const campaignRepo = new FakeCampaignRepository();
  const deps: CampaignDeps = { sms, email, repo, campaignRepo };
  return { sms, email, repo, campaignRepo, deps };
}

// ---------------------------------------------------------------------------
// Type mapping
// ---------------------------------------------------------------------------

describe('mapCampaignTypeToCommunicationType', () => {
  it('maps campaign types to communication types', () => {
    expect(mapCampaignTypeToCommunicationType('REVIEW_REQUEST')).toBe('REVIEW_REQUEST');
    expect(mapCampaignTypeToCommunicationType('SEASONAL_MAINTENANCE')).toBe('SEASONAL_MAINTENANCE');
    expect(mapCampaignTypeToCommunicationType('RE_ENGAGEMENT')).toBe('RE_ENGAGEMENT');
    expect(mapCampaignTypeToCommunicationType('CUSTOM')).toBe('MANUAL');
  });
});

// ---------------------------------------------------------------------------
// createCampaign
// ---------------------------------------------------------------------------

describe('createCampaign', () => {
  it('creates a campaign in DRAFT status with the supplied filter', async () => {
    const { deps } = makeDeps();
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'SEASONAL_MAINTENANCE',
      name: 'Fall tune-ups',
      description: 'Pre-season outreach',
      filterCriteria: { tags: ['maintenance'], excludeDoNotContact: true },
    });
    expect(campaign.status).toBe('DRAFT');
    expect(campaign.type).toBe('SEASONAL_MAINTENANCE');
    expect(campaign.filterCriteria.tags).toEqual(['maintenance']);
    expect(campaign.templateId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// runCampaign
// ---------------------------------------------------------------------------

describe('runCampaign', () => {
  it('resolves recipients, dispatches an SMS to each, and completes the campaign', async () => {
    const { deps, campaignRepo, sms, repo } = makeDeps();
    campaignRepo.recipients = [
      makeRecipient('c1'),
      makeRecipient('c2'),
      makeRecipient('c3'),
    ];
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'SEASONAL_MAINTENANCE',
      name: 'Fall tune-ups',
    });

    const result = await runCampaign(deps, {
      organizationId: ORG_ID,
      campaignId: campaign.id,
      company: COMPANY,
    });

    expect(result.status).toBe('COMPLETED');
    expect(result.totalRecipients).toBe(3);
    expect(result.sentCount).toBe(3);
    expect(result.skippedCount).toBe(0);
    expect(sms.sent).toHaveLength(3);
    expect(sms.sent.every((m) => m.body.includes('ABC Heating & Cooling'))).toBe(true);
    expect(repo.communications).toHaveLength(3);
    expect(repo.communications.every((c) => c.type === 'SEASONAL_MAINTENANCE')).toBe(true);

    const stored = await campaignRepo.getCampaign(ORG_ID, campaign.id);
    expect(stored?.status).toBe('COMPLETED');
    expect(stored?.sentCount).toBe(3);
    expect(stored?.totalRecipients).toBe(3);
  });

  it('skips recipients without contact info for the campaign channel', async () => {
    const { deps, campaignRepo, sms } = makeDeps();
    campaignRepo.recipients = [
      makeRecipient('c1'),
      makeRecipient('c2', { phone: null, email: null }),
    ];
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'RE_ENGAGEMENT',
      name: 'We miss you',
    });

    const result = await runCampaign(deps, {
      organizationId: ORG_ID,
      campaignId: campaign.id,
      company: COMPANY,
    });

    expect(result.sentCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(sms.sent).toHaveLength(1);
  });

  it('injects the review link into REVIEW_REQUEST campaign messages', async () => {
    const { deps, campaignRepo, sms } = makeDeps();
    campaignRepo.recipients = [makeRecipient('c1')];
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'REVIEW_REQUEST',
      name: 'Review drive',
    });
    await runCampaign(deps, {
      organizationId: ORG_ID,
      campaignId: campaign.id,
      company: COMPANY,
    });
    expect(sms.last?.body).toContain('https://abc-hvac.com/r');
    expect(sms.last?.body).toContain('Customer 1');
  });

  it('uses a configured template (with its channel) when one is linked', async () => {
    const { deps, campaignRepo, sms, email } = makeDeps();
    campaignRepo.templates.push({
      id: 'tpl-email',
      organizationId: ORG_ID,
      name: 'Email re-engagement',
      type: 'RE_ENGAGEMENT',
      channel: 'EMAIL',
      subject: 'We miss you, {{customerName}}',
      body: 'Come back to {{companyName}}!',
      variables: ['customerName', 'companyName'],
      isActive: true,
    });
    campaignRepo.recipients = [makeRecipient('c1')];
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'RE_ENGAGEMENT',
      name: 'We miss you',
      templateId: 'tpl-email',
    });
    await runCampaign(deps, {
      organizationId: ORG_ID,
      campaignId: campaign.id,
      company: COMPANY,
    });
    expect(email.sent).toHaveLength(1);
    expect(sms.sent).toHaveLength(0);
    expect(email.last?.subject).toBe('We miss you, Customer 1');
  });

  it('is idempotent: a second run does not re-dispatch and reports prior counts', async () => {
    const { deps, campaignRepo, sms } = makeDeps();
    campaignRepo.recipients = [makeRecipient('c1'), makeRecipient('c2')];
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'SEASONAL_MAINTENANCE',
      name: 'Fall tune-ups',
    });
    await runCampaign(deps, { organizationId: ORG_ID, campaignId: campaign.id, company: COMPANY });
    const second = await runCampaign(deps, {
      organizationId: ORG_ID,
      campaignId: campaign.id,
      company: COMPANY,
    });

    expect(sms.sent).toHaveLength(2);
    expect(second.status).toBe('COMPLETED');
    expect(second.outcomes).toEqual([]);
    expect(second.sentCount).toBe(2);
  });

  it('throws when the campaign does not exist', async () => {
    const { deps } = makeDeps();
    await expect(
      runCampaign(deps, {
        organizationId: ORG_ID,
        campaignId: 'missing',
        company: COMPANY,
      }),
    ).rejects.toThrow('Campaign not found.');
  });
});

// ---------------------------------------------------------------------------
// pauseCampaign
// ---------------------------------------------------------------------------

describe('pauseCampaign', () => {
  it('pauses a RUNNING campaign', async () => {
    const { deps, campaignRepo } = makeDeps();
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'CUSTOM',
      name: 'One-off',
    });
    await campaignRepo.updateCampaignStatus(campaign.id, { status: 'RUNNING' });
    const paused = await pauseCampaign(deps, ORG_ID, campaign.id);
    expect(paused?.status).toBe('PAUSED');
  });

  it('leaves a DRAFT campaign unchanged', async () => {
    const { deps } = makeDeps();
    const campaign = await createCampaign(deps, {
      organizationId: ORG_ID,
      type: 'CUSTOM',
      name: 'One-off',
    });
    const result = await pauseCampaign(deps, ORG_ID, campaign.id);
    expect(result?.status).toBe('DRAFT');
  });

  it('returns null for an unknown campaign', async () => {
    const { deps } = makeDeps();
    expect(await pauseCampaign(deps, ORG_ID, 'missing')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// previewCampaignRecipients
// ---------------------------------------------------------------------------

describe('previewCampaignRecipients', () => {
  it('returns the recipients matching the filter without dispatching', async () => {
    const { deps, campaignRepo, sms } = makeDeps();
    campaignRepo.recipients = [
      makeRecipient('c1', { customerName: 'Alice maintenance' }),
      makeRecipient('c2', { customerName: 'Bob DNC' }),
      makeRecipient('c3', { customerName: 'Carol maintenance' }),
    ];
    const recipients = await previewCampaignRecipients(deps, {
      organizationId: ORG_ID,
      filter: { tags: ['maintenance'], excludeDoNotContact: true },
    });
    expect(recipients).toHaveLength(2);
    expect(recipients.every((r) => r.customerName.includes('maintenance'))).toBe(true);
    expect(sms.sent).toHaveLength(0);
  });
});
