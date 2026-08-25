import { Prisma } from '@/generated/prisma/client';
import { getBasePrisma } from '@/server/db/prisma';

import type {
  CommunicationRepository,
  CommunicationRecord,
  CommunicationTemplateRecord,
  ConversationSummary,
  CreateCommunicationInput,
  UpdateCommunicationResultInput,
} from '@/server/services/communications';

/**
 * Production {@link CommunicationRepository} backed by Prisma.
 *
 * IMPORTANT — row-level security prerequisite (mirrors `estimate-repository.ts`
 * and `lead-ingestion.ts`): the tenant tables (`communications`,
 * `communication_templates`, `customers`, `reviews`) are governed by RLS
 * policies scoped to a pre-resolved `app.organization_id` combined with an
 * active user membership. Owner-facing inbox reads and the manual send flow go
 * through `withTenantRepository` at the route layer, but the dispatch path
 * (provider send + result persistence) spans multiple short transactions with
 * no single ambient session, so each method here opens its own transaction and
 * labels `app.organization_id` for audit/RLS. Once a dedicated
 * communications-access DB role exists these methods work as-is; until then the
 * unit-tested engine logic is exercised through the in-memory fake repository in
 * `communications.test.ts`.
 */

/** Label the transaction's RLS/audit context with the resolved organization. */
async function setOrgContext(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}

function toTemplateRecord(
  row: Prisma.CommunicationTemplateGetPayload<{}>,
): CommunicationTemplateRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    type: row.type,
    channel: row.channel,
    subject: row.subject,
    body: row.body,
    variables: row.variables,
    isActive: row.isActive,
  };
}

function toCommunicationRecord(
  row: Prisma.CommunicationGetPayload<{}>,
): CommunicationRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    customerId: row.customerId,
    jobId: row.jobId,
    channel: row.channel,
    direction: row.direction,
    type: row.type,
    subject: row.subject,
    body: row.body,
    templateUsed: row.templateUsed,
    aiGenerated: row.aiGenerated,
    externalMessageId: row.externalMessageId,
    idempotencyKey: row.idempotencyKey,
    externalStatus: row.externalStatus,
    externalResult: (row.externalResult as Record<string, unknown> | null) ?? null,
    status: row.status,
    statusMetadata: (row.statusMetadata as Record<string, unknown>) ?? {},
    scheduledAt: row.scheduledAt,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
  };
}

/**
 * Build a {@link CommunicationRepository} that persists through the base Prisma
 * client. Call this once per request (it holds no mutable state).
 */
export function createCommunicationRepository(): CommunicationRepository {
  return {
    async getOrganizationBranding(organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const [organization, settings] = await Promise.all([
          tx.organization.findUnique({
            where: { id: organizationId },
            select: { name: true },
          }),
          tx.organizationSettings.findUnique({
            where: { organizationId },
            select: { companyName: true, fromPhone: true, fromEmail: true },
          }),
        ]);
        return {
          name: settings?.companyName || organization?.name || '',
          fromPhone: settings?.fromPhone ?? null,
          fromEmail: settings?.fromEmail ?? null,
        };
      });
    },

    async getCustomerContact(organizationId, customerId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const customer = await tx.customer.findFirst({
          where: { id: customerId, organizationId },
          select: { name: true, phone: true, email: true },
        });
        return customer
          ? { name: customer.name, phone: customer.phone, email: customer.email }
          : null;
      });
    },

    async findTemplateByType(organizationId, type, channel) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const template = await tx.communicationTemplate.findFirst({
          where: { organizationId, type, channel, isActive: true },
          orderBy: { updatedAt: 'desc' },
        });
        return template ? toTemplateRecord(template) : null;
      });
    },

    async findCommunicationByIdempotencyKey(idempotencyKey) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const communication = await tx.communication.findUnique({
          where: { idempotencyKey },
        });
        return communication ? toCommunicationRecord(communication) : null;
      });
    },

    async createCommunication(input: CreateCommunicationInput) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const created = await tx.communication.create({
          data: {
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
            externalResult: (input.externalResult ?? undefined) as Prisma.InputJsonValue,
            status: input.status ?? 'SENT',
            statusMetadata: (input.statusMetadata ?? {}) as Prisma.InputJsonValue,
            scheduledAt: input.scheduledAt ?? null,
            sentAt: input.sentAt ?? null,
          },
        });
        return toCommunicationRecord(created);
      });
    },

    async updateCommunicationResult(id, patch: UpdateCommunicationResultInput) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const updated = await tx.communication.update({
          where: { id },
          data: {
            externalMessageId: patch.externalMessageId,
            externalStatus: patch.externalStatus,
            externalResult: (patch.externalResult ?? undefined) as Prisma.InputJsonValue,
            status: patch.status,
            statusMetadata: (patch.statusMetadata ?? undefined) as Prisma.InputJsonValue,
            sentAt: patch.sentAt,
          },
        });
        return toCommunicationRecord(updated);
      });
    },

    async hasReviewForCustomer(organizationId, customerId, sinceDate) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const count = await tx.review.count({
          where: {
            organizationId,
            customerId,
            ...(sinceDate ? { publishedAt: { gte: sinceDate } } : {}),
          },
        });
        return count > 0;
      });
    },

    async markThreadRead(organizationId, customerId) {
      const prisma = getBasePrisma();
      await prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const inbound = await tx.communication.findMany({
          where: { organizationId, customerId, direction: 'INBOUND' },
          select: { id: true, statusMetadata: true },
        });
        for (const row of inbound) {
          const meta = (row.statusMetadata as Record<string, unknown>) ?? {};
          await tx.communication.update({
            where: { id: row.id },
            data: { statusMetadata: { ...meta, read: true } },
          });
        }
      });
    },

    async listConversations(organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const rows = await tx.communication.findMany({
          where: { organizationId, customerId: { not: null } },
          include: { customer: true },
          orderBy: { createdAt: 'desc' },
        });
        const byCustomer = new Map<string, ConversationSummary>();
        for (const row of rows) {
          if (!row.customerId) continue;
          const meta = (row.statusMetadata as Record<string, unknown>) ?? {};
          const isUnreadInbound = row.direction === 'INBOUND' && meta.read !== true;
          const existing = byCustomer.get(row.customerId);
          if (!existing) {
            byCustomer.set(row.customerId, {
              customerId: row.customerId,
              customerName: row.customer?.name ?? 'Unknown customer',
              customerPhone: row.customer?.phone ?? null,
              lastMessageBody: row.body,
              lastMessageAt: row.createdAt,
              lastMessageDirection: row.direction,
              unreadCount: isUnreadInbound ? 1 : 0,
              channel: row.channel,
            });
          } else if (isUnreadInbound) {
            existing.unreadCount += 1;
          }
        }
        return [...byCustomer.values()].sort(
          (a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime(),
        );
      });
    },

    async listThreadByCustomer(organizationId, customerId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const rows = await tx.communication.findMany({
          where: { organizationId, customerId },
          orderBy: { createdAt: 'asc' },
        });
        return rows.map(toCommunicationRecord);
      });
    },

    async listTemplates(organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const rows = await tx.communicationTemplate.findMany({
          where: { organizationId, isActive: true },
          orderBy: { name: 'asc' },
        });
        return rows.map(toTemplateRecord);
      });
    },
  };
}
