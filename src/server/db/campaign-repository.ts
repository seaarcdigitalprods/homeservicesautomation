import { Prisma } from '@/generated/prisma/client';
import type {
  CampaignStatus,
  CampaignType,
  CommunicationChannel,
  CommunicationType,
} from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';
import type {
  CampaignFilterCriteria,
  CampaignRecipient,
  CreateCampaignInput,
} from '@/server/services/campaigns';

/**
 * User-facing campaign repository for the campaigns surface. Every method
 * opens a short transaction, labels the RLS/audit context with the resolved
 * user and organization, and scopes reads/writes by `organizationId` —
 * mirroring the `lead-repository` / `customer-repository` pattern so the
 * `tenant_isolation` policy's `app_has_active_membership(organization_id)`
 * check is satisfied.
 *
 * This provides the list/detail/create/preview operations the pages and API
 * need. The outbound dispatch engine (`runCampaign` in the campaigns service)
 * is wired separately against its own repository contract and DB role.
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

export type CampaignSummary = {
  id: string;
  type: CampaignType;
  status: CampaignStatus;
  name: string;
  description: string | null;
  templateId: string | null;
  templateName: string | null;
  totalRecipients: number;
  sentCount: number;
  scheduledAt: string | null;
  createdAt: string;
};

export type CampaignDetail = CampaignSummary & {
  filterCriteria: CampaignFilterCriteria;
  startedAt: string | null;
  completedAt: string | null;
};

export type CampaignTemplateOption = {
  id: string;
  name: string;
  /** Communication template type (maps from the campaign type). */
  type: CommunicationType;
  channel: CommunicationChannel;
  subject: string | null;
  body: string;
};

export type CampaignPreviewResult = {
  total: number;
  recipients: CampaignRecipient[];
};

export type CreateCampaignRecordInput = CreateCampaignInput & {
  status?: CampaignStatus;
};

type CampaignRow = Prisma.CampaignGetPayload<{}>;

/**
 * Resolve the human-readable name for each campaign's `templateId`. The
 * `Campaign` model keeps `templateId` as a bare UUID (no `@relation`), so
 * Prisma does not generate a `CampaignInclude` type — we batch-fetch the
 * `communicationTemplate` rows ourselves and join by id.
 */
async function resolveTemplateNames(
  tx: Prisma.TransactionClient,
  organizationId: string,
  templateIds: string[],
): Promise<Map<string, string>> {
  if (templateIds.length === 0) return new Map();
  const templates = await tx.communicationTemplate.findMany({
    where: { organizationId, id: { in: templateIds } },
    select: { id: true, name: true },
  });
  return new Map(templates.map((template) => [template.id, template.name]));
}

function templateNameFrom(
  row: CampaignRow,
  templateNames: Map<string, string>,
): string | null {
  return row.templateId ? templateNames.get(row.templateId) ?? null : null;
}

function toCampaignSummary(row: CampaignRow, templateName: string | null): CampaignSummary {
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    name: row.name,
    description: row.description,
    templateId: row.templateId,
    templateName,
    totalRecipients: row.totalRecipients,
    sentCount: row.sentCount,
    scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toCampaignDetail(row: CampaignRow, templateName: string | null): CampaignDetail {
  return {
    ...toCampaignSummary(row, templateName),
    filterCriteria: (row.filterCriteria as CampaignFilterCriteria) ?? {},
    startedAt: row.startedAt ? row.startedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
  };
}

function toTemplateOption(
  row: Prisma.CommunicationTemplateGetPayload<{}>,
): CampaignTemplateOption {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    channel: row.channel,
    subject: row.subject,
    body: row.body,
  };
}

/**
 * Translate the campaign customer filter into a Prisma `CustomerWhereInput`.
 * `tags` matches any-of, `serviceType` matches customers with at least one job
 * of that type, and the last-job window is applied via `Customer.lastJobDate`.
 */
