import { Prisma } from '@/generated/prisma/client';
import type {
  CommunicationChannel,
  CommunicationDirection,
  CommunicationType,
  EstimateStatus,
  JobStatus,
  ReviewSource,
} from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * User-facing customer repository. Every method opens a short transaction,
 * labels the RLS/audit context with the resolved user and organization, and
 * scopes reads/writes by `organizationId`.
 *
 * Invoked from authenticated page/action contexts, each transaction sets both
 * `app.user_id` and `app.organization_id` to satisfy the `tenant_isolation`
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

export type CustomerSummary = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  totalJobs: number;
  lastJobDate: Date | null;
  tags: string[];
  createdAt: Date;
};

export type CustomerJobEntry = {
  id: string;
  title: string;
  status: JobStatus;
  serviceType: string | null;
  scheduledStart: Date | null;
  createdAt: Date;
};

export type CustomerEstimateEntry = {
  id: string;
  title: string;
  status: EstimateStatus;
  total: number;
  sentAt: Date | null;
  createdAt: Date;
};

export type CustomerCommunicationEntry = {
  id: string;
  channel: CommunicationChannel;
  direction: CommunicationDirection;
  type: CommunicationType;
  subject: string | null;
  body: string | null;
  sentAt: Date | null;
  createdAt: Date;
};

export type CustomerReviewEntry = {
  id: string;
  source: ReviewSource;
  authorName: string;
  rating: number;
  body: string | null;
  publishedAt: Date;
};

export type CustomerSmsEntry = {
  id: string;
  direction: CommunicationDirection;
  fromNumber: string;
  toNumber: string;
  body: string;
  createdAt: Date;
};

export type CustomerDetail = CustomerSummary & {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  notes: string | null;
  doNotContact: boolean;
  sourceLeadId: string | null;
  jobs: CustomerJobEntry[];
  estimates: CustomerEstimateEntry[];
  communications: CustomerCommunicationEntry[];
  reviews: CustomerReviewEntry[];
  smsLogs: CustomerSmsEntry[];
};

export type CreateCustomerInput = {
  organizationId: string;
  name: string;
  phone: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  tags: string[];
  notes: string | null;
};

export interface CustomerRepository {
  listCustomers(userId: string, organizationId: string): Promise<CustomerSummary[]>;
  getCustomer(userId: string, organizationId: string, customerId: string): Promise<CustomerDetail | null>;
  createCustomer(userId: string, input: CreateCustomerInput): Promise<CustomerSummary>;
  updateCustomerTags(
    userId: string,
    organizationId: string,
    customerId: string,
    tags: string[],
  ): Promise<CustomerSummary | null>;
}

/** Join the address fragments into a single formatted line, skipping empties. */
export function formatCustomerAddress(customer: {
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
}): string | null {
  const parts = [
    customer.addressLine1,
    customer.addressLine2,
    customer.city,
    customer.region,
    customer.postalCode,
  ]
    .map((part) => part?.trim() ?? '')
    .filter((part) => part.length > 0);
  return parts.length > 0 ? parts.join(', ') : null;
}

function toCustomerSummary(row: Prisma.CustomerGetPayload<{}>): CustomerSummary {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    totalJobs: row.totalJobs,
    lastJobDate: row.lastJobDate,
    tags: row.tags,
    createdAt: row.createdAt,
  };
}

function toJobEntry(row: Prisma.JobGetPayload<{}>): CustomerJobEntry {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    serviceType: row.serviceType,
    scheduledStart: row.scheduledStart,
    createdAt: row.createdAt,
  };
}

function toEstimateEntry(row: Prisma.EstimateGetPayload<{}>): CustomerEstimateEntry {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    total: row.total.toNumber(),
    sentAt: row.sentAt,
    createdAt: row.createdAt,
  };
}

function toCommunicationEntry(row: Prisma.CommunicationGetPayload<{}>): CustomerCommunicationEntry {
  return {
    id: row.id,
    channel: row.channel,
    direction: row.direction,
    type: row.type,
    subject: row.subject,
    body: row.body,
    sentAt: row.sentAt,
    createdAt: row.createdAt,
  };
}

function toReviewEntry(row: Prisma.ReviewGetPayload<{}>): CustomerReviewEntry {
  return {
    id: row.id,
    source: row.source,
    authorName: row.authorName,
    rating: row.rating,
    body: row.body,
    publishedAt: row.publishedAt,
  };
}

function toSmsEntry(row: Prisma.SmsLogGetPayload<{}>): CustomerSmsEntry {
  return {
    id: row.id,
    direction: row.direction,
    fromNumber: row.fromNumber,
    toNumber: row.toNumber,
    body: row.body,
    createdAt: row.createdAt,
  };
}

type CustomerDetailRow = Prisma.CustomerGetPayload<{
  include: {
    jobs: { orderBy: { createdAt: 'desc' } };
    estimates: { orderBy: { createdAt: 'desc' } };
    communications: { orderBy: { createdAt: 'desc' } };
    reviews: { orderBy: { publishedAt: 'desc' } };
    smsLogs: { orderBy: { createdAt: 'desc' } };
  };
}>;

function toCustomerDetail(row: CustomerDetailRow): CustomerDetail {
  return {
    ...toCustomerSummary(row),
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    region: row.region,
    postalCode: row.postalCode,
    notes: row.notes,
    doNotContact: row.doNotContact,
    sourceLeadId: row.sourceLeadId,
    jobs: row.jobs.map(toJobEntry),
    estimates: row.estimates.map(toEstimateEntry),
    communications: row.communications.map(toCommunicationEntry),
    reviews: row.reviews.map(toReviewEntry),
    smsLogs: row.smsLogs.map(toSmsEntry),
  };
}

/**
 * Build a {@link CustomerRepository} that persists through the base Prisma
 * client. Holds no mutable state; call once per request.
 */
export function createCustomerRepository(): CustomerRepository {
  return {
    async listCustomers(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const customers = await tx.customer.findMany({
          where: { organizationId },
          orderBy: { name: 'asc' },
        });
        return customers.map(toCustomerSummary);
      });
    },

    async getCustomer(userId, organizationId, customerId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const customer = await tx.customer.findUnique({
          where: { organizationId_id: { organizationId, id: customerId } },
          include: {
            jobs: { orderBy: { createdAt: 'desc' } },
            estimates: { orderBy: { createdAt: 'desc' } },
            communications: { orderBy: { createdAt: 'desc' } },
            reviews: { orderBy: { publishedAt: 'desc' } },
            smsLogs: { orderBy: { createdAt: 'desc' } },
          },
        });
        if (!customer) return null;
        return toCustomerDetail(customer);
      });
    },

    async createCustomer(userId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, input.organizationId);
        const customer = await tx.customer.create({
          data: {
            organizationId: input.organizationId,
            name: input.name,
            phone: input.phone ?? undefined,
            email: input.email ?? undefined,
            addressLine1: input.addressLine1 ?? undefined,
            addressLine2: input.addressLine2 ?? undefined,
            city: input.city ?? undefined,
            region: input.region ?? undefined,
            postalCode: input.postalCode ?? undefined,
            tags: input.tags,
            notes: input.notes ?? undefined,
          },
        });
        return toCustomerSummary(customer);
      });
    },

    async updateCustomerTags(userId, organizationId, customerId, tags) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.customer.findUnique({
          where: { organizationId_id: { organizationId, id: customerId } },
        });
        if (!existing) return null;
        const updated = await tx.customer.update({
          where: { id: customerId },
          data: { tags },
        });
        return toCustomerSummary(updated);
      });
    },
  };
}
