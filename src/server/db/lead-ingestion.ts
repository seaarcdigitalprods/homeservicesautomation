import { Prisma } from '@/generated/prisma/client';
import { getBasePrisma } from '@/server/db/prisma';
import type {
  CallLogRecord,
  CreateCallLogInput,
  CreateLeadInput,
  CreateSmsLogInput,
  LeadRecord,
  LeadScreeningRepository,
  OrgContext,
  OrgSettings,
  SmsLogRecord,
  UpdateLeadPatch,
} from '@/server/services/lead-screening';

/**
 * Production {@link LeadScreeningRepository} backed by Prisma.
 *
 * IMPORTANT — row-level security prerequisite:
 * The tenant tables (`twilio_numbers`, `leads`, `call_logs`, `sms_logs`,
 * `service_areas`, `technicians`, `organization_settings`) are governed by RLS
 * policies that scope reads/writes to a pre-resolved `app.organization_id`
 * combined with an *active user membership*. Twilio webhooks carry no user
 * session, so the default `homeservices_app` role (which has `NOBYPASSRLS`)
 * cannot resolve a `TwilioNumber` by phone number (chicken-and-egg) nor write
 * tenant rows.
 *
 * Webhook ingestion therefore requires a dedicated ingestion DB role with
 * `BYPASSRLS` (or `SECURITY DEFINER` lookup functions) provisioned via a
 * follow-up migration, plus a second Prisma pool pointed at that role. This
 * module is wired against that contract: every method opens a short
 * transaction, labels `app.organization_id` for audit, and performs the
 * tenant operation. Once the ingestion role exists these methods work as-is;
 * until then the unit-tested screening logic is exercised through the
 * in-memory fake repository in `lead-screening.test.ts`.
 */

/** Label the transaction's RLS/audit context with the resolved organization. */
async function setOrgContext(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}

function toLeadRecord(lead: Prisma.LeadGetPayload<{}>): LeadRecord {
  return {
    id: lead.id,
    organizationId: lead.organizationId,
    source: lead.source,
    status: lead.status,
    urgency: lead.urgency,
    customerName: lead.customerName,
    customerPhone: lead.customerPhone,
    customerAddress: lead.customerAddress,
    serviceType: lead.serviceType,
    serviceDescription: lead.serviceDescription,
    preferredTimeWindow: lead.preferredTimeWindow,
    qualifyingQuestions: (lead.qualifyingQuestions as Record<string, unknown>) ?? {},
    aiTranscript: lead.aiTranscript,
    aiSummary: lead.aiSummary,
    notes: lead.notes,
  };
}

function toCallLogRecord(log: Prisma.CallLogGetPayload<{}>): CallLogRecord {
  return {
    id: log.id,
    organizationId: log.organizationId,
    leadId: log.leadId,
    twilioCallSid: log.twilioCallSid,
    callerNumber: log.callerNumber,
    direction: log.direction,
    aiHandled: log.aiHandled,
    aiAction: log.aiAction,
    outcome: log.outcome,
  };
}

function toSmsLogRecord(log: Prisma.SmsLogGetPayload<{}>): SmsLogRecord {
  return {
    id: log.id,
    organizationId: log.organizationId,
    leadId: log.leadId,
    twilioMessageSid: log.twilioMessageSid,
    fromNumber: log.fromNumber,
    toNumber: log.toNumber,
    direction: log.direction,
    body: log.body,
    aiHandled: log.aiHandled,
    aiAction: log.aiAction,
  };
}

function toOrgSettings(
  organizationId: string,
  settings: Prisma.OrganizationSettingsGetPayload<{}>,
): OrgSettings {
  return {
    organizationId,
    companyName: settings.companyName,
    timezone: settings.timezone,
    serviceTypes: settings.serviceTypes,
    voiceGreeting: settings.voiceGreeting,
    voiceAiEnabled: settings.voiceAiEnabled,
    emergencyKeywords: settings.emergencyKeywords,
    onCallTechMembershipId: settings.onCallTechMembershipId,
    smsAutoReplyEnabled: settings.smsAutoReplyEnabled,
    smsAutoReplyMessage: settings.smsAutoReplyMessage,
    fromPhone: settings.fromPhone,
  };
}

/**
 * Build a {@link LeadScreeningRepository} that persists through the base
 * Prisma client. Call this once per webhook request (it holds no mutable
 * state).
 */
