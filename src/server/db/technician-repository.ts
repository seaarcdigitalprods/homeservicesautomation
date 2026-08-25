import { Prisma } from '@/generated/prisma/client';
import type { TechStatus } from '@/generated/prisma/enums';
import { getBasePrisma } from '@/server/db/prisma';

/**
 * User-facing technician repository for the schedule/dispatch surface. Every
 * method opens a short transaction, labels the RLS/audit context with the
 * resolved user and organization, and scopes reads/writes by `organizationId`.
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

export type TechnicianSummary = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  employeeId: string | null;
  skills: string[];
  serviceAreas: string[];
  isActive: boolean;
  status: TechStatus;
  color: string | null;
  /** Jobs scheduled to start within the reference day (default: today). */
  jobCountToday: number;
};

export type TechnicianDetail = Omit<TechnicianSummary, 'jobCountToday'> & {
  membershipId: string | null;
  currentLat: number | null;
  currentLng: number | null;
  workSchedule: Record<string, unknown>;
  createdAt: string;
};

export type TechnicianInput = {
  organizationId: string;
  name: string;
  phone: string | null;
  email: string | null;
  employeeId: string | null;
  skills: string[];
  serviceAreas: string[];
  isActive: boolean;
  color: string | null;
  workSchedule: Record<string, unknown>;
  /** Optional link to a team membership (ties a roster profile to a signed-in user). */
  membershipId: string | null;
};

export interface TechnicianRepository {
  listTechnicians(
    userId: string,
    organizationId: string,
    today?: Date,
  ): Promise<TechnicianSummary[]>;
  getTechnician(
    userId: string,
    organizationId: string,
    technicianId: string,
  ): Promise<TechnicianDetail | null>;
  createTechnician(userId: string, input: TechnicianInput): Promise<TechnicianSummary>;
  updateTechnician(
    userId: string,
    organizationId: string,
    technicianId: string,
    input: Omit<TechnicianInput, 'organizationId'>,
  ): Promise<TechnicianDetail | null>;
  setTechnicianStatus(
    userId: string,
    organizationId: string,
    technicianId: string,
    status: TechStatus,
  ): Promise<TechnicianSummary | null>;
}

function toTechnicianSummary(
  row: Prisma.TechnicianGetPayload<{}>,
  jobCountToday: number,
): TechnicianSummary {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    employeeId: row.employeeId,
    skills: row.skills,
    serviceAreas: row.serviceAreas,
    isActive: row.isActive,
    status: row.status,
    color: row.color,
    jobCountToday,
  };
}

function dayBounds(today: Date): { start: Date; end: Date } {
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

/**
 * Build a {@link TechnicianRepository} that persists through the base Prisma
 * client. Holds no mutable state; call once per request.
 */
export function createTechnicianRepository(): TechnicianRepository {
  return {
    async listTechnicians(userId, organizationId, today = new Date()) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technicians = await tx.technician.findMany({
          where: { organizationId },
          orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
        });
        if (technicians.length === 0) return [];
        const { start, end } = dayBounds(today);
        const counts = await tx.job.groupBy({
          by: ['technicianId'],
          where: {
            organizationId,
            technicianId: { in: technicians.map((tech) => tech.id) },
            scheduledStart: { gte: start, lt: end },
          },
          _count: { _all: true },
        });
        const countById = new Map(counts.map((group) => [group.technicianId, group._count._all]));
        return technicians.map((tech) =>
          toTechnicianSummary(tech, countById.get(tech.id) ?? 0),
        );
      });
    },

    async getTechnician(userId, organizationId, technicianId) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const technician = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
        });
        if (!technician) return null;
        return {
          id: technician.id,
          name: technician.name,
          phone: technician.phone,
          email: technician.email,
          employeeId: technician.employeeId,
          skills: technician.skills,
          serviceAreas: technician.serviceAreas,
          isActive: technician.isActive,
          status: technician.status,
          color: technician.color,
          membershipId: technician.membershipId,
          currentLat: technician.currentLat,
          currentLng: technician.currentLng,
          workSchedule: (technician.workSchedule as Record<string, unknown>) ?? {},
          createdAt: technician.createdAt.toISOString(),
        };
      });
    },

    async createTechnician(userId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, input.organizationId);
        const technician = await tx.technician.create({
          data: {
            organizationId: input.organizationId,
            membershipId: input.membershipId,
            name: input.name,
            phone: input.phone ?? undefined,
            email: input.email ?? undefined,
            employeeId: input.employeeId ?? undefined,
            skills: input.skills,
            serviceAreas: input.serviceAreas,
            isActive: input.isActive,
            color: input.color ?? undefined,
            workSchedule: input.workSchedule as Prisma.InputJsonValue,
          },
        });
        return toTechnicianSummary(technician, 0);
      });
    },

    async updateTechnician(userId, organizationId, technicianId, input) {
      const prisma = getBasePrisma();
      return prisma.$transaction(async (tx) => {
        await setOrgContext(tx, userId, organizationId);
        const existing = await tx.technician.findUnique({
          where: { organizationId_id: { organizationId, id: technicianId } },
        });
        if (!existing) return null;
        const updated = await tx.technician.update({
          where: { id: technicianId },
          data: {
            membershipId: input.membershipId,
            name: input.name,
            phone: input.phone ?? undefined,
            email: input.email ?? undefined,
            employeeId: input.employeeId ?? undefined,
            skills: input.skills,
            serviceAreas: input.serviceAreas,
            isActive: input.isActive,
            color: input.color ?? undefined,
            workSchedule: input.workSchedule as Prisma.InputJsonValue,
          },
        });
        return {
          id: updated.id,
          name: updated.name,
          phone: updated.phone,
          email: updated.email,
          employeeId: updated.employeeId,
          skills: updated.skills,
          serviceAreas: updated.serviceAreas,
          isActive: updated.isActive,
          status: updated.status,
          color: updated.color,
          membershipId: updated.membershipId,
          currentLat: updated.currentLat,
          currentLng: updated.currentLng,
          workSchedule: (updated.workSchedule as Record<string, unknown>) ?? {},
          createdAt: updated.createdAt.toISOString(),
        };
      });
    },

    async setTechnicianStatus(userId, organizationId, technicianId, status) {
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
        return toTechnicianSummary(updated, 0);
      });
    },
  };
}
