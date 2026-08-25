import { Prisma } from '@/generated/prisma/client';
import { getBasePrisma } from '@/server/db/prisma';
import { RESPONDABLE_STATUSES } from '@/server/services/estimate-generation';
import type {
  CreateEstimateInput,
  CreateEstimatePhotoInput,
  EstimateCompanyBranding,
  EstimateLineItemCategory,
  EstimateLineItemRecord,
  EstimatePhotoRecord,
  EstimateRecord,
  EstimateRepository,
  EstimateSettings,
  EstimateStatus,
  JobTemplateDefaultItem,
  JobTemplateRecord,
  PhotoAnalysisResult,
  PublicEstimateView,
} from '@/server/services/estimate-generation';

/**
 * Production {@link EstimateRepository} backed by Prisma.
 *
 * IMPORTANT — row-level security prerequisite (mirrors `lead-ingestion.ts`):
 * The estimate tables (`estimates`, `estimate_line_items`, `estimate_photos`,
 * `organization_settings`, `job_templates`) are governed by RLS policies scoped
 * to a pre-resolved `app.organization_id` combined with an *active user
 * membership*. Two call sites here have no user session:
 *   - public estimate access (`/e/[estimateId]?token=…`) and the customer
 *     approve/reject actions carry only an `Estimate.accessToken`, so the
 *     estimate must be read by id *before* its organization is known
 *     (chicken-and-egg);
 *   - the AI generation flow is owner-initiated but goes through this service
 *     repository rather than `withTenantRepository`.
 *
 * Both therefore require a dedicated estimate-access DB role with `BYPASSRLS`
 * (or `SECURITY DEFINER` lookup functions) provisioned via a follow-up
 * migration, plus a Prisma pool pointed at that role. This module is wired
 * against that contract: every method opens a short transaction, labels
 * `app.organization_id` for audit as soon as the organization is resolved, and
 * performs the tenant operation. Once the role exists these methods work as-is;
 * until then the unit-tested generation logic is exercised through the
 * in-memory fake repository in `estimate-generation.test.ts`.
 */

/** Label the transaction's RLS/audit context with the resolved organization. */
async function setOrgContext(
  transaction: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  await transaction.$executeRaw`SELECT set_config('app.organization_id', ${organizationId}, true)`;
}

function statusAllowsResponse(status: EstimateStatus): boolean {
  return (RESPONDABLE_STATUSES as readonly EstimateStatus[]).includes(status);
}

function toLineItemRecord(row: Prisma.EstimateLineItemGetPayload<{}>): EstimateLineItemRecord {
  return {
    id: row.id,
    estimateId: row.estimateId,
    description: row.description,
    category: row.category as EstimateLineItemCategory,
    quantity: row.quantity.toNumber(),
    unitPrice: row.unitPrice.toNumber(),
    total: row.total.toNumber(),
    sortOrder: row.sortOrder,
    aiGenerated: row.aiGenerated,
    aiEvidence: row.aiEvidence,
  };
}

function toPhotoRecord(row: Prisma.EstimatePhotoGetPayload<{}>): EstimatePhotoRecord {
  return {
    id: row.id,
    estimateId: row.estimateId,
    storageKey: row.storageKey,
    originalName: row.originalName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    aiAnalysis: (row.aiAnalysis as PhotoAnalysisResult | null) ?? null,
  };
}

function toEstimateRecord(
  row: Prisma.EstimateGetPayload<{ include: { lineItems: true; photos: true } }>,
): EstimateRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    status: row.status,
    title: row.title,
    description: row.description,
    notes: row.notes,
    laborTotal: row.laborTotal.toNumber(),
    materialsTotal: row.materialsTotal.toNumber(),
    markupPercent: row.markupPercent.toNumber(),
    discountAmount: row.discountAmount.toNumber(),
    taxRate: row.taxRate.toNumber(),
    subtotal: row.subtotal.toNumber(),
    total: row.total.toNumber(),
    accessToken: row.accessToken,
    validUntil: row.validUntil,
    version: row.version,
    aiModelVersion: row.aiModelVersion,
    rejectionReason: row.rejectionReason,
    lineItems: row.lineItems
      .map(toLineItemRecord)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    photos: row.photos.map(toPhotoRecord),
  };
}

function toSettings(row: Prisma.OrganizationSettingsGetPayload<{}>): EstimateSettings {
  return {
    organizationId: row.organizationId,
    companyName: row.companyName,
    defaultLaborRate: row.defaultLaborRate.toNumber(),
    defaultMarkupPercent: row.defaultMarkupPercent.toNumber(),
    defaultTaxRate: row.defaultTaxRate.toNumber(),
    estimateValidityDays: row.estimateValidityDays,
    logoUrl: row.logoUrl,
  };
}

function toJobTemplate(row: Prisma.JobTemplateGetPayload<{}>): JobTemplateRecord {
  const raw = Array.isArray(row.defaultItems) ? row.defaultItems : [];
  const defaultItems: JobTemplateDefaultItem[] = raw.map((item) => {
    const obj = (item ?? {}) as Record<string, unknown>;
    return {
      description: String(obj.description ?? ''),
      category: String(obj.category ?? 'OTHER') as EstimateLineItemCategory,
      quantity: Number(obj.quantity ?? 1),
    };
  });
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    category: row.category,
    defaultItems,
    estimatedHours: row.estimatedHours ? row.estimatedHours.toNumber() : null,
  };
}

