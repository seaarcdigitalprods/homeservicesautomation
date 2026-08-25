import { describe, expect, it } from 'vitest';

import { TestEmailProvider } from '@/server/providers/email';
import { TestSmsProvider } from '@/server/providers/sms';

import {
  buildIdempotencyKey,
  buildTemplateVariables,
  dispatchTemplatedMessage,
  formatJobAddress,
  formatJobDateTime,
  recordInboundMessage,
  renderTemplate,
  resolveTemplate,
  sendJobReminder,
  sendJobScheduledConfirmation,
  sendManualMessage,
  sendPostJobFollowup,
  sendReviewRequest,
  sendTechEnRoute,
  type CommunicationContext,
  type CommunicationRecord,
  type CommunicationRepository,
  type CommunicationTemplateRecord,
  type ConversationSummary,
  type CreateCommunicationInput,
  type DispatchParams,
  type UpdateCommunicationResultInput,
} from './communications';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

const ORG_ID = '00000000-0000-0000-0000-000000000001';
const CUSTOMER_ID = '00000000-0000-0000-0000-000000000002';
const JOB_ID = '00000000-0000-0000-0000-000000000003';
const PHONE = '+15035550142';
const EMAIL = 'diane@example.com';

function makeContext(overrides: Partial<CommunicationContext> = {}): CommunicationContext {
  return {
    organizationId: ORG_ID,
    customerId: CUSTOMER_ID,
    jobId: JOB_ID,
    customer: { name: 'Diane Fowler', phone: PHONE, email: EMAIL },
    job: {
      scheduledStart: new Date('2026-08-26T15:30:00Z'),
      completedAt: null,
      addressLine1: '2215 Vista Ridge Dr',
      city: 'Portland',
      region: 'OR',
      postalCode: '97201',
      estimateTotal: '$420.00',
    },
    technician: { name: 'Mike Rodriguez' },
    company: {
      name: 'ABC Heating & Cooling',
      fromPhone: '+15035550000',
      fromEmail: 'hello@abchvac.com',
    },
    reviewLink: 'https://abc-hvac.com/r/4471',
    ...overrides,
  };
}

/**
 * In-memory repository mirroring the persistence contract so the dispatch,
 * idempotency, template, and inbox logic can be exercised without a database.
 */
class FakeCommunicationRepository implements CommunicationRepository {
  communications: CommunicationRecord[] = [];
  templates: CommunicationTemplateRecord[] = [];
  reviewsByCustomer = new Set<string>();
  private counter = 0;

  async getOrganizationBranding(_organizationId: string) {
    return { name: 'ABC Heating & Cooling', fromPhone: '+15035550000', fromEmail: 'hello@abchvac.com' };
  }

  async getCustomerContact(_organizationId: string, customerId: string) {
    return { name: 'Diane Fowler', phone: PHONE, email: EMAIL, customerId };
  }

  async findTemplateByType(
    organizationId: string,
    type: CommunicationTemplateRecord['type'],
    channel: CommunicationTemplateRecord['channel'],
  ): Promise<CommunicationTemplateRecord | null> {
    return (
      this.templates.find(
        (t) =>
          t.organizationId === organizationId &&
          t.type === type &&
          t.channel === channel &&
          t.isActive,
      ) ?? null
    );
  }

  async findCommunicationByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<CommunicationRecord | null> {
    return (
      this.communications.find((c) => c.idempotencyKey === idempotencyKey) ?? null
    );
  }

