'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import {
  createTechnicianRepository,
  type TechnicianInput,
} from '@/server/db/technician-repository';
import type { TechStatus } from '@/generated/prisma/enums';

export type TechnicianFormResult =
  | { ok: true; technicianId: string }
  | { ok: false; error: string };

export type TechnicianUpdateResult = { ok: true } | { ok: false; error: string };
export type TechnicianStatusResult = { ok: true } | { ok: false; error: string };

function splitList(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter((entry) => entry.length > 0),
    ),
  );
}

function readWorkSchedule(formData: FormData): Record<string, unknown> {
  const raw = String(formData.get('workSchedule') ?? '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function technicianInputFromForm(formData: FormData, organizationId: string): TechnicianInput {
  return {
    organizationId,
    name: String(formData.get('name') ?? '').trim(),
    phone: String(formData.get('phone') ?? '').trim() || null,
    email: String(formData.get('email') ?? '').trim() || null,
    employeeId: String(formData.get('employeeId') ?? '').trim() || null,
    skills: splitList(String(formData.get('skills') ?? '')),
    serviceAreas: splitList(String(formData.get('serviceAreas') ?? '')),
    isActive: formData.has('isActive'),
    color: String(formData.get('color') ?? '').trim() || null,
    workSchedule: readWorkSchedule(formData),
    membershipId: String(formData.get('membershipId') ?? '').trim() || null,
  };
}

/** Create a technician roster entry. Enforces `technicians:write`. */
export async function createTechnicianAction(
  formData: FormData,
): Promise<TechnicianFormResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to add a technician.' };
  if (!hasPermission(ctx.role, 'technicians:write')) {
    return { ok: false, error: 'You do not have permission to add technicians.' };
  }

  const input = technicianInputFromForm(formData, ctx.organizationId);
  if (input.name.length === 0) {
    return { ok: false, error: 'A technician name is required.' };
  }

  const repo = createTechnicianRepository();
  const technician = await repo.createTechnician(ctx.userId, input);
  revalidatePath(`/app/${ctx.organizationSlug}/technicians`);
  return { ok: true, technicianId: technician.id };
}

/** Update an existing technician. Enforces `technicians:write`. */
export async function updateTechnicianAction(
  technicianId: string,
  formData: FormData,
): Promise<TechnicianUpdateResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to edit a technician.' };
  if (!hasPermission(ctx.role, 'technicians:write')) {
    return { ok: false, error: 'You do not have permission to edit technicians.' };
  }

  const input = technicianInputFromForm(formData, ctx.organizationId);
  if (input.name.length === 0) {
    return { ok: false, error: 'A technician name is required.' };
  }

  const repo = createTechnicianRepository();
  const updated = await repo.updateTechnician(
    ctx.userId,
    ctx.organizationId,
    technicianId,
    {
      name: input.name,
      phone: input.phone,
      email: input.email,
      employeeId: input.employeeId,
      skills: input.skills,
      serviceAreas: input.serviceAreas,
      isActive: input.isActive,
      color: input.color,
      workSchedule: input.workSchedule,
      membershipId: input.membershipId,
    },
  );
  if (!updated) return { ok: false, error: 'This technician could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/technicians`);
  revalidatePath(`/app/${ctx.organizationSlug}/technicians/${technicianId}`);
  return { ok: true };
}

/** Update a technician's live field status (en route / on site / available). */
export async function setTechnicianStatusAction(
  technicianId: string,
  status: TechStatus,
): Promise<TechnicianStatusResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to update status.' };
  if (!hasPermission(ctx.role, 'schedule:dispatch')) {
    return { ok: false, error: 'You do not have permission to dispatch.' };
  }

  const repo = createTechnicianRepository();
  const updated = await repo.setTechnicianStatus(
    ctx.userId,
    ctx.organizationId,
    technicianId,
    status,
  );
  if (!updated) return { ok: false, error: 'This technician could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/schedule`);
  revalidatePath(`/app/${ctx.organizationSlug}/technicians`);
  return { ok: true };
}
