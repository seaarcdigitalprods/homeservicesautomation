'use server';

import { revalidatePath } from 'next/cache';

import { getSessionContext } from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createCustomerRepository } from '@/server/db/customer-repository';

export type CreateCustomerResult =
  | { ok: true; customerId: string }
  | { ok: false; error: string };

export type UpdateTagsResult = { ok: true } | { ok: false; error: string };

function splitTags(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag.length > 0),
    ),
  );
}

/**
 * Create a customer from the add-customer dialog form. Enforces
 * `customers:write` and revalidates the customer list. Returns the new
 * customer id so the dialog can navigate to the detail page.
 */
export async function createCustomerAction(
  formData: FormData,
): Promise<CreateCustomerResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to add a customer.' };
  if (!hasPermission(ctx.role, 'customers:write')) {
    return { ok: false, error: 'You do not have permission to add customers.' };
  }

  const name = String(formData.get('name') ?? '').trim();
  if (name.length === 0) {
    return { ok: false, error: 'A customer name is required.' };
  }

  const repo = createCustomerRepository();
  const customer = await repo.createCustomer(ctx.userId, {
    organizationId: ctx.organizationId,
    name,
    phone: String(formData.get('phone') ?? '').trim() || null,
    email: String(formData.get('email') ?? '').trim() || null,
    addressLine1: String(formData.get('addressLine1') ?? '').trim() || null,
    addressLine2: String(formData.get('addressLine2') ?? '').trim() || null,
    city: String(formData.get('city') ?? '').trim() || null,
    region: String(formData.get('region') ?? '').trim() || null,
    postalCode: String(formData.get('postalCode') ?? '').trim() || null,
    tags: splitTags(String(formData.get('tags') ?? '')),
    notes: String(formData.get('notes') ?? '').trim() || null,
  });

  revalidatePath(`/app/${ctx.organizationSlug}/customers`);
  return { ok: true, customerId: customer.id };
}

/**
 * Replace a customer's tag set. Enforces `customers:write` and revalidates the
 * customer list + detail pages.
 */
export async function updateCustomerTagsAction(
  customerId: string,
  tags: string[],
): Promise<UpdateTagsResult> {
  const ctx = await getSessionContext();
  if (!ctx) return { ok: false, error: 'Sign in to edit tags.' };
  if (!hasPermission(ctx.role, 'customers:write')) {
    return { ok: false, error: 'You do not have permission to edit customers.' };
  }

  const repo = createCustomerRepository();
  const updated = await repo.updateCustomerTags(
    ctx.userId,
    ctx.organizationId,
    customerId,
    tags,
  );
  if (!updated) return { ok: false, error: 'This customer could not be found.' };

  revalidatePath(`/app/${ctx.organizationSlug}/customers`);
  revalidatePath(`/app/${ctx.organizationSlug}/customers/${customerId}`);
  return { ok: true };
}
