'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createJobRepository } from '@/server/db/job-repository';
import type { JobStatus } from '@/generated/prisma/enums';

export type ScheduleActionResult =
  | { ok: true }
  | { ok: false; error: string };

const SCHEDULABLE_STATUSES = new Set<JobStatus>([
  'SCHEDULED',
  'IN_PROGRESS',
  'ESTIMATE_APPROVED',
]);

async function requireScheduleWrite() {
  const ctx = await getSessionContext();
  if (!ctx) return null;
  if (!hasPermission(ctx.role, 'schedule:write')) return null;
  return ctx;
}

/**
 * Move a job to a new start/end time (drag-and-drop reschedule) or back to the
 * unscheduled pool when `scheduledStart` is null. Enforces `schedule:write`.
 */
export async function rescheduleJobAction(
  jobId: string,
  scheduledStart: string | null,
  scheduledEnd: string | null,
): Promise<ScheduleActionResult> {
  const ctx = await requireScheduleWrite();
  if (!ctx) return { ok: false, error: 'You do not have permission to reschedule jobs.' };

  const repo = createJobRepository();
  const updated = await repo.rescheduleJob(ctx.userId, ctx.organizationId, {
    jobId,
    scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
    scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
  });
  if (!updated) return { ok: false, error: 'This job could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/schedule`);
  return { ok: true };
}

/** Assign (or unassign) a technician to a job. Enforces `schedule:write`. */
export async function assignTechnicianAction(
  jobId: string,
  technicianId: string | null,
): Promise<ScheduleActionResult> {
  const ctx = await requireScheduleWrite();
  if (!ctx) return { ok: false, error: 'You do not have permission to assign technicians.' };

  const repo = createJobRepository();
  const updated = await repo.assignTechnician(
    ctx.userId,
    ctx.organizationId,
    jobId,
    technicianId,
  );
  if (!updated) return { ok: false, error: 'This job could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/schedule`);
  return { ok: true };
}

/** Advance a job through its field status (en route → on site → complete). */
export async function updateJobStatusAction(
  jobId: string,
  status: JobStatus,
): Promise<ScheduleActionResult> {
  const ctx = await requireScheduleWrite();
  if (!ctx) return { ok: false, error: 'You do not have permission to update job status.' };

  const repo = createJobRepository();
  const updated = await repo.updateJobStatus(ctx.userId, ctx.organizationId, jobId, status);
  if (!updated) return { ok: false, error: 'This job could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/schedule`);
  return { ok: true };
}

/** Persist dispatcher notes on a job. Enforces `schedule:write`. */
export async function updateJobNotesAction(
  jobId: string,
  notes: string | null,
): Promise<ScheduleActionResult> {
  const ctx = await requireScheduleWrite();
  if (!ctx) return { ok: false, error: 'You do not have permission to edit job notes.' };

  const repo = createJobRepository();
  const updated = await repo.updateJobNotes(
    ctx.userId,
    ctx.organizationId,
    jobId,
    notes?.trim() ? notes.trim() : null,
  );
  if (!updated) return { ok: false, error: 'This job could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/schedule`);
  return { ok: true };
}

export { SCHEDULABLE_STATUSES };
