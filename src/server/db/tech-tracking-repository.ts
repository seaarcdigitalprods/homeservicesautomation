import { Prisma } from '@/generated/prisma/client';
import type { JobStatus, TechStatus } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';
import { formatCustomerAddress } from '@/server/db/customer-repository';

import type {
  CurrentJobInfo,
  EnRouteContext,
  JobAddressParts,
  TechStatusRecord,
  TechTrackingRepository,
} from '@/server/services/tech-tracking';

/**
 * Production {@link TechTrackingRepository} backed by Prisma.
 *
 * Like the schedule/dispatch repositories, every method opens a short
 * transaction, labels the RLS/audit context with the resolved user and
 * organization (`app.user_id` + `app.organization_id`), and scopes reads/writes
 * by `organizationId` (the composite unique `(organizationId, id)` keeps
 * single-row technician lookups tenant-safe).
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

/** Job statuses that count as an in-flight visit for a technician. */
const ACTIVE_JOB_STATUSES: JobStatus[] = ['IN_PROGRESS', 'SCHEDULED'];

const jobInclude = {
  customer: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      region: true,
      postalCode: true,
    },
  },
} satisfies Prisma.JobInclude;

type JobRow = Prisma.JobGetPayload<{ include: typeof jobInclude }>;

function startOfToday(reference: Date = new Date()): Date {
  const start = new Date(reference);
  start.setHours(0, 0, 0, 0);
  return start;
}

/**
 * Pick the technician's "current" job from a chronologically ordered list:
 * an in-progress job wins, otherwise the earliest scheduled job. Returns `null`
 * when no active job remains.
 */
function pickCurrentJob(jobs: JobRow[]): JobRow | null {
  if (jobs.length === 0) return null;
  return jobs.find((job) => job.status === 'IN_PROGRESS') ?? jobs[0];
}

function toCurrentJobInfo(job: JobRow): CurrentJobInfo {
  return {
    jobId: job.id,
    title: job.title,
    serviceType: job.serviceType,
    customerId: job.customer.id,
    customerName: job.customer.name,
    customerPhone: job.customer.phone,
    customerAddress: formatCustomerAddress(job.customer),
    scheduledStart: job.scheduledStart ? job.scheduledStart.toISOString() : null,
  };
}

function toTechStatusRecord(
  tech: Prisma.TechnicianGetPayload<{}>,
  job: JobRow | null,
): TechStatusRecord {
  const status: TechStatus = tech.status;
  const carriesJob = status === 'EN_ROUTE' || status === 'ON_SITE';
  return {
    id: tech.id,
    name: tech.name,
    status,
    lastUpdatedAt: tech.updatedAt.toISOString(),
    currentJob: carriesJob && job ? toCurrentJobInfo(job) : null,
  };
}

/**
 * Build a {@link TechTrackingRepository} that persists through the base Prisma
 * client. Holds no mutable state; call once per request.
 */
export function createTechTrackingRepository(): TechTrackingRepository {
  return {
    async getTechnicianWithStatus(userId, organizationId, technicianId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technician = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
        });
        if (!technician) return null;
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            technicianId,
            status: { in: ACTIVE_JOB_STATUSES },
            scheduledStart: { gte: startOfToday() },
          },
          include: jobInclude,
          orderBy: { scheduledStart: 'asc' },
        });
        return toTechStatusRecord(technician, pickCurrentJob(jobs));
      });
    },

    async setStatus(userId, organizationId, technicianId, status) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
        });
        if (!existing) return null;
        const updated = await tx.technician.update({
          where: { id: technicianId },
          data: { status },
        });
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            technicianId,
            status: { in: ACTIVE_JOB_STATUSES },
            scheduledStart: { gte: startOfToday() },
          },
          include: jobInclude,
          orderBy: { scheduledStart: 'asc' },
        });
        return toTechStatusRecord(updated, pickCurrentJob(jobs));
      });
    },

    async listActiveTechStatuses(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technicians = await tx.technician.findMany({
          where: { organizationId, isActive: true },
          orderBy: { name: 'asc' },
        });
        if (technicians.length === 0) return [];
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            technicianId: { in: technicians.map((tech) => tech.id) },
            status: { in: ACTIVE_JOB_STATUSES },
            scheduledStart: { gte: startOfToday() },
          },
          include: jobInclude,
          orderBy: { scheduledStart: 'asc' },
        });
        const jobsByTech = new Map<string, JobRow[]>();
        for (const job of jobs) {
          if (!job.technicianId) continue;
          const list = jobsByTech.get(job.technicianId) ?? [];
          list.push(job);
          jobsByTech.set(job.technicianId, list);
        }
        return technicians.map((tech) =>
          toTechStatusRecord(tech, pickCurrentJob(jobsByTech.get(tech.id) ?? [])),
        );
      });
    },

    async getEnRouteContext(userId, organizationId, technicianId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technician = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
          select: { id: true, name: true },
        });
        if (!technician) return null;
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            technicianId,
            status: { in: ACTIVE_JOB_STATUSES },
            scheduledStart: { gte: startOfToday() },
          },
          include: jobInclude,
          orderBy: { scheduledStart: 'asc' },
        });
        const job = pickCurrentJob(jobs);
        if (!job) return null;
        const jobAddress: JobAddressParts = {
          addressLine1: job.addressLine1,
          city: job.city,
          region: job.region,
          postalCode: job.postalCode,
        };
        const enRoute: EnRouteContext = {
          jobId: job.id,
          customerId: job.customer.id,
          technicianName: technician.name,
          scheduledStart: job.scheduledStart,
          jobAddress,
        };
        return enRoute;
      });
    },

    async isTechnicianOwnedByUser(userId, organizationId, technicianId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technician = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
          select: { membershipId: true },
        });
        if (!technician?.membershipId) return false;
        const membership = await tx.membership.findUnique({
          where: { id: technician.membershipId },
          select: { userId: true, organizationId: true, status: true },
        });
        return (
          membership?.userId === userId &&
          membership.organizationId === organizationId &&
          membership.status === 'ACTIVE'
        );
      });
    },
  };
}
