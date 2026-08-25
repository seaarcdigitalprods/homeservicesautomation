import { AppShell } from '@/components/layout/app-shell';
import {
  membershipRoleLabel,
  organizationOptions,
  resolveSessionOrganization,
} from '@/lib/auth/session';
import { hasPermission } from '@/server/permissions/permissions';
import { createCustomerRepository } from '@/server/db/customer-repository';

import { CustomersTable, type CustomerRow } from './CustomersTable';
import { CustomerFormDialog } from './CustomerFormDialog';

export const metadata = { title: 'Customers' };
export const dynamic = 'force-dynamic';

export default async function CustomersPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await resolveSessionOrganization(orgSlug);
  const repo = createCustomerRepository();
  const customers = await repo.listCustomers(session.userId, session.organizationId);

  const canAddCustomer = hasPermission(session.role, 'customers:write');

  const rows: CustomerRow[] = customers.map((customer) => ({
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    totalJobs: customer.totalJobs,
    lastJobDate: customer.lastJobDate ? customer.lastJobDate.toISOString() : null,
    tags: customer.tags,
  }));

  return (
    <AppShell
      activeItem="Customers"
      title="Customers"
      orgSlug={session.organizationSlug}
      organizations={organizationOptions(session.organizations)}
      role={membershipRoleLabel(session.role)}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Customers</h1>
          <p className="mt-1 text-sm text-muted">
            {customers.length === 0
              ? 'No customers yet — add one or convert a lead.'
              : `${customers.length} customer${customers.length === 1 ? '' : 's'}`}
          </p>
        </div>
        {canAddCustomer ? <CustomerFormDialog orgSlug={session.organizationSlug} /> : null}
      </div>

      <CustomersTable orgSlug={session.organizationSlug} customers={rows} />
    </AppShell>
  );
}
