import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

import { PrismaClient } from '@/generated/prisma/client';
import { validateRuntimeEnv } from '@/env';

type PrismaGlobal = typeof globalThis & {
  homeservicesPool?: Pool;
  homeservicesPrisma?: PrismaClient;
  homeservicesIdentityPool?: Pool;
  homeservicesIdentityPrisma?: PrismaClient;
};

const globalForPrisma = globalThis as PrismaGlobal;

/**
 * Server-private base client. Feature code must use withTenantRepository from
 * src/server/db instead; this client only opens the tenant transaction.
 */
export function getBasePrisma(): PrismaClient {
  if (!globalForPrisma.homeservicesPrisma) {
    const env = validateRuntimeEnv();
    const pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: env.DATABASE_POOL_SIZE,
    });

    globalForPrisma.homeservicesPool = pool;
    globalForPrisma.homeservicesPrisma = new PrismaClient({
      adapter: new PrismaPg(pool),
    });
  }

  return globalForPrisma.homeservicesPrisma;
}

/**
 * Private identity client. It is intentionally separate from the tenant runtime
 * client and is only used by authentication/provisioning code. Its database role
 * has no blanket access to tenant-owned tables.
 */
export function getIdentityPrisma(): PrismaClient {
  if (!globalForPrisma.homeservicesIdentityPrisma) {
    const env = validateRuntimeEnv();
    const pool = new Pool({
      connectionString: env.AUTH_DATABASE_URL,
      max: Math.min(env.DATABASE_POOL_SIZE, 3),
    });

    globalForPrisma.homeservicesIdentityPool = pool;
    globalForPrisma.homeservicesIdentityPrisma = new PrismaClient({
      adapter: new PrismaPg(pool),
    });
  }

  return globalForPrisma.homeservicesIdentityPrisma;
}

export async function disconnectBasePrismaForTests(): Promise<void> {
  await globalForPrisma.homeservicesPrisma?.$disconnect();
  await globalForPrisma.homeservicesPool?.end();
  await globalForPrisma.homeservicesIdentityPrisma?.$disconnect();
  await globalForPrisma.homeservicesIdentityPool?.end();
  delete globalForPrisma.homeservicesPrisma;
  delete globalForPrisma.homeservicesPool;
  delete globalForPrisma.homeservicesIdentityPrisma;
  delete globalForPrisma.homeservicesIdentityPool;
}
