import { describe, expect, it } from 'vitest';

import { validateEnv } from '@/env';

const validEnvironment = {
  DATABASE_URL: 'postgresql://app:password@localhost:5432/homeservices',
  DATABASE_MIGRATION_URL: 'postgresql://owner:password@localhost:5432/homeservices',
  AUTH_DATABASE_URL: 'postgresql://identity:password@localhost:5432/homeservices',
  AUTH_SECRET: 'a-very-long-test-secret-that-has-more-than-32-characters',
  AUTH_URL: 'http://localhost:3000',
  DEMO_MODE: 'true',
};

describe('validateEnv', () => {
  it('applies safe database and transaction defaults', () => {
    expect(validateEnv(validEnvironment)).toMatchObject({
      DATABASE_POOL_SIZE: 5,
      TENANT_TX_MAX_WAIT_MS: 5_000,
      TENANT_TX_TIMEOUT_MS: 10_000,
      DEMO_MODE: true,
    });
  });

  it('rejects an unsafe configuration', () => {
    expect(() => validateEnv({ ...validEnvironment, AUTH_SECRET: 'too-short' })).toThrow(
      'Invalid environment configuration',
    );
  });
});
