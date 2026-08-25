import { Prisma } from '@/generated/prisma/client';
import type { LeadSource, LeadStatus, Urgency } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * User-facing lead repository. Every method opens a short transaction, labels
 * the RLS/audit context with the resolved user and organization, and scopes
 * reads/writes by `organizationId` (the composite unique `(organizationId, id)`
 * keeps single-row lookups tenant-safe).
 *
 * Unlike `estimate-repository.ts` and `lead-ingestion.ts` (which carry no user
 * session and await a `BYPASSRLS` role), these methods are invoked from
 * authenticated page/action contexts, so each transaction sets both
 * `app.user_id` and `app.organization_id` — satisfying the `tenant_isolation`
 * policy's `app_has_active_membership(organization_id)` check.
 */

async function setOrgContext(
  transaction: Prisma.TransactionClient,
  userId: string,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`
    SELECT set_config('app.user_id', ${userId}, true),
           set_config('app.organization_id', ${organizationId}, true)
  `;
}

export type LeadSummary = {
  id: string;
  organizationId: string;
  source: LeadSource;
  status: LeadStatus;
  urgency: Urgency;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  createdAt: Date;
};

export type CallLogEntry = {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  callerNumber: string;
  durationSeconds: number | null;
  aiHandled: boolean;
  aiAction: string | null;
  outcome: string | null;
  transcript: string | null;
  createdAt: Date;
};

export type SmsLogEntry = {
  id: string;
  direction: 'INBOUND' | 'OUTBOUND';
  fromNumber: string;
  toNumber: string;
  body: string;
  aiHandled: boolean;
  aiAction: string | null;
  createdAt: Date;
};

export type LeadEstimateLink = {
  id: string;
  title: string;
  status: 'DRAFT' | 'SENT' | 'VIEWED' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  total: number;
};

export type LeadDetail = LeadSummary & {
  customerAddress: string | null;
  preferredDate: Date | null;
  preferredTimeWindow: string | null;
  qualifyingQuestions: Record<string, unknown>;
  aiTranscript: string | null;
  aiSummary: string | null;
  notes: string | null;
  convertedToCustomerId: string | null;
  convertedToJobId: string | null;
  estimate: LeadEstimateLink | null;
  callLogs: CallLogEntry[];
  smsLogs: SmsLogEntry[];
};

export type CreateManualLeadInput = {
  organizationId: string;
  source: LeadSource;
  urgency: Urgency;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  serviceType: string | null;
  serviceDescription: string | null;
  notes: string | null;
};

export interface LeadRepository {
  listLeads(userId: string, organizationId: string): Promise<LeadSummary[]>;
  countLeadsByStatus(userId: string, organizationId: string): Promise<Record<LeadStatus, number>>;
  getLead(userId: string, organizationId: string, leadId: string): Promise<LeadDetail | null>;
  updateLeadStatus(
    userId: string,
    organizationId: string,
    leadId: string,
    status: LeadStatus,
  ): Promise<LeadSummary | null>;
  convertLeadToCustomer(
    userId: string,
    organizationId: string,
    leadId: string,
  ): Promise<{ leadId: string; customerId: string } | null>;
  createLead(userId: string, input: CreateManualLeadInput): Promise<LeadSummary>;
}

const LEAD_STATUSES: readonly LeadStatus[] = [
  'NEW',
  'QUALIFYING',
  'QUALIFIED',
  'SCHEDULED',
  'CONVERTED',
  'LOST',
  'SPAM',
];

function toLeadSummary(row: Prisma.LeadGetPayload<{}>): LeadSummary {
  return {
    id: row.id,
    organizationId: row.organizationId,
    source: row.source,
    status: row.status,
    urgency: row.urgency,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    customerEmail: row.customerEmail,
    serviceType: row.serviceType,
    serviceDescription: row.serviceDescription,
    createdAt: row.createdAt,
  };
}

function toCallLogEntry(row: Prisma.CallLogGetPayload<{}>): CallLogEntry {
  return {
    id: row.id,
    direction: row.direction,
    callerNumber: row.callerNumber,
    durationSeconds: row.durationSeconds,
    aiHandled: row.aiHandled,
    aiAction: row.aiAction,
    outcome: row.outcome,
    transcript: row.transcript,
    createdAt: row.createdAt,
  };
}

function toSmsLogEntry(row: Prisma.SmsLogGetPayload<{}>): SmsLogEntry {
  return {
    id: row.id,
    direction: row.direction,
    fromNumber: row.fromNumber,
    toNumber: row.toNumber,
    body: row.body,
    aiHandled: row.aiHandled,
    aiAction: row.aiAction,
    createdAt: row.createdAt,
  };
}

