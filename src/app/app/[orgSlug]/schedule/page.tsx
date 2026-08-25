import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createJobRepository } from '@/server/db/job-repository';
import { createTechnicianRepository } from '@/server/db/technician-repository';

import { ScheduleCalendar } from './ScheduleCalendar';
import { addWeeks, startOfWeek } from './schedule-helpers';

export const metadata = { title: 'Schedule' };
export const dynamic = 'force-dynamic';

export default async function SchedulePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);

  const now = new Date();
  const weekStart = startOfWeek(now);
  const weekEnd = addWeeks(weekStart, 1);

  const jobRepo = createJobRepository();
  const techRepo = createTechnicianRepository();
  const [jobs, unscheduledJobs, technicians] = await Promise.all([
    jobRepo.listJobsInRange(session.userId, session.organizationId, weekStart, weekEnd),
    jobRepo.listUnscheduledJobs(session.userId, session.organizationId),
    techRepo.listTechnicians(session.userId, session.organizationId, now),
  ]);

  const canEdit = hasPermission(session.role, 'schedule:write');
  const canDispatch = hasPermission(session.role, 'schedule:dispatch');

  return (
    <AppShell
      activeItem="Schedule"
      title="Schedule"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Dispatch calendar</h1>
          <p className="mt-1 text-sm text-muted">
            {canEdit
              ? 'Drag job cards between time slots to reschedule, or to the unscheduled pool.'
              : 'Week view of scheduled jobs and technician availability.'}
          </p>
        </div>
      </div>

      <ScheduleCalendar
        orgSlug={session.organizationSlug}
        jobs={jobs}
        unscheduledJobs={unscheduledJobs}
        technicians={technicians}
        canEdit={canEdit}
        canDispatch={canDispatch}
        initialCursor={now.toISOString()}
      />
    </AppShell>
  );
}
