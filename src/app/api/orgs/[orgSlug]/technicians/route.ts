import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import {
  createTechnicianRepository,
  type TechnicianInput,
} from '@/server/db/technician-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'technicians:read')) {
    return jsonError(403, 'You do not have permission to view technicians.');
  }

  const repo = createTechnicianRepository();
  const technicians = await repo.listTechnicians(org.userId, org.organizationId, new Date());
  return NextResponse.json({ ok: true, technicians });
}

const createTechnicianSchema = z.object({
  name: z.string().min(1),
  phone: z.string().nullish(),
  email: z.string().nullish(),
  employeeId: z.string().nullish(),
  skills: z.array(z.string()).default([]),
  serviceAreas: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
  color: z.string().nullish(),
  workSchedule: z.record(z.string(), z.unknown()).default({}),
  membershipId: z.string().nullish(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'technicians:write')) {
    return jsonError(403, 'You do not have permission to add technicians.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }
  const parsed = createTechnicianSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid technician details.');
  }
  const data = parsed.data;

  const input: TechnicianInput = {
    organizationId: org.organizationId,
    name: data.name,
    phone: data.phone ?? null,
    email: data.email ?? null,
    employeeId: data.employeeId ?? null,
    skills: data.skills,
    serviceAreas: data.serviceAreas,
    isActive: data.isActive,
    color: data.color ?? null,
    workSchedule: data.workSchedule,
    membershipId: data.membershipId ?? null,
  };

  const repo = createTechnicianRepository();
  const technician = await repo.createTechnician(org.userId, input);
  return NextResponse.json({ ok: true, technician }, { status: 201 });
}