  async createCommunication(
    input: CreateCommunicationInput,
  ): Promise<CommunicationRecord> {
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

  async hasReviewForCustomer(
    _organizationId: string,
    customerId: string,
    _sinceDate?: Date,
  ): Promise<boolean> {
    return this.reviewsByCustomer.has(customerId);
  }

  async markThreadRead(_organizationId: string, _customerId: string): Promise<void> {
    for (const c of this.communications) {
      if (c.direction === 'INBOUND') {
        c.statusMetadata = { ...c.statusMetadata, read: true };
      }
    }
  }

  async listConversations(_organizationId: string): Promise<ConversationSummary[]> {
    return [];
  }

  async listThreadByCustomer(
    _organizationId: string,
    customerId: string,
  ): Promise<CommunicationRecord[]> {
    return this.communications
      .filter((c) => c.customerId === customerId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listTemplates(_organizationId: string): Promise<CommunicationTemplateRecord[]> {
    return this.templates.filter((t) => t.isActive);
  }
}

function makeDeps(repo?: FakeCommunicationRepository) {
  const sms = new TestSmsProvider();
  const email = new TestEmailProvider();
  const communicationRepo = repo ?? new FakeCommunicationRepository();
  return {
    sms,
    email,
    repo: communicationRepo,
    deps: { sms, email, repo: communicationRepo },
    repoRef: communicationRepo,
  };
}

// ---------------------------------------------------------------------------
// Template engine
// ---------------------------------------------------------------------------

describe('renderTemplate', () => {
  it('substitutes known variables into the body', () => {
    const result = renderTemplate(
      { body: 'Hi {{customerName}}, {{companyName}} is on the way.' },
      { customerName: 'Diane', companyName: 'ABC Heating & Cooling' },
    );
    expect(result.body).toBe('Hi Diane, ABC Heating & Cooling is on the way.');
    expect(result.subject).toBeNull();
  });

  it('substitutes subject tokens and tolerates whitespace inside braces', () => {
    const result = renderTemplate(
      { subject: 'Your visit — {{ companyName }}', body: 'body' },
      { companyName: 'ABC Heating & Cooling' },
    );
    expect(result.subject).toBe('Your visit — ABC Heating & Cooling');
  });

  it('collapses missing or null variables to empty string', () => {
    const result = renderTemplate(
      { body: 'Tech: {{technicianName}}. Total: {{estimateTotal}}.' },
      { technicianName: null },
    );
    expect(result.body).toBe('Tech: . Total: .');
  });

  it('leaves unknown tokens empty rather than leaking markup', () => {
    const result = renderTemplate({ body: 'Link: {{reviewLink}}' }, {});
    expect(result.body).toBe('Link: ');
  });
});

describe('formatJobDateTime', () => {
  it('formats a scheduled start into date + time strings', () => {
    const { date, time } = formatJobDateTime(new Date('2026-08-26T15:30:00Z'));
    expect(date).toMatch(/Aug/);
    expect(time).toMatch(/\d/);
  });

  it('returns nulls when no date is set', () => {
    expect(formatJobDateTime(null)).toEqual({ date: null, time: null });
  });
});

describe('formatJobAddress', () => {
  it('joins non-empty address segments with commas', () => {
    expect(
      formatJobAddress({
        addressLine1: '2215 Vista Ridge Dr',
        city: 'Portland',
        region: 'OR',
        postalCode: '97201',
      }),
    ).toBe('2215 Vista Ridge Dr, Portland, OR, 97201');
  });

  it('omits empty segments', () => {
    expect(
      formatJobAddress({ addressLine1: '2215 Vista Ridge Dr', city: null, region: 'OR', postalCode: null }),
    ).toBe('2215 Vista Ridge Dr, OR');
  });

  it('returns null when every segment is empty', () => {
    expect(formatJobAddress({ addressLine1: null, city: null, region: null, postalCode: null })).toBeNull();
  });
});

describe('buildTemplateVariables', () => {
  it('maps a context into the seven spec variables plus reviewLink', () => {
    const vars = buildTemplateVariables(makeContext());
    expect(vars.customerName).toBe('Diane Fowler');
    expect(vars.technicianName).toBe('Mike Rodriguez');
    expect(vars.companyName).toBe('ABC Heating & Cooling');
    expect(vars.estimateTotal).toBe('$420.00');
    expect(vars.jobAddress).toBe('2215 Vista Ridge Dr, Portland, OR, 97201');
    expect(vars.jobDate).toMatch(/Aug/);
    expect(vars.jobTime).toMatch(/\d/);
    expect(vars.reviewLink).toBe('https://abc-hvac.com/r/4471');
  });
});

// ---------------------------------------------------------------------------
// Idempotency keys
// ---------------------------------------------------------------------------

describe('buildIdempotencyKey', () => {
  it('is deterministic for the same inputs', () => {
    const a = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      scope: JOB_ID,
    });
    const b = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      scope: JOB_ID,
    });
    expect(a).toBe(b);
    expect(a).toMatch(/^comm-/);
  });

