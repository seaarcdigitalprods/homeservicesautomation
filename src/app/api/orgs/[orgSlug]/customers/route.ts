import { NextResponse } from 'next/server';
import { z } from 'zod';

import { hasPermission } from '@/server/permissions/permissions';
import { createCustomerRepository } from '@/server/db/customer-repository';

import { resolveOrgForApi } from '../resolve-org';

export const dynamic = 'force-dynamic';

const createCustomerSchema = z.object({
  name: z.string().trim().min(1),
  phone: z.string().trim().nullish(),
  email: z.string().trim().nullish(),
  addressLine1: z.string().trim().nullish(),
  addressLine2: z.string().trim().nullish(),
  city: z.string().trim().nullish(),
  region: z.string().trim().nullish(),
  postalCode: z.string().trim().nullish(),
  tags: z.array(z.string().trim()).default([]),
  notes: z.string().trim().nullish(),
});

function jsonError(status: number, message: string) {
  return NextResponse.json({ ok: false, message }, { status });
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
  if (!hasPermission(org.role, 'customers:read')) {
    return jsonError(403, 'You do not have permission to view customers.');
  }

  const searchParams = new URL(request.url).searchParams;
  const query = searchParams.get('q')?.trim().toLocaleLowerCase('en-US') ?? '';
  const tag = searchParams.get('tag')?.trim() ?? '';

  const repo = createCustomerRepository();
  let customers = await repo.listCustomers(org.userId, org.organizationId);
  if (query.length > 0) {
    customers = customers.filter((customer) =>
      [customer.name, customer.phone, customer.email]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLocaleLowerCase('en-US').includes(query)),
    );
  }
  if (tag.length > 0) {
    customers = customers.filter((customer) => customer.tags.includes(tag));
  }

  return NextResponse.json({ ok: true, customers });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ orgSlug: string }> },
) {
  const { orgSlug } = await params;
  const org = await resolveOrgForApi(orgSlug);
  if (org.status !== 200) {
    return jsonError(org.status, org.status === 401 ? 'Sign in required.' : 'Organization not found.');
  }
  if (!hasPermission(org.role, 'customers:write')) {
    return jsonError(403, 'You do not have permission to create customers.');
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(400, 'Invalid request body.');
  }

  const parsed = createCustomerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(400, 'Invalid customer details.');
  }
  const data = parsed.data;

  const repo = createCustomerRepository();
  const customer = await repo.createCustomer(org.userId, {
    organizationId: org.organizationId,
    name: data.name,
    phone: data.phone ?? null,
    email: data.email ?? null,
    addressLine1: data.addressLine1 ?? null,
    addressLine2: data.addressLine2 ?? null,
    city: data.city ?? null,
    region: data.region ?? null,
    postalCode: data.postalCode ?? null,
    tags: data.tags,
    notes: data.notes ?? null,
  });

  return NextResponse.json({ ok: true, customer }, { status: 201 });
}
