import { describe, expect, it } from 'vitest';

import { TestEmailProvider } from '@/server/providers/email';
import { TestSmsProvider } from '@/server/providers/sms';

import {
  getActiveTechStatuses,
  isActiveJobStatus,
  updateTechStatus,
  type CurrentJobInfo,
  type EnRouteContext,
  type TechStatus,
  type TechStatusRecord,
  type TechTrackingDeps,
  type TechTrackingRepository,
} from './tech-tracking';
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
const USER_ID = '00000000-0000-0000-0000-000000000010';
const TECH_ID = '00000000-0000-0000-0000-000000000020';
const JOB_ID = '00000000-0000-0000-0000-000000000030';
const CUSTOMER_ID = '00000000-0000-0000-0000-000000000040';
const CUSTOMER_PHONE = '+15035550142';
const CUSTOMER_EMAIL = 'diane@example.com';

type FakeJob = {
  jobId: string;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  title: string;
  serviceType: string | null;
  scheduledStart: Date | null;
  jobStatus: 'IN_PROGRESS' | 'SCHEDULED';
  jobAddress: EnRouteContext['jobAddress'];
};

type FakeTech = {
  id: string;
  name: string;
  status: TechStatus;
  ownerUserId: string | null;
  jobs: FakeJob[];
  updatedAt: Date;
};

function startOfToday(reference = new Date()): Date {
  const start = new Date(reference);
  start.setHours(0, 0, 0, 0);
  return start;
}

function pickCurrentJob(jobs: FakeJob[]): FakeJob | null {
  if (jobs.length === 0) return null;
  return jobs.find((job) => job.jobStatus === 'IN_PROGRESS') ?? jobs[0];
}

function toCurrentJobInfo(job: FakeJob): CurrentJobInfo {
  return {
    jobId: job.jobId,
    title: job.title,
    serviceType: job.serviceType,
    customerId: job.customerId,
    customerName: job.customerName,
    customerPhone: job.customerPhone,
    customerAddress: job.customerAddress,
    scheduledStart: job.scheduledStart ? job.scheduledStart.toISOString() : null,
  };
}

function toTechStatusRecord(tech: FakeTech): TechStatusRecord {
  const carriesJob = tech.status === 'EN_ROUTE' || tech.status === 'ON_SITE';
  return {
    id: tech.id,
    name: tech.name,
    status: tech.status,
    lastUpdatedAt: tech.updatedAt.toISOString(),
    currentJob: carriesJob ? toCurrentJobInfoOrNull(tech) : null,
  };
}

function toCurrentJobInfoOrNull(tech: FakeTech): CurrentJobInfo | null {
  const job = pickCurrentJob(tech.jobs);
  return job ? toCurrentJobInfo(job) : null;
}

/**
 * In-memory tech-tracking repository mirroring the persistence contract so the
 * status-transition and ETA-trigger logic can be exercised without a database.
 */
class FakeTechTrackingRepository implements TechTrackingRepository {
  techs: FakeTech[] = [];
  private clock = new Date('2026-08-25T15:00:00Z');

  async getTechnicianWithStatus(
    _userId: string,
    _orgId: string,
    technicianId: string,
  ): Promise<TechStatusRecord | null> {
    const tech = this.techs.find((t) => t.id === technicianId);
    return tech ? toTechStatusRecord(tech) : null;
  }

  async setStatus(
    _userId: string,
    _orgId: string,
    technicianId: string,
    status: TechStatus,
  ): Promise<TechStatusRecord | null> {
    const tech = this.techs.find((t) => t.id === technicianId);
    if (!tech) return null;
    tech.status = status;
    this.clock = new Date(this.clock.getTime() + 60_000);
    tech.updatedAt = new Date(this.clock);
    return toTechStatusRecord(tech);
  }

  async listActiveTechStatuses(
    _userId: string,
    _orgId: string,
  ): Promise<TechStatusRecord[]> {
    return this.techs.map(toTechStatusRecord);
  }

  async getEnRouteContext(
    _userId: string,
    _orgId: string,
    technicianId: string,
  ): Promise<EnRouteContext | null> {
    const tech = this.techs.find((t) => t.id === technicianId);
    if (!tech) return null;
    const today = startOfToday(this.clock);
    const upcoming = tech.jobs.filter(
      (job) => job.scheduledStart && job.scheduledStart >= today,
    );
    const job = pickCurrentJob(upcoming);
    if (!job) return null;
    return {
      jobId: job.jobId,
      customerId: job.customerId,
      technicianName: tech.name,
      scheduledStart: job.scheduledStart,
      jobAddress: job.jobAddress,
    } satisfies EnRouteContext;
  }

  async isTechnicianOwnedByUser(
    userId: string,
    _orgId: string,
    technicianId: string,
  ): Promise<boolean> {
    const tech = this.techs.find((t) => t.id === technicianId);
    return tech?.ownerUserId === userId;
  }
}

