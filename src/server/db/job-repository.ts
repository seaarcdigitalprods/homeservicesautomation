import { Prisma } from '@/generated/prisma/client';
import type { EstimateStatus, JobStatus } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';
import { formatCustomerAddress } from '@/server/db/customer-repository';

/**
 * User-facing job repository for the schedule/dispatch surface. Every method
 * opens a short transaction, labels the RLS/audit context with the resolved user
 * and organization, and scopes reads/writes by `organizationId` (the composite
 * unique `(organizationId, id)` keeps single-row lookups tenant-safe).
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

/** A job flattened with the customer, technician, and estimate links the
 * calendar and detail panel render. Dates are serialized to ISO strings so the
 * value can be handed straight to a client component as props. */
export type ScheduleJob = {
  id: string;
  title: string;
  description: string | null;
  serviceType: string | null;
  status: JobStatus;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  estimatedDurationMinutes: number | null;
  priority: number;
  notes: string | null;
  technicianId: string | null;
  technicianName: string | null;
  technicianColor: string | null;
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  customerEmail: string | null;
  customerAddress: string | null;
  estimateId: string | null;
  estimateStatus: EstimateStatus | null;
};

export type ScheduleJobInput = {
  jobId: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
};

export interface JobRepository {
  listJobsInRange(
    userId: string,
    organizationId: string,
    rangeStart: Date,
    rangeEnd: Date,
  ): Promise<ScheduleJob[]>;
  listUnscheduledJobs(userId: string, organizationId: string): Promise<ScheduleJob[]>;
  rescheduleJob(
    userId: string,
    organizationId: string,
    input: ScheduleJobInput,
  ): Promise<ScheduleJob | null>;
  assignTechnician(
    userId: string,
    organizationId: string,
    jobId: string,
    technicianId: string | null,
  ): Promise<ScheduleJob | null>;
  updateJobStatus(
    userId: string,
    organizationId: string,
    jobId: string,
    status: JobStatus,
  ): Promise<ScheduleJob | null>;
  updateJobNotes(
    userId: string,
    organizationId: string,
    jobId: string,
    notes: string | null,
  ): Promise<ScheduleJob | null>;
}

const jobInclude = {
  technician: { select: { id: true, name: true, color: true } },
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
  estimate: { select: { id: true, status: true } },
} satisfies Prisma.JobInclude;

type JobRow = Prisma.JobGetPayload<{ include: typeof jobInclude }>;

function toScheduleJob(row: JobRow): ScheduleJob {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    serviceType: row.serviceType,
    status: row.status,
    scheduledStart: row.scheduledStart ? row.scheduledStart.toISOString() : null,
    scheduledEnd: row.scheduledEnd ? row.scheduledEnd.toISOString() : null,
    estimatedDurationMinutes: row.estimatedDurationMinutes,
    priority: row.priority,
    notes: row.notes,
    technicianId: row.technician?.id ?? null,
    technicianName: row.technician?.name ?? null,
    technicianColor: row.technician?.color ?? null,
    customerId: row.customer.id,
    customerName: row.customer.name,
    customerPhone: row.customer.phone,
    customerEmail: row.customer.email,
    customerAddress: formatCustomerAddress(row.customer),
    estimateId: row.estimate?.id ?? null,
    estimateStatus: row.estimate?.status ?? null,
  };
}

/** Terminal statuses that should never appear in the unscheduled dispatch pool. */
const TERMINAL_JOB_STATUSES: JobStatus[] = ['COMPLETED', 'INVOICED', 'CANCELLED'];

/**
 * Build a {@link JobRepository} that persists through the base Prisma client.
 * Holds no mutable state; call once per request.
 */
export function createJobRepository(): JobRepository {
  return {
    async listJobsInRange(userId, organizationId, rangeStart, rangeEnd) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            scheduledStart: { gte: rangeStart, lt: rangeEnd },
          },
          include: jobInclude,
          orderBy: { scheduledStart: 'asc' },
        });
        return jobs.map(toScheduleJob);
      });
    },

    async listUnscheduledJobs(userId, organizationId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const jobs = await tx.job.findMany({
          where: {
            organizationId,
            scheduledStart: null,
            status: { notIn: TERMINAL_JOB_STATUSES },
          },
          include: jobInclude,
          orderBy: { priority: 'desc' },
        });
        return jobs.map(toScheduleJob);
      });
    },

    async rescheduleJob(userId, organizationId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.job.findUnique({
          where: { organizationId_id: { organizationId, id: input.jobId } },
        });
        if (!existing) return null;
        // Auto-promote an approved estimate to SCHEDULED the first time it is
        // placed on the calendar; clearing the start unschedules it again.
        const nextStatus: JobStatus =
          input.scheduledStart === null
            ? existing.status === 'SCHEDULED'
              ? 'ESTIMATE_APPROVED'
              : existing.status
            : existing.status === 'ESTIMATE_APPROVED' || existing.status === 'SCHEDULED'
              ? 'SCHEDULED'
              : existing.status;
        const updated = await tx.job.update({
          where: { id: input.jobId },
          data: {
            scheduledStart: input.scheduledStart,
            scheduledEnd: input.scheduledEnd,
            status: nextStatus,
          },
          include: jobInclude,
        });
        return toScheduleJob(updated);
      });
    },

    async assignTechnician(userId, organizationId, jobId, technicianId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.job.findUnique({
          where: { organizationId_id: { organizationId, id: jobId } },
        });
        if (!existing) return null;
        const updated = await tx.job.update({
          where: { id: jobId },
          data: { technicianId },
          include: jobInclude,
        });
        return toScheduleJob(updated);
      });
    },

    async updateJobStatus(userId, organizationId, jobId, status) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.job.findUnique({
          where: { organizationId_id: { organizationId, id: jobId } },
        });
        if (!existing) return null;
        const data: Prisma.JobUpdateInput = { status };
        if (status === 'IN_PROGRESS' && !existing.actualStart) {
          data.actualStart = new Date();
        }
        if (status === 'COMPLETED' && !existing.actualEnd) {
          data.actualEnd = new Date();
        }
        const updated = await tx.job.update({
          where: { id: jobId },
          data,
          include: jobInclude,
        });
        return toScheduleJob(updated);
      });
    },

    async updateJobNotes(userId, organizationId, jobId, notes) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.job.findUnique({
          where: { organizationId_id: { organizationId, id: jobId } },
        });
        if (!existing) return null;
        const updated = await tx.job.update({
          where: { id: jobId },
          data: { notes },
          include: jobInclude,
        });
        return toScheduleJob(updated);
      });
    },
  };
}
