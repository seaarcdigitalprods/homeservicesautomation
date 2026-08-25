import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Mail, Phone } from 'lucide-react';

import { AppShell } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createTechnicianRepository } from '@/server/db/technician-repository';
import type { TechStatus } from '@/generated/prisma/enums';

import { TechForm, type TechnicianFormValues } from '../TechForm';
import { techStatusLabel } from '../../schedule/schedule-helpers';

export const dynamic = 'force-dynamic';

type PageProps = {
  params: Promise<{ orgSlug: string; techId: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { techId } = await params;
  return { title: `Technician ${techId.slice(0, 8)}` };
}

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

export default async function TechnicianDetailPage({ params }: PageProps) {
  const { orgSlug, techId } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createTechnicianRepository();
  const technician = await repo.getTechnician(session.userId, session.organizationId, techId);
  if (!technician) notFound();

  const canWrite = hasPermission(session.role, 'technicians:write');

  const formValues: TechnicianFormValues = {
    id: technician.id,
    name: technician.name,
    phone: technician.phone,
    email: technician.email,
    employeeId: technician.employeeId,
    skills: technician.skills,
    serviceAreas: technician.serviceAreas,
    isActive: technician.isActive,
    color: technician.color,
    workSchedule: technician.workSchedule,
    membershipId: technician.membershipId,
  };

  return (
    <AppShell
      activeItem="Technicians"
      title={technician.name}
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <Link
        href={`/app/${session.organizationSlug}/technicians`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" aria-hidden="true" />
        Back to technicians
      </Link>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          {technician.color ? (
            <span
              className="size-4 rounded-full"
              style={{ backgroundColor: technician.color }}
              aria-hidden="true"
            />
          ) : null}
          <div>
            <h1 className="text-xl font-bold tracking-tight">{technician.name}</h1>
            <p className="mt-1 text-sm text-muted">
              {technician.employeeId ? `Employee ID ${technician.employeeId}` : 'Technician'}
            </p>
          </div>
        </div>
        <Badge variant={statusBadgeVariant(technician.status)}>
          {techStatusLabel(technician.status)}
        </Badge>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_280px] lg:items-start">
        <Card>
          <CardHeader>
            <div>
              <h2 className="text-sm font-bold">
                {canWrite ? 'Edit technician' : 'Technician details'}
              </h2>
              <p className="mt-1 text-xs text-muted">
                Skills, service areas, calendar color, and weekly work schedule.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <TechForm
              orgSlug={session.organizationSlug}
              mode="edit"
              technician={formValues}
              canWrite={canWrite}
            />
          </CardContent>
        </Card>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-24">
          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Contact</h2>
              </div>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3">
                <div className="flex items-center gap-2">
                  <Phone className="size-4 text-muted" aria-hidden="true" />
                  <dd className="text-sm font-semibold">{technician.phone ?? '—'}</dd>
                </div>
                <div className="flex items-center gap-2">
                  <Mail className="size-4 text-muted" aria-hidden="true" />
                  <dd className="text-sm font-semibold">{technician.email ?? '—'}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <h2 className="text-sm font-bold">Service areas</h2>
              </div>
            </CardHeader>
            <CardContent>
              {technician.serviceAreas.length === 0 ? (
                <p className="text-sm text-muted">No service areas set.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {technician.serviceAreas.map((area) => (
                    <Badge key={area} variant="neutral">
                      {area}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
    </AppShell>
  );
}
