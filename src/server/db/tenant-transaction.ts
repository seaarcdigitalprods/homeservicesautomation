import { Prisma } from '@/generated/prisma/client';
import { validateRuntimeEnv } from '@/env';
import { hasPermission, type Permission } from '@/server/permissions/permissions';

import { getBasePrisma } from './prisma';

type TenantAuthContext = Readonly<{
  userId: string;
  organizationId: string;
}>;

type TenantRepository = Readonly<{
  userId: string;
  organizationId: string;
  membershipId: string;
  role: 'OWNER' | 'ADMIN' | 'MANAGER' | 'RESPONDER' | 'VIEWER';
  db: Prisma.TransactionClient;
}>;

let tenantTransactionObserver: (() => void) | undefined;

/** Test instrumentation for callers that need to verify repository boundaries. */
export function observeTenantRepositoryTransactions(observer: () => void): () => void {
  const previousObserver = tenantTransactionObserver;
  tenantTransactionObserver = observer;
  return () => {
    if (tenantTransactionObserver === observer)
      tenantTransactionObserver = previousObserver;
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireUuid(value: string, field: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new Error(`Invalid tenant ${field}.`);
  }
}

/**
 * The only tenant transaction constructor. `set_config(..., true)` scopes RLS
 * context to this transaction, so a pooled connection cannot retain it.
 */
export async function withTenantRepository<Result>(
  authContext: TenantAuthContext,
  requiredPermission: Permission,
  callback: (repository: TenantRepository) => Promise<Result>,
): Promise<Result> {
  requireUuid(authContext.userId, 'user ID');
  requireUuid(authContext.organizationId, 'organization ID');

  const env = validateRuntimeEnv();
  const prisma = getBasePrisma();

  tenantTransactionObserver?.();
  return prisma.$transaction(
    async (transaction) => {
      await transaction.$executeRaw`
        SELECT set_config('app.user_id', ${authContext.userId}, true),
               set_config('app.organization_id', ${authContext.organizationId}, true)
      `;

      const membership = await transaction.membership.findFirst({
        where: {
          organizationId: authContext.organizationId,
          userId: authContext.userId,
          status: 'ACTIVE',
        },
      });

      if (!membership || !hasPermission(membership.role, requiredPermission)) {
        throw new Error('Tenant access denied.');
      }

      return callback({
        userId: authContext.userId,
        organizationId: authContext.organizationId,
        membershipId: membership.id,
        role: membership.role,
        db: transaction,
      });
    },
    {
      maxWait: env.TENANT_TX_MAX_WAIT_MS,
      timeout: env.TENANT_TX_TIMEOUT_MS,
    },
  );
}