function filterToCustomerWhere(
  organizationId: string,
  filter: CampaignFilterCriteria,
): Prisma.CustomerWhereInput {
  const where: Prisma.CustomerWhereInput = { organizationId };
  if (filter.excludeDoNotContact !== false) where.doNotContact = false;
  if (filter.tags && filter.tags.length > 0) {
    where.tags = { hasSome: filter.tags };
  }
  if (filter.serviceType) {
    where.jobs = { some: { serviceType: filter.serviceType } };
  }
  if (filter.lastJobAfter || filter.lastJobBefore) {
    const lastJobDate: Prisma.DateTimeFilter = {};
    if (filter.lastJobAfter) lastJobDate.gte = new Date(filter.lastJobAfter);
    if (filter.lastJobBefore) lastJobDate.lt = new Date(filter.lastJobBefore);
    where.lastJobDate = lastJobDate;
  }
  return where;
}

export interface CampaignRepository {
  listCampaigns(userId: string, organizationId: string): Promise<CampaignSummary[]>;
  getCampaign(
    userId: string,
    organizationId: string,
    campaignId: string,
  ): Promise<CampaignDetail | null>;
  createCampaign(userId: string, input: CreateCampaignRecordInput): Promise<CampaignSummary>;
  previewRecipients(
    userId: string,
    organizationId: string,
    filter: CampaignFilterCriteria,
  ): Promise<CampaignPreviewResult>;
  listTemplates(userId: string, organizationId: string): Promise<CampaignTemplateOption[]>;
}

/**
 * Build a {@link CampaignRepository} that persists through the base Prisma
 * client. Holds no mutable state; call once per request.
 */
export function createCampaignRepository(): CampaignRepository {
  return {
    async listCampaigns(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const campaigns = await tx.campaign.findMany({
          where: { organizationId },
          orderBy: { createdAt: 'desc' },
        });
        const templateIds = campaigns
          .map((campaign) => campaign.templateId)
          .filter((id): id is string => id !== null);
        const templateNames = await resolveTemplateNames(tx, organizationId, templateIds);
        return campaigns.map((campaign) =>
          toCampaignSummary(campaign, templateNameFrom(campaign, templateNames)),
        );
      });
    },

    async getCampaign(userId, organizationId, campaignId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const campaign = await tx.campaign.findUnique({
          where: { organizationId_id: { organizationId, id: campaignId } },
        });
        if (!campaign) return null;
        const templateNames = await resolveTemplateNames(
          tx,
          organizationId,
          campaign.templateId ? [campaign.templateId] : [],
        );
        return toCampaignDetail(campaign, templateNameFrom(campaign, templateNames));
      });
    },

    async createCampaign(userId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, input.organizationId);
        const status: CampaignStatus =
          input.status ?? (input.scheduledAt ? 'SCHEDULED' : 'DRAFT');
        const campaign = await tx.campaign.create({
          data: {
            organizationId: input.organizationId,
            type: input.type,
            status,
            name: input.name,
            description: input.description ?? null,
            templateId: input.templateId ?? null,
            filterCriteria: (input.filterCriteria ?? {}) as Prisma.InputJsonValue,
            scheduledAt: input.scheduledAt ?? null,
          },
        });
        const templateNames = await resolveTemplateNames(
          tx,
          input.organizationId,
          campaign.templateId ? [campaign.templateId] : [],
        );
        return toCampaignSummary(campaign, templateNameFrom(campaign, templateNames));
      });
    },

    async previewRecipients(userId, organizationId, filter) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const where = filterToCustomerWhere(organizationId, filter);
        const [total, rows] = await Promise.all([
          tx.customer.count({ where }),
          tx.customer.findMany({
            where,
            select: { id: true, name: true, phone: true, email: true },
            take: 25,
            orderBy: { name: 'asc' },
          }),
        ]);
        const recipients: CampaignRecipient[] = rows.map((row) => ({
          customerId: row.id,
          customerName: row.name,
          phone: row.phone,
          email: row.email,
        }));
        return { total, recipients };
      });
    },

    async listTemplates(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const templates = await tx.communicationTemplate.findMany({
          where: { organizationId, isActive: true },
          orderBy: { name: 'asc' },
        });
        return templates.map(toTemplateOption);
      });
    },
  };
}
