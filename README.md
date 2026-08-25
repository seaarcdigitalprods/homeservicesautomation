# HomeServicesAutomation

AI-powered operations platform for home services businesses — lead handling,
estimate generation, dispatch & scheduling, and customer communications.

This repository is a greenfield fork of the ReputeAI infrastructure shell
(credentials auth, multi-tenant PostgreSQL with row-level security, design
system, and test tooling) with all reputation domain logic stripped. Domain
workflows are implemented in subsequent tasks.

## Stack

- Next.js (App Router) + React + TypeScript
- PostgreSQL with tenant isolation via row-level security
- Prisma (dual pool: tenant runtime role + identity role)
- Auth.js (credentials provider, JWT sessions)
- Tailwind CSS v4, Vitest, Playwright

## Local setup

```bash
docker compose up -d postgres         # start PostgreSQL (db: homeservices)
cp .env.example .env                  # fill in local role passwords + AUTH_SECRET
pnpm install --frozen-lockfile
pnpm db:setup-local                   # migrate, provision + verify runtime roles, generate
pnpm dev                              # http://localhost:3000
```

## Scripts

| Script | Purpose |
| --- | --- |
| `pnpm dev` | Start the dev server |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm test` | Vitest unit + integration |
| `pnpm test:e2e` | Playwright (requires running server) |
| `pnpm db:setup-local` | Migrate, provision/verify roles, generate client |

## Database roles

Migrations create passwordless `NOLOGIN` roles (`homeservices_app`,
`homeservices_identity`, `homeservices_auth_provisioner`). Local LOGIN
passwords are provisioned from the `DATABASE_URL` / `AUTH_DATABASE_URL` env
values by `scripts/provision-local-db-roles.ts` — never committed to the repo.
