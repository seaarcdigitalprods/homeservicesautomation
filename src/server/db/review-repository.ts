import { Prisma } from '@/generated/prisma/client';
import type { ReviewSource } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * User-facing review repository. Every method opens a short transaction,
 * labels the RLS/audit context with the resolved user and organization, and
 * scopes reads by `organizationId` — mirroring the `lead-repository` /
 * `customer-repository` pattern so the `tenant_isolation` policy's
 * `app_has_active_membership(organization_id)` check is satisfied.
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

export type ReviewSummary = {
  id: string;
  source: ReviewSource;
  authorName: string;
  rating: number;
  body: string | null;
  permalink: string | null;
  publishedAt: string;
  /** e.g. "PUBLISHED" when a response has been posted back to the platform. */
  responseStatus: string | null;
  aiSentiment: string | null;
  aiSuggestedResponse: string | null;
  aiTopics: string[];
  customerName: string | null;
};

export type ReviewConnectionSummary = {
  id: string;
  source: ReviewSource;
  label: string;
  state: string;
  lastSyncedAt: string | null;
};

export type ReviewListFilter = {
  rating?: number;
  source?: ReviewSource;
  /** `true` → only reviews with a published response; `false` → only unanswered. */
  responded?: boolean;
};

function toReviewSummary(
  row: Prisma.ReviewGetPayload<{ include: { customer: { select: { name: true } } } }>,
): ReviewSummary {
  return {
    id: row.id,
    source: row.source,
    authorName: row.authorName,
    rating: row.rating,
    body: row.body,
    permalink: row.permalink,
    publishedAt: row.publishedAt.toISOString(),
    responseStatus: row.responseStatus,
    aiSentiment: row.aiSentiment,
    aiSuggestedResponse: row.aiSuggestedResponse,
    aiTopics: row.aiTopics,
    customerName: row.customer?.name ?? null,
  };
}

function toReviewConnectionSummary(
  row: Prisma.ReviewConnectionGetPayload<{}>,
): ReviewConnectionSummary {
  return {
    id: row.id,
    source: row.source,
    label: row.label,
    state: row.state,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
  };
}

export interface ReviewRepository {
  listReviews(
    userId: string,
    organizationId: string,
    filter?: ReviewListFilter,
  ): Promise<ReviewSummary[]>;
  countUnanswered(userId: string, organizationId: string): Promise<number>;
  listReviewConnections(userId: string, organizationId: string): Promise<ReviewConnectionSummary[]>;
}

/**
 * Build a {@link ReviewRepository} that persists through the base Prisma client.
 * Holds no mutable state; call once per request.
 */
export function createReviewRepository(): ReviewRepository {
  return {
    async listReviews(userId, organizationId, filter) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const where: Prisma.ReviewWhereInput = { organizationId };
        if (filter?.rating) where.rating = filter.rating;
        if (filter?.source) where.source = filter.source;
        if (filter?.responded === true) {
          where.responseStatus = 'PUBLISHED';
        } else if (filter?.responded === false) {
          where.responseStatus = { not: 'PUBLISHED' };
        }
        const reviews = await tx.review.findMany({
          where,
          include: { customer: { select: { name: true } } },
          orderBy: { publishedAt: 'desc' },
        });
        return reviews.map(toReviewSummary);
      });
    },

    async countUnanswered(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        return tx.review.count({
          where: {
            organizationId,
            responseStatus: { not: 'PUBLISHED' },
          },
        });
      });
    },

    async listReviewConnections(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const connections = await tx.reviewConnection.findMany({
          where: { organizationId },
          orderBy: { source: 'asc' },
        });
        return connections.map(toReviewConnectionSummary);
      });
    },
  };
}