function toEstimateLink(
  estimate: Prisma.EstimateGetPayload<{ select: { id: true; title: true; status: true; total: true } }> | null,
): LeadEstimateLink | null {
  if (!estimate) return null;
  return {
    id: estimate.id,
    title: estimate.title,
    status: estimate.status,
    total: estimate.total.toNumber(),
  };
}

function toLeadDetail(
  row: Prisma.LeadGetPayload<{
    include: {
      callLogs: { orderBy: { createdAt: 'asc' } };
      smsLogs: { orderBy: { createdAt: 'asc' } };
      estimate: { select: { id: true; title: true; status: true; total: true } };
    };
  }>,
): LeadDetail {
  return {
    ...toLeadSummary(row),
    customerAddress: row.customerAddress,
    preferredDate: row.preferredDate,
    preferredTimeWindow: row.preferredTimeWindow,
    qualifyingQuestions: (row.qualifyingQuestions as Record<string, unknown>) ?? {},
    aiTranscript: row.aiTranscript,
    aiSummary: row.aiSummary,
    notes: row.notes,
    convertedToCustomerId: row.convertedToCustomerId,
    convertedToJobId: row.convertedToJobId,
    estimate: toEstimateLink(row.estimate),
    callLogs: row.callLogs.map(toCallLogEntry),
    smsLogs: row.smsLogs.map(toSmsLogEntry),
  };
}

/**
 * Build a {@link LeadRepository} that persists through the base Prisma client.
 * Holds no mutable state; call once per request.
 */
export function createLeadRepository(): LeadRepository {
  return {
    async listLeads(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const leads = await tx.lead.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
        });
        return leads.map(toLeadSummary);
      });
    },

    async countLeadsByStatus(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const groups = await tx.lead.groupBy({
          by: ['status'],
          where: { organizationId },
          _count: { _all: true },
        });
        const counts = {} as Record<LeadStatus, number>;
        for (const status of LEAD_STATUSES) counts[status] = 0;
        for (const group of groups) counts[group.status] = group._count._all;
        return counts;
      });
    },

    async getLead(userId, organizationId, leadId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const lead = await tx.lead.findUnique({
          where: { organizationId_id: { organizationId, id: leadId } },
          include: {
            callLogs: { orderBy: { createdAt: 'asc' } },
            smsLogs: { orderBy: { createdAt: 'asc' } },
            estimate: { select: { id: true, title: true, status: true, total: true } },
          },
        });
        if (!lead) return null;
        return toLeadDetail(lead);
      });
    },

    async updateLeadStatus(userId, organizationId, leadId, status) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.lead.findUnique({
          where: { organizationId_id: { organizationId, id: leadId } },
        });
        if (!existing) return null;
        const updated = await tx.lead.update({ where: { id: leadId }, data: { status } });
        return toLeadSummary(updated);
      });
    },

    async convertLeadToCustomer(userId, organizationId, leadId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const lead = await tx.lead.findUnique({
          where: { organizationId_id: { organizationId, id: leadId } },
        });
        if (!lead) return null;
        // Idempotent: if already converted, return the existing customer id.
        if (lead.convertedToCustomerId) {
          return { leadId: lead.id, customerId: lead.convertedToCustomerId };
        }
        const customer = await tx.customer.create({
          data: {
            organizationId,
            name: lead.customerName ?? 'Unknown customer',
            phone: lead.customerPhone ?? undefined,
            email: lead.customerEmail ?? undefined,
            addressLine1: lead.customerAddress ?? undefined,
            sourceLeadId: lead.id,
            tags: ['converted-lead'],
          },
        });
        await tx.lead.update({
          where: { id: lead.id },
          data: { status: 'CONVERTED', convertedToCustomerId: customer.id },
        });
        return { leadId: lead.id, customerId: customer.id };
      });
    },

    async createLead(userId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, input.organizationId);
        const lead = await tx.lead.create({
          data: {
            organizationId: input.organizationId,
            source: input.source,
            status: 'NEW',
            urgency: input.urgency,
            customerName: input.customerName ?? undefined,
            customerPhone: input.customerPhone ?? undefined,
            customerEmail: input.customerEmail ?? undefined,
            customerAddress: input.customerAddress ?? undefined,
            serviceType: input.serviceType ?? undefined,
            serviceDescription: input.serviceDescription ?? undefined,
            notes: input.notes ?? undefined,
            qualifyingQuestions: { phase: 'GATHERING', step: 0, turns: [] } as Prisma.InputJsonValue,
          },
        });
        return toLeadSummary(lead);
      });
    },
  };
}
