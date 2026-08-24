import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  {
    files: [
      'src/app/**/*.{ts,tsx}',
      'src/features/**/*.{ts,tsx}',
      'src/server/providers/**/*.{ts,tsx}',
      'src/server/services/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/server/db/prisma',
              message:
                'Use withTenantRepository from @/server/db for tenant data access.',
            },
            {
              name: '@/generated/prisma/client',
              message: 'Feature code must not create or use raw Prisma clients.',
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    '.next/**',
    'node_modules/**',
    'coverage/**',
    'playwright-report/**',
    'src/generated/prisma/**',
  ]),
]);
