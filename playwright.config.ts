import 'dotenv/config';

import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL;
const webServerCommand = process.env.PLAYWRIGHT_WEB_SERVER_COMMAND;
const runtimeProcessEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => name !== 'DATABASE_MIGRATION_URL'),
);

if (webServerCommand && !baseURL) {
  throw new Error(
    'PLAYWRIGHT_BASE_URL is required when PLAYWRIGHT_WEB_SERVER_COMMAND is set.',
  );
}

function requiredRuntimeEnvironment(
  name: 'DATABASE_URL' | 'AUTH_DATABASE_URL' | 'AUTH_SECRET',
): string {
  const value = process.env[name];
  if (!value)
    throw new Error(`${name} is required when Playwright starts the application server.`);
  return value;
}

const webServer =
  webServerCommand && baseURL
    ? {
        command: webServerCommand,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        // Deliberately omit DATABASE_MIGRATION_URL. Browser tests run the app with
        // the externally provisioned restricted runtime and identity roles only.
        env: {
          ...runtimeProcessEnv,
          DATABASE_URL: requiredRuntimeEnvironment('DATABASE_URL'),
          AUTH_DATABASE_URL: requiredRuntimeEnvironment('AUTH_DATABASE_URL'),
          DATABASE_MIGRATION_URL: '',
          AUTH_SECRET: requiredRuntimeEnvironment('AUTH_SECRET'),
          AUTH_URL: baseURL,
          NEXTAUTH_URL: baseURL,
          DEMO_MODE: process.env.DEMO_MODE ?? 'true',
          DATABASE_POOL_SIZE: process.env.DATABASE_POOL_SIZE ?? '5',
          TENANT_TX_MAX_WAIT_MS: process.env.TENANT_TX_MAX_WAIT_MS ?? '5000',
          TENANT_TX_TIMEOUT_MS: process.env.TENANT_TX_TIMEOUT_MS ?? '10000',
        },
      }
    : undefined;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  ...(webServer ? { webServer } : {}),
});