  it('differs across channels and scopes', () => {
    const sms = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      scope: JOB_ID,
    });
    const email = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'EMAIL',
      scope: JOB_ID,
    });
    const otherScope = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      scope: 'campaign-9',
    });
    expect(sms).not.toBe(email);
    expect(sms).not.toBe(otherScope);
  });
});

// ---------------------------------------------------------------------------
// resolveTemplate
// ---------------------------------------------------------------------------

describe('resolveTemplate', () => {
  it('returns a stored active template when configured', async () => {
    const { deps, repoRef } = makeDeps();
    repoRef.templates.push({
      id: 'tpl-1',
      organizationId: ORG_ID,
      name: 'Custom confirmation',
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      subject: null,
      body: 'Custom {{customerName}}!',
      variables: ['customerName'],
      isActive: true,
    });
    const resolved = await resolveTemplate(
      deps,
      ORG_ID,
      'APPOINTMENT_CONFIRMATION',
      'SMS',
      { name: 'Fallback', subject: null, body: 'fallback' },
    );
    expect(resolved.body).toBe('Custom {{customerName}}!');
    expect(resolved.name).toBe('Custom confirmation');
  });

  it('falls back to the default when no active template is configured', async () => {
    const { deps } = makeDeps();
    const resolved = await resolveTemplate(
      deps,
      ORG_ID,
      'APPOINTMENT_CONFIRMATION',
      'SMS',
      { name: 'Fallback', subject: null, body: 'fallback body' },
    );
    expect(resolved.body).toBe('fallback body');
  });

  it('ignores inactive templates', async () => {
    const { deps, repoRef } = makeDeps();
    repoRef.templates.push({
      id: 'tpl-2',
      organizationId: ORG_ID,
      name: 'Inactive',
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      subject: null,
      body: 'inactive body',
      variables: [],
      isActive: false,
    });
    const resolved = await resolveTemplate(
      deps,
      ORG_ID,
      'APPOINTMENT_CONFIRMATION',
      'SMS',
      { name: 'Fallback', subject: null, body: 'fallback body' },
    );
    expect(resolved.body).toBe('fallback body');
  });
});

// ---------------------------------------------------------------------------
// Event-driven triggers
// ---------------------------------------------------------------------------

describe('sendJobScheduledConfirmation', () => {
  it('sends a confirmation SMS and email using templates', async () => {
    const { deps, sms, email } = makeDeps();
    const result = await sendJobScheduledConfirmation(deps, makeContext());

    expect(result.type).toBe('APPOINTMENT_CONFIRMATION');
    expect(result.outcomes).toHaveLength(2);
    expect(result.skipped).toBe(false);

    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.to).toBe(PHONE);
    expect(sms.last?.body).toContain('Diane Fowler');
    expect(sms.last?.body).toContain('ABC Heating & Cooling');
    expect(sms.last?.from).toBe('+15035550000');

    expect(email.sent).toHaveLength(1);
    expect(email.last?.to).toBe(EMAIL);
    expect(email.last?.subject).toContain('ABC Heating & Cooling');
    expect(email.last?.text).toContain('2215 Vista Ridge Dr');
  });

  it('records a SENT communication with the external message id for each channel', async () => {
    const { deps, repoRef } = makeDeps();
    await sendJobScheduledConfirmation(deps, makeContext());

    const records = repoRef.communications.filter(
      (c) => c.type === 'APPOINTMENT_CONFIRMATION',
    );
    expect(records).toHaveLength(2);
    expect(records.every((c) => c.status === 'SENT')).toBe(true);
    expect(records.some((c) => c.channel === 'SMS' && c.externalMessageId?.startsWith('test-sms-'))).toBe(true);
    expect(records.some((c) => c.channel === 'EMAIL' && c.externalMessageId?.startsWith('test-email-'))).toBe(true);
  });

  it('skips email when the customer has no email address', async () => {
    const { deps, sms, email } = makeDeps();
    const result = await sendJobScheduledConfirmation(
      deps,
      makeContext({ customer: { name: 'Diane Fowler', phone: PHONE, email: null } }),
    );
    expect(sms.sent).toHaveLength(1);
    expect(email.sent).toHaveLength(0);
    expect(result.outcomes).toHaveLength(1);
  });

  it('is idempotent: a second call does not re-dispatch', async () => {
    const { deps, sms, email } = makeDeps();
    await sendJobScheduledConfirmation(deps, makeContext());
    const second = await sendJobScheduledConfirmation(deps, makeContext());

    expect(sms.sent).toHaveLength(1);
    expect(email.sent).toHaveLength(1);
    expect(second.outcomes.every((o) => o.skipped)).toBe(true);
    expect(second.skipped).toBe(true);
  });
});