export function createLeadIngestionRepository(): LeadScreeningRepository {
  return {
    async resolveOrgByInboundNumber(phoneNumber: string): Promise<OrgContext | null> {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        // Bootstrap lookup: the inbound number uniquely identifies the org.
        // Requires the ingestion role (see module docs) to read twilio_numbers
        // without a pre-resolved organization context.
        const number = await tx.twilioNumber.findFirst({
          where: { phoneNumber, isActive: true },
        });
        if (!number) return null;

        await setOrgContext(tx, number.organizationId);
        const [organization, settings] = await Promise.all([
          tx.organization.findUnique({ where: { id: number.organizationId } }),
          tx.organizationSettings.findUnique({ where: { organizationId: number.organizationId } }),
        ]);
        if (!settings) return null;

        return {
          organizationId: number.organizationId,
          organizationName: organization?.name ?? settings.companyName ?? '',
          settings: toOrgSettings(number.organizationId, settings),
          inboundNumber: phoneNumber,
        };
      });
    },

    async findOpenLeadByPhone(organizationId, phone) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const lead = await tx.lead.findFirst({
          where: {
            organizationId,
            customerPhone: phone,
            status: { in: ['NEW', 'QUALIFYING'] },
          },
          orderBy: { createdAt: 'desc' },
        });
        return lead ? toLeadRecord(lead) : null;
      });
    },

    async findLeadById(id) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const lead = await tx.lead.findUnique({ where: { id } });
        if (!lead) return null;
        await setOrgContext(tx, lead.organizationId);
        return toLeadRecord(lead);
      });
    },

    async createLead(input: CreateLeadInput): Promise<LeadRecord> {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const lead = await tx.lead.create({
          data: {
            organizationId: input.organizationId,
            source: input.source,
            status: input.status,
            urgency: input.urgency,
            customerPhone: input.customerPhone,
            customerName: input.customerName ?? undefined,
            customerAddress: input.customerAddress ?? undefined,
            serviceType: input.serviceType ?? undefined,
            serviceDescription: input.serviceDescription ?? undefined,
            preferredTimeWindow: input.preferredTimeWindow ?? undefined,
            qualifyingQuestions: (input.qualifyingQuestions ?? {}) as Prisma.InputJsonValue,
            aiTranscript: input.aiTranscript ?? undefined,
            aiSummary: input.aiSummary ?? undefined,
            notes: input.notes ?? undefined,
          },
        });
        return toLeadRecord(lead);
      });
    },

    async updateLead(id, patch: UpdateLeadPatch): Promise<LeadRecord> {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const existing = await tx.lead.findUnique({ where: { id } });
        if (!existing) throw new Error(`lead ${id} not found`);
        await setOrgContext(tx, existing.organizationId);

        const data: Prisma.LeadUpdateInput = {};
        if (patch.status !== undefined) data.status = patch.status;
        if (patch.urgency !== undefined) data.urgency = patch.urgency;
        if (patch.customerName !== undefined) data.customerName = patch.customerName;
        if (patch.customerPhone !== undefined) data.customerPhone = patch.customerPhone;
        if (patch.customerAddress !== undefined) data.customerAddress = patch.customerAddress;
        if (patch.serviceType !== undefined) data.serviceType = patch.serviceType;
        if (patch.serviceDescription !== undefined) data.serviceDescription = patch.serviceDescription;
        if (patch.preferredTimeWindow !== undefined) data.preferredTimeWindow = patch.preferredTimeWindow;
        if (patch.qualifyingQuestions !== undefined) {
          data.qualifyingQuestions = patch.qualifyingQuestions as Prisma.InputJsonValue;
        }
        if (patch.aiTranscript !== undefined) data.aiTranscript = patch.aiTranscript;
        if (patch.aiSummary !== undefined) data.aiSummary = patch.aiSummary;
        if (patch.notes !== undefined) data.notes = patch.notes;

        const lead = await tx.lead.update({ where: { id }, data });
        return toLeadRecord(lead);
      });
    },

    async createCallLog(input: CreateCallLogInput): Promise<CallLogRecord> {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const log = await tx.callLog.create({
          data: {
            organizationId: input.organizationId,
            lead: { connect: { id: input.leadId } },
            twilioCallSid: input.twilioCallSid,
            callerNumber: input.callerNumber,
            direction: input.direction,
            aiHandled: input.aiHandled,
            aiAction: input.aiAction ?? undefined,
            outcome: input.outcome ?? undefined,
          },
        });
        return toCallLogRecord(log);
      });
    },

    async updateCallLog(id, patch) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const existing = await tx.callLog.findUnique({ where: { id } });
        if (!existing) throw new Error(`call log ${id} not found`);
        await setOrgContext(tx, existing.organizationId);
        const data: Prisma.CallLogUpdateInput = {};
        if (patch.aiHandled !== undefined) data.aiHandled = patch.aiHandled;
        if (patch.aiAction !== undefined) data.aiAction = patch.aiAction;
        if (patch.outcome !== undefined) data.outcome = patch.outcome;
        if (patch.durationSeconds !== undefined) data.durationSeconds = patch.durationSeconds;
        if (patch.transcript !== undefined) data.transcript = patch.transcript;
        const log = await tx.callLog.update({ where: { id }, data });
        return toCallLogRecord(log);
      });
    },

    async createSmsLog(input: CreateSmsLogInput): Promise<SmsLogRecord> {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const log = await tx.smsLog.create({
          data: {
            organizationId: input.organizationId,
            lead: input.leadId ? { connect: { id: input.leadId } } : undefined,
            twilioMessageSid: input.twilioMessageSid,
            fromNumber: input.fromNumber,
            toNumber: input.toNumber,
            direction: input.direction,
            body: input.body,
            aiHandled: input.aiHandled,
            aiAction: input.aiAction ?? undefined,
          },
        });
        return toSmsLogRecord(log);
      });
    },

    async isZipInServiceArea(organizationId, zipCode) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const area = await tx.serviceArea.findFirst({
          where: { organizationId, isActive: true, zipCodes: { has: zipCode } },
          select: { id: true },
        });
        return area !== null;
      });
    },

    async getOnCallTechPhone(organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const settings = await tx.organizationSettings.findUnique({
          where: { organizationId },
          select: { onCallTechMembershipId: true },
        });
        if (!settings?.onCallTechMembershipId) return null;
        const technician = await tx.technician.findFirst({
          where: {
            organizationId,
            membershipId: settings.onCallTechMembershipId,
            isActive: true,
          },
          select: { phone: true },
        });
        return technician?.phone ?? null;
      });
    },
  };
}

/**
 * Resolve the Twilio auth token used for webhook signature validation.
 * Centralized so route handlers stay declarative.
 */
export function getTwilioAuthToken(): string {
  return process.env.TWILIO_AUTH_TOKEN ?? '';
}
