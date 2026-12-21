# Wire Away

A review-first assistant that turns industrial electrical-panel drawings into component schedules and supplier-ready materials lists, for panel builders and their reviewers.

## What it does

- Upload a drawing set for a job and get a draft list of the components it shows.
- People review each part. AI proposes, and qualified people confirm the electrical specifications.
- Approvers approve the materials list, and each approved version is kept.
- Export the approved list as CSV or PDF.
- Sign-in is invite-only (Google). Each workshop's data is kept apart from every other's.

It does not engineer missing specifications, certify compliance or buy equipment.

## Stack

TypeScript, SvelteKit 3 (Svelte 5), Drizzle with Postgres 17, Better Auth, Zod, and a vision-capable AI provider (Gemini Flash first).

## Getting started

Prerequisites: Node 24, pnpm and Docker.

```sh
pnpm install
cp .env.example .env     # then fill in the BETTER_AUTH_* and GOOGLE_* values
pnpm db:up
pnpm db:migrate
pnpm workshop:bootstrap "My Workshop" you@example.com
pnpm dev
```

Google sign-in needs an OAuth client: see [Sign-in setup](docs/INFRASTRUCTURE.md#sign-in-setup). Without `RESEND_API_KEY`, invite emails are printed to the console in development.

## Scripts

| Script                    | What it does                                    |
| ------------------------- | ----------------------------------------------- |
| `pnpm dev`                | Start the dev server                            |
| `pnpm check`              | Typecheck, lint, tests, knip and the CI checks  |
| `pnpm db:up` / `db:down`  | Start or stop the local Postgres (port 54329)   |
| `pnpm db:migrate`         | Apply migrations                                |
| `pnpm db:generate`        | Create a migration after a schema change        |
| `pnpm workshop:bootstrap` | Create a workshop and invite its first approver |

## Docs

- [Architecture](docs/ARCHITECTURE.md): code layout, boundaries, sign-in and invite rules
- [Development](docs/DEVELOPMENT.md): tests, migrations, lint rules and CI
- [Infrastructure](docs/INFRASTRUCTURE.md): hosting, sign-in and email setup
- [MVP specification](docs/MVP.md)