describe('sendJobReminder', () => {
  it('sends a reminder SMS with the technician name', async () => {
    const { deps, sms } = makeDeps();
    const result = await sendJobReminder(deps, makeContext());

    expect(result.type).toBe('APPOINTMENT_REMINDER');
    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.body).toContain('Mike Rodriguez');
    expect(sms.last?.body).toContain('2215 Vista Ridge Dr');
  });

  it('skips when the customer has no phone', async () => {
    const { deps, sms } = makeDeps();
    const result = await sendJobReminder(
      deps,
      makeContext({ customer: { name: 'Diane', phone: null, email: EMAIL } }),
    );
    expect(sms.sent).toHaveLength(0);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('no_phone');
  });
});

describe('sendTechEnRoute', () => {
  it('sends an ETA notification SMS naming the technician', async () => {
    const { deps, sms } = makeDeps();
    await sendTechEnRoute(deps, makeContext());
    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.body).toContain('Mike Rodriguez');
    expect(sms.last?.body).toContain('on the way');
  });

  it('skips when the customer has no phone', async () => {
    const { deps, sms } = makeDeps();
    const result = await sendTechEnRoute(
      deps,
      makeContext({ customer: { name: 'Diane', phone: null, email: EMAIL } }),
    );
    expect(sms.sent).toHaveLength(0);
    expect(result.skipped).toBe(true);
  });
});

describe('sendPostJobFollowup', () => {
  it('sends the "How did we do?" follow-up SMS', async () => {
    const { deps, sms } = makeDeps();
    await sendPostJobFollowup(deps, makeContext());
    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.body).toContain('How did we do');
    expect(sms.last?.body).toContain('Diane Fowler');
  });
});

describe('sendReviewRequest', () => {
  it('sends a review request SMS with the review link when no review exists', async () => {
    const { deps, sms } = makeDeps();
    const result = await sendReviewRequest(deps, makeContext());
    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.body).toContain('https://abc-hvac.com/r/4471');
    expect(result.skipped).toBe(false);
  });

  it('skips when the customer already left a review', async () => {
    const { deps, sms, repoRef } = makeDeps();
    repoRef.reviewsByCustomer.add(CUSTOMER_ID);
    const result = await sendReviewRequest(deps, makeContext());
    expect(sms.sent).toHaveLength(0);
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('review_already_received');
  });

  it('is idempotent across repeated triggers', async () => {
    const { deps, sms } = makeDeps();
    await sendReviewRequest(deps, makeContext());
    const second = await sendReviewRequest(deps, makeContext());
    expect(sms.sent).toHaveLength(1);
    expect(second.skipped).toBe(true);
    expect(second.reason).toBe('already_sent');
  });
});

// ---------------------------------------------------------------------------
// dispatchTemplatedMessage (core idempotency + failure)
// ---------------------------------------------------------------------------

