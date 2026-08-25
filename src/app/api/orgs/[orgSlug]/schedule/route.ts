import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import { createJobRepository } from '@/server/db/job-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

function parseDate(value: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'schedule:read')) {
    return jsonError(403, 'You do not have permission to view the schedule.');
  }

  const search = new URL(request.url).searchParams;
  const start = parseDate(search.get('start'));
  const end = parseDate(search.get('end'));
  const now = new Date();
  // Default to the current week (Monday → next Monday) when no range is given.
  const rangeStart = start ?? weekStart(now);
  const rangeEnd = end ?? new Date(rangeStart.getTime() + 7 * 24 * 60 * 60_000);

  const repo = createJobRepository();
  const [jobs, unscheduledJobs] = await Promise.all([
    repo.listJobsInRange(org.userId, org.organizationId, rangeStart, rangeEnd),
    repo.listUnscheduledJobs(org.userId, org.organizationId),
  ]);

  return NextResponse.json({ ok: true, jobs, unscheduledJobs, start: rangeStart.toISOString(), end: rangeEnd.toISOString() });
}

const rescheduleSchema = z.object({
  jobId: z.string().min(1),
  scheduledStart: z.string().datetime().nullable(),
  scheduledEnd: z.string().datetime().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'schedule:write')) {
    return jsonError(403, 'You do not have permission to reschedule jobs.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }
  const parsed = rescheduleSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid reschedule request.');
  }
  const data = parsed.data;

  const repo = createJobRepository();
  const job = await repo.rescheduleJob(org.userId, org.organizationId, {
    jobId: data.jobId,
    scheduledStart: data.scheduledStart ? new Date(data.scheduledStart) : null,
    scheduledEnd: data.scheduledEnd ? new Date(data.scheduledEnd) : null,
  });
  if (!job) return jsonError(404, 'Job not found.');

  return NextResponse.json({ ok: true, job });
}

function weekStart(reference: Date): Date {
  const shifted = new Date(reference);
  shifted.setHours(0, 0, 0, 0);
  const dayOfWeek = shifted.getDay();
  shifted.setDate(shifted.getDate() - ((dayOfWeek + 6) % 7));
  return shifted;
}