function toBranding(
  organization: Prisma.OrganizationGetPayload<{}> | null,
  settings: Prisma.OrganizationSettingsGetPayload<{}> | null,
): EstimateCompanyBranding {
  return {
    name: organization?.name ?? settings?.companyName ?? '',
    logoUrl: settings?.logoUrl ?? organization?.logoUrl ?? null,
  };
}

/**
 * Build an {@link EstimateRepository} that persists through the base Prisma
 * client. Call this once per request (it holds no mutable state).
 */
export function createEstimateRepository(): EstimateRepository {
  return {
    async getSettings(organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const settings = await tx.organizationSettings.findUnique({
          where: { organizationId },
        });
        return settings ? toSettings(settings) : null;
      });
    },

    async getJobTemplate(organizationId, templateId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, organizationId);
        const template = await tx.jobTemplate.findFirst({
          where: { id: templateId, organizationId, isActive: true },
        });
        return template ? toJobTemplate(template) : null;
      });
    },

    async createEstimate(input: CreateEstimateInput) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const estimate = await tx.estimate.create({
          data: {
            organizationId: input.organizationId,
            createdById: input.createdById,
            templateId: input.templateId ?? undefined,
            leadId: input.leadId ?? undefined,
            customerId: input.customerId ?? undefined,
            status: 'DRAFT',
            title: input.title,
            description: input.description ?? undefined,
            notes: input.notes ?? undefined,
            laborTotal: input.laborTotal,
            materialsTotal: input.materialsTotal,
            markupPercent: input.markupPercent,
            discountAmount: input.discountAmount,
            taxRate: input.taxRate,
            subtotal: input.subtotal,
            total: input.total,
            aiGenerated: true,
            aiModelVersion: input.aiModelVersion ?? undefined,
            validUntil: input.validUntil ?? undefined,
            version: 1,
            lineItems: {
              create: input.lineItems.map((item) => ({
                organizationId: input.organizationId,
                description: item.description,
                category: item.category,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                total: item.total,
                sortOrder: item.sortOrder,
                aiGenerated: item.aiGenerated,
                aiEvidence: item.aiEvidence ?? undefined,
              })),
            },
          },
          include: { lineItems: true, photos: true },
        });
        return toEstimateRecord(estimate);
      });
    },

    async createEstimatePhoto(input: CreateEstimatePhotoInput) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, input.organizationId);
        const photo = await tx.estimatePhoto.create({
          data: {
            organizationId: input.organizationId,
            estimateId: input.estimateId,
            storageKey: input.storageKey,
            originalName: input.originalName,
            contentType: input.contentType,
            sizeBytes: input.sizeBytes,
            uploadedById: input.uploadedById,
          },
        });
        return toPhotoRecord(photo);
      });
    },

    async updatePhotoAnalysis(photoId, analysis) {
      const prisma = getBasePrisma();
      await prisma.$transaction(async (tx) => {
        const photo = await tx.estimatePhoto.findUnique({ where: { id: photoId } });
        if (!photo) return;
        await setOrgContext(tx, photo.organizationId);
        await tx.estimatePhoto.update({
          where: { id: photoId },
          data: { aiAnalysis: analysis as Prisma.InputJsonValue },
        });
      });
    },

    async findEstimateForPublicAccess(estimateId, accessToken) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        // Public access: read the estimate by id before its organization is
        // known. Requires the estimate-access role (BYPASSRLS) — see module docs.
        const estimate = await tx.estimate.findUnique({
          where: { id: estimateId },
          include: {
            lineItems: { orderBy: { sortOrder: 'asc' } },
            photos: true,
          },
        });
        if (!estimate || estimate.accessToken !== accessToken) return null;

        await setOrgContext(tx, estimate.organizationId);
        const [organization, settings] = await Promise.all([
          tx.organization.findUnique({ where: { id: estimate.organizationId } }),
          tx.organizationSettings.findUnique({
            where: { organizationId: estimate.organizationId },
          }),
        ]);
        return {
          estimate: toEstimateRecord(estimate),
          company: toBranding(organization, settings),
        } satisfies PublicEstimateView;
      });
    },

    async approveEstimate(estimateId, accessToken) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const estimate = await tx.estimate.findUnique({ where: { id: estimateId } });
        if (!estimate || estimate.accessToken !== accessToken) return null;
        if (!statusAllowsResponse(estimate.status)) return null;
        await setOrgContext(tx, estimate.organizationId);
        const updated = await tx.estimate.update({
          where: { id: estimateId },
          data: { status: 'APPROVED', approvedAt: new Date(), viewedAt: estimate.viewedAt ?? new Date() },
          include: { lineItems: true, photos: true },
        });
        return toEstimateRecord(updated);
      });
    },

    async rejectEstimate(estimateId, accessToken, reason) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        const estimate = await tx.estimate.findUnique({ where: { id: estimateId } });
        if (!estimate || estimate.accessToken !== accessToken) return null;
        if (!statusAllowsResponse(estimate.status)) return null;
        const trimmed = reason.trim();
        if (trimmed.length === 0) return null;
        await setOrgContext(tx, estimate.organizationId);
        const updated = await tx.estimate.update({
          where: { id: estimateId },
          data: {
            status: 'REJECTED',
            rejectedAt: new Date(),
            rejectionReason: trimmed,
            viewedAt: estimate.viewedAt ?? new Date(),
          },
          include: { lineItems: true, photos: true },
        });
        return toEstimateRecord(updated);
      });
    },
  };
}