describe('dispatchTemplatedMessage', () => {
  function baseParams(overrides: Partial<DispatchParams> = {}): DispatchParams {
    return {
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      scope: JOB_ID,
      jobId: JOB_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      to: PHONE,
      from: '+15035550000',
      template: { name: 'Confirmation', subject: null, body: 'Hi {{customerName}}' },
      variables: { customerName: 'Diane' },
      ...overrides,
    };
  }

  it('creates a PENDING record then flips it to SENT with the provider sid', async () => {
    const { deps, repoRef } = makeDeps();
    const outcome = await dispatchTemplatedMessage(deps, baseParams());
    expect(outcome.dispatched).toBe(true);
    expect(outcome.skipped).toBe(false);
    expect(outcome.communication.status).toBe('SENT');
    expect(outcome.communication.externalMessageId).toMatch(/^test-sms-/);
    expect(outcome.communication.externalStatus).toBe('queued');
    expect(repoRef.communications).toHaveLength(1);
  });

  it('skips re-dispatch when a SENT record with the same key exists', async () => {
    const { deps, repoRef } = makeDeps();
    await dispatchTemplatedMessage(deps, baseParams());
    const second = await dispatchTemplatedMessage(deps, baseParams());
    expect(second.skipped).toBe(true);
    expect(second.dispatched).toBe(false);
    expect(repoRef.communications).toHaveLength(1);
  });

  it('retries when the prior attempt FAILED (key not yet succeeded)', async () => {
    const { deps, repoRef } = makeDeps();
    // Seed a failed communication with the same idempotency key.
    const key = buildIdempotencyKey({
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      type: 'APPOINTMENT_CONFIRMATION',
      channel: 'SMS',
      scope: JOB_ID,
    });
    repoRef.communications.push({
      id: 'seed-1',
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      jobId: JOB_ID,
      channel: 'SMS',
      direction: 'OUTBOUND',
      type: 'APPOINTMENT_CONFIRMATION',
      subject: null,
      body: 'Hi Diane',
      templateUsed: 'Confirmation',
      aiGenerated: false,
      externalMessageId: null,
      idempotencyKey: key,
      externalStatus: 'FAILED',
      externalResult: { error: 'boom' },
      status: 'FAILED',
      statusMetadata: {},
      scheduledAt: null,
      sentAt: null,
      createdAt: new Date(),
    });
    const outcome = await dispatchTemplatedMessage(deps, baseParams());
    expect(outcome.dispatched).toBe(true);
    expect(outcome.skipped).toBe(false);
  });

  it('records FAILED and does not rethrow when the provider throws', async () => {
    const { repoRef } = makeDeps();
    const failingSms = {
      sent: [] as unknown[],
      async send(): Promise<{ sid: string; status: string }> {
        throw new Error('Twilio down');
      },
    };
    const deps = {
      sms: failingSms as never,
      email: new TestEmailProvider(),
      repo: repoRef,
    };
    const outcome = await dispatchTemplatedMessage(deps, baseParams());
    expect(outcome.dispatched).toBe(false);
    expect(outcome.error).toBe('Twilio down');
    expect(outcome.communication.status).toBe('FAILED');
    expect(outcome.communication.externalResult).toEqual({ error: 'Twilio down' });
  });

  it('uses the email provider for EMAIL channel and stores the resend id', async () => {
    const { deps, repoRef, email } = makeDeps();
    const outcome = await dispatchTemplatedMessage(
      deps,
      baseParams({
        channel: 'EMAIL',
        to: EMAIL,
        from: 'hello@abchvac.com',
        template: { name: 'Confirmation', subject: 'Your visit', body: 'Hi {{customerName}}' },
      }),
    );
    expect(email.sent).toHaveLength(1);
    expect(outcome.communication.channel).toBe('EMAIL');
    expect(outcome.communication.externalMessageId).toMatch(/^test-email-/);
    expect(outcome.communication.externalStatus).toBe('SENT');
    expect(repoRef.communications).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Manual + inbound
// ---------------------------------------------------------------------------

describe('sendManualMessage', () => {
  it('dispatches a MANUAL message with a unique scope (never de-duplicated)', async () => {
    const { deps, sms } = makeDeps();
    const first = await sendManualMessage(deps, {
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      channel: 'SMS',
      to: PHONE,
      from: '+15035550000',
      body: 'Following up on your visit',
    });
    const second = await sendManualMessage(deps, {
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      channel: 'SMS',
      to: PHONE,
      from: '+15035550000',
      body: 'Another note',
    });
    expect(sms.sent).toHaveLength(2);
    expect(first.communication.type).toBe('MANUAL');
    expect(first.dispatched).toBe(true);
    expect(second.dispatched).toBe(true);
  });
});

describe('recordInboundMessage', () => {
  it('records an INBOUND communication marked unread', async () => {
    const { deps, repoRef } = makeDeps();
    const record = await recordInboundMessage(deps, {
      organizationId: ORG_ID,
      customerId: CUSTOMER_ID,
      channel: 'SMS',
      body: "He's here, thank you!!",
      externalMessageId: 'SM-inbound-1',
    });
    expect(record.direction).toBe('INBOUND');
    expect(record.status).toBe('SENT');
    expect(record.body).toBe("He's here, thank you!!");
    expect(record.statusMetadata).toEqual({ read: false });
    expect(record.externalMessageId).toBe('SM-inbound-1');
    expect(repoRef.communications).toHaveLength(1);
  });
});
