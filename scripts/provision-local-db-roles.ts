import 'dotenv/config';

import { Pool } from 'pg';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

type RuntimeRole = Readonly<{
  name: 'homeservices_app' | 'homeservices_identity';
  connectionString: string;
}>;

function requiredEnvironment(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required for local role provisioning.`);
  return value;
}

function parseLocalUrl(name: string, value: string, expectedUser?: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid PostgreSQL connection URL.`);
  }

  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !LOCAL_HOSTS.has(url.hostname)
  ) {
    throw new Error(`${name} must target localhost, 127.0.0.1, or ::1.`);
  }
  if (expectedUser && url.username !== expectedUser) {
    throw new Error(`${name} must connect as ${expectedUser}.`);
  }
  if (expectedUser && !url.password) {
    throw new Error(
      `${name} must include a non-empty local password for ${expectedUser}.`,
    );
  }
  if (expectedUser && /^<.*>$/.test(url.password)) {
    throw new Error(`${name} still contains its placeholder password.`);
  }
  return url;
}

async function alterRuntimeRole(owner: Pool, role: RuntimeRole): Promise<void> {
  const password = parseLocalUrl(
    `${role.name.toUpperCase()} connection URL`,
    role.connectionString,
    role.name,
  ).password;
  const result = await owner.query<{ statement: string }>(
    "SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD %L', $1::text, $2::text) AS statement",
    [role.name, password],
  );
  const statement = result.rows[0]?.statement;
  if (!statement)
    throw new Error(`Unable to build ALTER ROLE statement for ${role.name}.`);
  await owner.query(statement);
}

async function verifyRuntimeConnection(role: RuntimeRole): Promise<void> {
  const runtime = new Pool({ connectionString: role.connectionString, max: 1 });
  try {
    const result = await runtime.query<{ current_user: string }>('SELECT current_user');
    if (result.rows[0]?.current_user !== role.name) {
      throw new Error(
        `Expected ${role.name} connection, received ${result.rows[0]?.current_user}.`,
      );
    }
  } finally {
    await runtime.end();
  }
}

async function main(): Promise<void> {
  const migrationUrl = requiredEnvironment('DATABASE_MIGRATION_URL');
  parseLocalUrl('DATABASE_MIGRATION_URL', migrationUrl);

  const roles: RuntimeRole[] = [
    { name: 'homeservices_app', connectionString: requiredEnvironment('DATABASE_URL') },
    {
      name: 'homeservices_identity',
      connectionString: requiredEnvironment('AUTH_DATABASE_URL'),
    },
  ];
  const owner = new Pool({ connectionString: migrationUrl, max: 1 });

  try {
    for (const role of roles) await alterRuntimeRole(owner, role);
    for (const role of roles) await verifyRuntimeConnection(role);
  } finally {
    await owner.end();
  }

  console.info(
    'Provisioned and verified local homeservices_app and homeservices_identity LOGIN roles.',
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
