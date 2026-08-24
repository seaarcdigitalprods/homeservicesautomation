import { z } from 'zod';

const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

const positiveInteger = (fallback: number) =>
  z.coerce.number().int().positive().default(fallback);

export const envSchema = z.object({
  DATABASE_URL: z.url().startsWith('postgresql://'),
  DATABASE_MIGRATION_URL: z.url().startsWith('postgresql://'),
  AUTH_DATABASE_URL: z.url().startsWith('postgresql://'),
  AUTH_SECRET: z.string().min(32),
  AUTH_URL: z.url(),
  DEMO_MODE: booleanFromString.default(true),
  DATABASE_POOL_SIZE: positiveInteger(5),
  TENANT_TX_MAX_WAIT_MS: positiveInteger(5_000),
  TENANT_TX_TIMEOUT_MS: positiveInteger(10_000),
});
const runtimeEnvSchema = envSchema.omit({ DATABASE_MIGRATION_URL: true });

export type Env = z.infer<typeof envSchema>;
export type RuntimeEnv = z.infer<typeof runtimeEnvSchema>;

/** Validate only when server code needs configuration, keeping static builds credential-free. */
export function validateEnv(
  source: Record<string, string | undefined> = process.env,
): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  return result.data;
}

/** Runtime services never need the migration-owner URL. */
export function validateRuntimeEnv(
  source: Record<string, string | undefined> = process.env,
): RuntimeEnv {
  const result = runtimeEnvSchema.safeParse(source);
  if (result.success) return result.data;
  const issues = result.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ');
  throw new Error(`Invalid runtime environment configuration: ${issues}`);
}
