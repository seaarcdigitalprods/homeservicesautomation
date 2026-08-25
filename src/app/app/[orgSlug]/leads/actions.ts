'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import type { LeadStatus } from '@/generated/prisma/enums';
import { createLeadRepository } from '@/server/db/lead-repository';

export type UpdateLeadStatusResult = { ok: true } | { ok: false; error: string };

export type ConvertLeadResult =
  | { ok: true; customerId: string }
  | { ok: false; error: string };

/**
 * Transition a lead to a new status (Qualified, Scheduled, Lost, Spam, …).
 * Enforces `leads:write` and revalidates the lead list + detail pages.
 */
export async function updateLeadStatusAction(
  leadId: string,
  status: LeadStatus,
): Promise<UpdateLeadStatusResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to update this lead.' };
  if (!hasPermission(ctx.role, 'leads:write')) {
    return { ok: false, error: 'You do not have permission to update leads.' };
  }

  const repo = createLeadRepository();
  const updated = await repo.updateLeadStatus(ctx.userId, ctx.organizationId, leadId, status);
  if (!updated) return { ok: false, error: 'This lead could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/leads`);
  revalidatePath(`/app/${ctx.organizationSlug}/leads/${leadId}`);
  return { ok: true };
}

/**
 * Convert a lead into a Customer record and mark the lead CONVERTED. Requires
 * both `leads:write` and `customers:write`. Returns the new customer id so the
 * client can navigate to the customer detail page.
 */
export async function convertLeadToCustomerAction(
  leadId: string,
): Promise<ConvertLeadResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to convert this lead.' };
  if (!hasPermission(ctx.role, 'leads:write')) {
    return { ok: false, error: 'You do not have permission to convert leads.' };
  }
  if (!hasPermission(ctx.role, 'customers:write')) {
    return { ok: false, error: 'You do not have permission to create customers.' };
  }

  const repo = createLeadRepository();
  const result = await repo.convertLeadToCustomer(ctx.userId, ctx.organizationId, leadId);
  if (!result) return { ok: false, error: 'This lead could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/leads`);
  revalidatePath(`/app/${ctx.organizationSlug}/leads/${leadId}`);
  revalidatePath(`/app/${ctx.organizationSlug}/customers`);
  return { ok: true, customerId: result.customerId };
}
