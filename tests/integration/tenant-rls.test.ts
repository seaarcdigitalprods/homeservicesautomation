import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { withTenantRepository } from '@/server/db';

const ownerUrl = process.env.DATABASE_MIGRATION_URL!;
const runtimeUrl = process.env.DATABASE_URL!;
const owner = new Pool({ connectionString: ownerUrl });
const runtime = new Pool({ connectionString: runtimeUrl, max: 1 });
const execFileAsync = promisify(execFile);

const firstUserId = randomUUID();
const secondUserId = randomUUID();
const firstOrganizationId = randomUUID();
const secondOrganizationId = randomUUID();
const firstEmail = `first-${firstUserId}@example.test`;
const secondEmail = `second-${secondUserId}@example.test`;

async function setTenantContext(
  client: Pool | PoolClient,
  userId: string,
  organizationId: string,
): Promise<void> {
  await client.query(
    "SELECT set_config('app.user_id', $1, true), set_config('app.organization_id', $2, true)",
    [userId, organizationId],
  );
}

async function seedOrganization(
  userId: string,
  organizationId: string,
  role: 'OWNER' | 'MANAGER' = 'OWNER',
): Promise<void> {
  const client = await owner.connect();

  try {
    await client.query('BEGIN');
    await setTenantContext(client, userId, organizationId);
    await client.query(
      `INSERT INTO organizations (id, slug, name, timezone, updated_at)
       VALUES ($1, $2, 'Tenant fixture', 'UTC', now())`,
      [organizationId, `tenant-${organizationId.slice(0, 8)}`],
    );
    await client.query(
      `INSERT INTO memberships (id, organization_id, user_id, role, status, updated_at)
       VALUES ($1, $2, $3, $4, 'ACTIVE', now())`,
      [randomUUID(), organizationId, userId, role],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

describe.sequential('tenant RLS foundation', () => {
  beforeAll(async () => {
    await owner.query(
      `INSERT INTO users (id, email, name, updated_at)
       VALUES ($1, $2, 'First', now()),
              ($3, $4, 'Second', now())`,
      [firstUserId, firstEmail, secondUserId, secondEmail],
    );
    await seedOrganization(firstUserId, firstOrganizationId);
    await seedOrganization(secondUserId, secondOrganizationId);
  });

  afterAll(async () => {
    await runtime.end();
    await owner.end();
  });

  it('allows same-tenant organization reads only through the tenant repository', async () => {
    await expect(
      withTenantRepository(
        { userId: firstUserId, organizationId: firstOrganizationId },
        'workspace:read',
        async ({ db, organizationId }) =>
          db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
      ),
    ).resolves.toMatchObject({ id: firstOrganizationId });

    await expect(
      withTenantRepository(
        { userId: firstUserId, organizationId: secondOrganizationId },
        'workspace:read',
        async () => undefined,
      ),
    ).rejects.toThrow('Tenant access denied.');
  });

  it('denies the runtime role direct access to the identity users table', async () => {
    await expect(runtime.query('SELECT * FROM users')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('fails closed without transaction-local context', async () => {
    await expect(runtime.query('SELECT * FROM organizations')).resolves.toMatchObject({
      rowCount: 0,
    });
    await expect(
      runtime.query(
        `INSERT INTO organizations (id, slug, name, timezone, updated_at)
         VALUES ($1, $2, 'Ghost tenant', 'UTC', now())`,
        [randomUUID(), 'ghost-tenant'],
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('denies direct cross-tenant reads and mutations', async () => {
    const attacker = await runtime.connect();
    try {
      await attacker.query('BEGIN');
      await setTenantContext(attacker, firstUserId, firstOrganizationId);
      await expect(
        attacker.query('SELECT id FROM organizations WHERE id = $1', [
          secondOrganizationId,
        ]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        attacker.query('UPDATE organizations SET name = $1 WHERE id = $2', [
          'Hijacked',
          secondOrganizationId,
        ]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await expect(
        attacker.query('DELETE FROM organizations WHERE id = $1', [
          secondOrganizationId,
        ]),
      ).resolves.toMatchObject({ rowCount: 0 });
      await attacker.query('COMMIT');
    } finally {
      attacker.release();
    }
  });

  it('resets transaction-local context before a pooled connection is reused', async () => {
    const client = await runtime.connect();

    try {
      await client.query('BEGIN');
      await setTenantContext(client, firstUserId, firstOrganizationId);
      await client.query('COMMIT');
    } finally {
      client.release();
    }

    await expect(
      runtime.query(
        "SELECT current_setting('app.organization_id', true) AS organization_id",
      ),
    ).resolves.toMatchObject({ rows: [{ organization_id: '' }] });
  });

  it('cannot bypass forced RLS with the runtime role', async () => {
    await expect(
      runtime.query('SET row_security = off; SELECT * FROM organizations'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(runtime.query('SET ROLE homeservices')).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('keeps login credentials out of migrations and sample environment files', async () => {
    const [tenantMigration, identityMigration, example] = await Promise.all([
      readFile('prisma/migrations/20260820000142_tenant_foundation/migration.sql', 'utf8'),
      readFile('prisma/migrations/20260820000200_identity_auth_role/migration.sql', 'utf8'),
      readFile('.env.example', 'utf8'),
    ]);
    expect(tenantMigration).not.toMatch(/CREATE ROLE[\s\S]*?PASSWORD/i);
    expect(identityMigration).not.toMatch(/CREATE ROLE[\s\S]*?PASSWORD/i);
    expect(example).not.toMatch(/postgresql:\/\/[^:@]+:(?!<)[^@]+@/i);
  });

  it('provisions and verifies local runtime logins through the documented command', async () => {
    await expect(
      execFileAsync('node_modules/.bin/tsx', ['scripts/provision-local-db-roles.ts'], {
        cwd: process.cwd(),
        env: process.env,
      }),
    ).resolves.toMatchObject({
      stdout: expect.stringContaining('Provisioned and verified'),
    });
    await expect(
      execFileAsync('node_modules/.bin/tsx', ['scripts/verify-local-db-roles.ts'], {
        cwd: process.cwd(),
        env: process.env,
      }),
    ).resolves.toMatchObject({
      stdout: expect.stringContaining('Verified local runtime roles'),
    });
    await expect(
      owner.query(
        "SELECT rolname, rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname IN ('homeservices_app', 'homeservices_identity') ORDER BY rolname",
      ),
    ).resolves.toMatchObject({
      rows: [
        { rolname: 'homeservices_app', rolcanlogin: true, rolbypassrls: false },
        { rolname: 'homeservices_identity', rolcanlogin: true, rolbypassrls: false },
      ],
    });
  });
});