/**
 * Minimal in-memory communication repository implementing the full contract so
 * it can stand in for `CommunicationDeps.repo`. Only the methods the tech-tracking
 * flow exercises are meaningfully populated; the rest return inert defaults.
 */
class FakeCommunicationRepository implements CommunicationRepository {
  communications: CommunicationRecord[] = [];
  branding = {
    name: 'ABC Heating & Cooling',
    fromPhone: '+15035550000',
    fromEmail: 'hello@abchvac.com',
  };
  contacts = new Map<
    string,
    { name: string; phone: string | null; email: string | null }
  >();
  private counter = 0;

  async getOrganizationBranding(): Promise<{
    name: string;
    fromPhone: string | null;
    fromEmail: string | null;
  }> {
    return { ...this.branding };
  }

  async getCustomerContact(
    _orgId: string,
    customerId: string,
  ): Promise<{ name: string; phone: string | null; email: string | null } | null> {
    const contact = this.contacts.get(customerId);
    return contact ? { ...contact } : null;
  }

  async findTemplateByType(): Promise<CommunicationTemplateRecord | null> {
    return null;
  }

  async findCommunicationByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<CommunicationRecord | null> {
    return this.communications.find((c) => c.idempotencyKey === idempotencyKey) ?? null;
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
    Object.assign(existing, {
      externalMessageId: patch.externalMessageId ?? existing.externalMessageId,
      externalStatus: patch.externalStatus ?? existing.externalStatus,
      externalResult: patch.externalResult ?? existing.externalResult,
      status: patch.status ?? existing.status,
      statusMetadata: patch.statusMetadata ?? existing.statusMetadata,
      sentAt: patch.sentAt ?? existing.sentAt,
    });
    return existing;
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

function makeDeps(
  techRepo: FakeTechTrackingRepository,
  commRepo: FakeCommunicationRepository,
): TechTrackingDeps {
  return {
    repo: techRepo,
    communications: {
      sms: new TestSmsProvider(),
      email: new TestEmailProvider(),
      repo: commRepo,
    },
  };
}

function makeTech(overrides: Partial<FakeTech> = {}): FakeTech {
  return {
    id: TECH_ID,
    name: 'Mike Rodriguez',
    status: 'AVAILABLE',
    ownerUserId: USER_ID,
    jobs: [makeJob()],
    updatedAt: new Date('2026-08-25T14:00:00Z'),
    ...overrides,
  };
}

function makeJob(overrides: Partial<FakeJob> = {}): FakeJob {
  return {
    jobId: JOB_ID,
    customerId: CUSTOMER_ID,
    customerName: 'Diane Fowler',
    customerPhone: CUSTOMER_PHONE,
    customerEmail: CUSTOMER_EMAIL,
    customerAddress: '2215 Vista Ridge Dr, Portland, OR 97201',
    title: 'AC not cooling',
    serviceType: 'HVAC Repair',
    scheduledStart: new Date('2026-08-25T16:00:00Z'),
    jobStatus: 'SCHEDULED',
    jobAddress: {
      addressLine1: '2215 Vista Ridge Dr',
      city: 'Portland',
      region: 'OR',
      postalCode: '97201',
    },
    ...overrides,
  };
}

function makeCommRepo(): FakeCommunicationRepository {
  const repo = new FakeCommunicationRepository();
  repo.contacts.set(CUSTOMER_ID, {
    name: 'Diane Fowler',
    phone: CUSTOMER_PHONE,
    email: CUSTOMER_EMAIL,
  });
  return repo;
}

// ---------------------------------------------------------------------------
// isActiveJobStatus
// ---------------------------------------------------------------------------

describe('isActiveJobStatus', () => {
  it('is true only for EN_ROUTE and ON_SITE', () => {
    expect(isActiveJobStatus('EN_ROUTE')).toBe(true);
    expect(isActiveJobStatus('ON_SITE')).toBe(true);
    expect(isActiveJobStatus('AVAILABLE')).toBe(false);
    expect(isActiveJobStatus('OFFLINE')).toBe(false);
    expect(isActiveJobStatus('ON_BREAK')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// updateTechStatus
// ---------------------------------------------------------------------------

describe('updateTechStatus', () => {
  it('persists the new status and returns the updated record', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'AVAILABLE' }));
    const deps = makeDeps(techRepo, makeCommRepo());

    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'ON_BREAK',
    });

    expect(result.ok).toBe(true);
    expect(result.status?.status).toBe('ON_BREAK');
    expect(techRepo.techs[0].status).toBe('ON_BREAK');
  });

  it('returns ok:false when the technician does not exist', async () => {
    const deps = makeDeps(new FakeTechTrackingRepository(), makeCommRepo());
    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: 'missing',
      status: 'AVAILABLE',
    });
    expect(result.ok).toBe(false);
    expect(result.status).toBeNull();
  });

