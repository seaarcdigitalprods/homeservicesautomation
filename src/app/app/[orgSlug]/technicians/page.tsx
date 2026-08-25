import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import Link from 'next/link';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createTechnicianRepository } from '@/server/db/technician-repository';
import type { TechStatus } from '@/generated/prisma/enums';

import { TechForm } from './TechForm';
import { techStatusLabel } from '../schedule/schedule-helpers';

export const metadata = { title: 'Technicians' };
export const dynamic = 'force-dynamic';

function statusBadgeVariant(status: TechStatus): 'neutral' | 'success' | 'warning' | 'brand' {
  switch (status) {
    case 'AVAILABLE':
      return 'success';
    case 'EN_ROUTE':
    case 'ON_SITE':
      return 'brand';
    case 'ON_BREAK':
      return 'warning';
    default:
      return 'neutral';
  }
}

export default async function TechniciansPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createTechnicianRepository();
  const technicians = await repo.listTechnicians(
    session.userId,
    session.organizationId,
    new Date(),
  );

  const canWrite = hasPermission(session.role, 'technicians:write');

  return (
    <AppShell
      activeItem="Technicians"
      title="Technicians"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Technicians</h1>
          <p className="mt-1 text-sm text-muted">
            {technicians.length === 0
              ? 'No technicians yet — add your first roster member.'
              : `${technicians.length} technician${technicians.length === 1 ? '' : 's'} on the roster`}
          </p>
        </div>
        {canWrite ? <TechForm orgSlug={session.organizationSlug} mode="create" canWrite={canWrite} /> : null}
      </div>

      {technicians.length === 0 ? (
        <EmptyState
          title="No technicians yet"
          description="Add technicians to assign jobs, track field status, and color-code the dispatch calendar."
        />
      ) : (
        <Card className="mt-5 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide text-faint">
                  <th scope="col" className="px-5 py-3 font-semibold">Name</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Skills</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Service areas</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">
                    Jobs today
                  </th>
                </tr>
              </thead>
              <tbody>
                {technicians.map((tech) => (
                  <tr key={tech.id} className="border-b last:border-0 hover:bg-background">
                    <td className="px-5 py-3 align-top">
                      <div className="flex items-center gap-2">
                        {tech.color ? (
                          <span
                            className="size-3 shrink-0 rounded-full"
                            style={{ backgroundColor: tech.color }}
                            aria-hidden="true"
                          />
                        ) : null}
                        <Link
                          href={`/app/${session.organizationSlug}/technicians/${tech.id}`}
                          className="font-semibold text-foreground hover:text-brand"
                        >
                          {tech.name}
                        </Link>
                      </div>
                      {tech.employeeId ? (
                        <p className="mt-0.5 text-xs text-faint">{tech.employeeId}</p>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 align-top">
                      {tech.skills.length === 0 ? (
                        <span className="text-faint">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {tech.skills.slice(0, 3).map((skill) => (
                            <Badge key={skill} variant="neutral">
                              {skill}
                            </Badge>
                          ))}
                          {tech.skills.length > 3 ? (
                            <Badge variant="neutral">+{tech.skills.length - 3}</Badge>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top text-muted">
                      {tech.serviceAreas.length === 0
                        ? '—'
                        : tech.serviceAreas.join(', ')}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <Badge variant={statusBadgeVariant(tech.status)}>
                        {techStatusLabel(tech.status)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-right align-top tabular-nums">
                      {tech.jobCountToday}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AppShell>
  );
}
