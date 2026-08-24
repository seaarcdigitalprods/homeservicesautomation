import 'dotenv/config';

import { Pool } from 'pg';

const requiredEnvironment = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required.`);
  return value;
};

async function verifyConnection(
  connectionString: string,
  expectedRole: string,
): Promise<void> {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    const result = await pool.query<{ current_user: string }>('SELECT current_user');
    if (result.rows[0]?.current_user !== expectedRole) {
      throw new Error(
        `Expected ${expectedRole}, received ${result.rows[0]?.current_user}.`,
      );
    }
  } finally {
    await pool.end();
  }
}

async function main(): Promise<void> {
  const owner = new Pool({
    connectionString: requiredEnvironment('DATABASE_MIGRATION_URL'),
    max: 1,
  });
  try {
    const roles = await owner.query<{
      rolname: string;
      rolcanlogin: boolean;
      rolbypassrls: boolean;
    }>(
      "SELECT rolname, rolcanlogin, rolbypassrls FROM pg_roles WHERE rolname IN ('homeservices_app', 'homeservices_identity')",
    );
    if (
      roles.rows.length !== 2 ||
      roles.rows.some((role) => !role.rolcanlogin || role.rolbypassrls)
    ) {
      throw new Error('Local runtime roles must exist, LOGIN, and not have BYPASSRLS.');
    }
  } finally {
    await owner.end();
  }

  await verifyConnection(requiredEnvironment('DATABASE_URL'), 'homeservices_app');
  await verifyConnection(requiredEnvironment('AUTH_DATABASE_URL'), 'homeservices_identity');
  console.info('Verified local runtime roles and restricted connection URLs.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