  it('fires the en-route ETA notification on the transition into EN_ROUTE', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'AVAILABLE' }));
    const commRepo = makeCommRepo();
    const deps = makeDeps(techRepo, commRepo);

    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'EN_ROUTE',
    });

    expect(result.ok).toBe(true);
    expect(result.notification).not.toBeNull();
    expect(result.notification?.type).toBe('TECH_EN_ROUTE');
    expect(result.notification?.skipped).toBe(false);
    // The ETA SMS was handed to the provider, addressed to the customer.
    const sms = deps.communications.sms as TestSmsProvider;
    expect(sms.sent).toHaveLength(1);
    expect(sms.last?.to).toBe(CUSTOMER_PHONE);
    // A TECH_EN_ROUTE communication record was persisted and marked sent.
    const comm = commRepo.communications.find((c) => c.type === 'TECH_EN_ROUTE');
    expect(comm).toBeDefined();
    expect(comm?.status).toBe('SENT');
    expect(comm?.customerId).toBe(CUSTOMER_ID);
    expect(comm?.jobId).toBe(JOB_ID);
  });

  it('does not double-send when EN_ROUTE is re-asserted (idempotent)', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'AVAILABLE' }));
    const commRepo = makeCommRepo();
    const deps = makeDeps(techRepo, commRepo);
    const input = {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'EN_ROUTE' as TechStatus,
    };

    await updateTechStatus(deps, input);
    // Second call: status is already EN_ROUTE — no transition, no new send.
    const second = await updateTechStatus(deps, input);

    const sms = deps.communications.sms as TestSmsProvider;
    expect(sms.sent).toHaveLength(1);
    expect(second.notification).toBeNull();
  });

  it('does not fire the ETA notification when leaving EN_ROUTE', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'EN_ROUTE' }));
    const commRepo = makeCommRepo();
    const deps = makeDeps(techRepo, commRepo);

    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'ON_SITE',
    });

    expect(result.ok).toBe(true);
    expect(result.notification).toBeNull();
    const sms = deps.communications.sms as TestSmsProvider;
    expect(sms.sent).toHaveLength(0);
  });

  it('skips the ETA notification when the tech has no active job', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'AVAILABLE', jobs: [] }));
    const deps = makeDeps(techRepo, makeCommRepo());

    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'EN_ROUTE',
    });

    expect(result.ok).toBe(true);
    expect(result.notification).toBeNull();
    const sms = deps.communications.sms as TestSmsProvider;
    expect(sms.sent).toHaveLength(0);
  });

  it('skips the ETA notification when the customer has no phone', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(makeTech({ status: 'AVAILABLE' }));
    const commRepo = makeCommRepo();
    commRepo.contacts.set(CUSTOMER_ID, {
      name: 'Diane Fowler',
      phone: null,
      email: CUSTOMER_EMAIL,
    });
    const deps = makeDeps(techRepo, commRepo);

    const result = await updateTechStatus(deps, {
      userId: USER_ID,
      organizationId: ORG_ID,
      technicianId: TECH_ID,
      status: 'EN_ROUTE',
    });

    expect(result.notification).not.toBeNull();
    expect(result.notification?.skipped).toBe(true);
    expect(result.notification?.reason).toBe('no_phone');
    const sms = deps.communications.sms as TestSmsProvider;
    expect(sms.sent).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// getActiveTechStatuses
// ---------------------------------------------------------------------------

describe('getActiveTechStatuses', () => {
  it('includes the current job only for ON_SITE and EN_ROUTE techs', async () => {
    const techRepo = new FakeTechTrackingRepository();
    techRepo.techs.push(
      makeTech({ id: 'tech-avail', status: 'AVAILABLE' }),
      makeTech({ id: 'tech-enroute', status: 'EN_ROUTE' }),
      makeTech({
        id: 'tech-onsite',
        status: 'ON_SITE',
        jobs: [makeJob({ jobStatus: 'IN_PROGRESS' })],
      }),
      makeTech({ id: 'tech-offline', status: 'OFFLINE' }),
    );
    const deps = makeDeps(techRepo, makeCommRepo());

    const statuses = await getActiveTechStatuses(deps, USER_ID, ORG_ID);

    const byId = new Map(statuses.map((s) => [s.id, s]));
    expect(byId.get('tech-avail')?.currentJob).toBeNull();
    expect(byId.get('tech-offline')?.currentJob).toBeNull();
    expect(byId.get('tech-enroute')?.currentJob?.jobId).toBe(JOB_ID);
    expect(byId.get('tech-onsite')?.currentJob?.jobId).toBe(JOB_ID);
  });

  it('returns an empty list when the org has no active technicians', async () => {
    const deps = makeDeps(new FakeTechTrackingRepository(), makeCommRepo());
    const statuses = await getActiveTechStatuses(deps, USER_ID, ORG_ID);
    expect(statuses).toEqual([]);
  });
});
