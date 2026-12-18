# Wire Away

A review-first assistant for turning industrial electrical-panel drawings into component schedules and supplier-ready materials lists.

## MVP workflow

Create job → upload drawing set → extract draft component observations → human review → approve materials list → export CSV/PDF.

AI extracts and proposes; qualified people confirm electrical specifications. The MVP does not engineer missing cable/protection specifications, certify compliance, or automatically purchase equipment.

## Stack

- TypeScript / SvelteKit 3 (Svelte 5), `adapter-node`
- Drizzle + Postgres 17. Tests use in-memory PGlite.
- Vision-capable AI provider, starting with Gemini Flash
- Zod for validating AI output, forms and external responses
- Better Auth for Google sign-in, with sessions in Postgres

## Production

One AWS Lightsail instance in Sydney runs the app and Postgres 17, behind Caddy for HTTPS. A private S3 bucket in Sydney holds drawings and nightly Postgres backups. There is no Supabase.

## Sign-in

Google sign-in through [Better Auth](https://www.better-auth.com), invite-only, with revocable sessions stored in Postgres. Every page except `/sign-in` and `/api/auth/*` needs a signed-in user.

A Google account can only create a user when a pending invite exists for its verified email (matched case-insensitively). Signing in accepts every pending invite for that email and adds the matching workshop memberships. There is no admin UI yet, so invites are created from the command line:

```sh
pnpm workshop:create "<name>"
pnpm invite "<workshop name or id>" <email> <reviewer|approver>
```

`pnpm invite` refuses when the workshop does not exist (create it first), when the email already has a pending invite to that workshop, or when that person is already a member. Someone removed from every workshop can no longer sign in until invited again. Setup steps, including the Google Cloud Console client, are in [Sign-in setup](docs/INFRASTRUCTURE.md#sign-in-setup).

## Server code layout

Feature code in `src/lib/server/<feature>/` is split into a `store.ts` (Drizzle queries only) and a `service.ts` (the rules, given a store). `src/lib/server/db/` holds only the schema, client and test database. Routes, hooks and other code call services. ESLint enforces these boundaries (`eslint/boundaries.ts`): only stores and `db/` may use `drizzle-orm` or the schema, services may import a store's types but not the store itself, and routes may not import stores or the db layer.

## Workshop isolation

One workshop's data must never reach another. This is enforced in server-side queries plus same-job foreign keys. There is no Postgres row-level security for now.

## Development

Prerequisites: Node 24, pnpm, Docker. The local database listens on port 54329.

```sh
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm workshop:create "My Workshop"
pnpm invite "My Workshop" you@example.com approver
pnpm dev
```

Fill in the `BETTER_AUTH_*` and `GOOGLE_*` values in `.env` first (see [Sign-in setup](docs/INFRASTRUCTURE.md#sign-in-setup)). Without them the app builds, but every request fails with a message naming the missing variable.

`pnpm check` runs typecheck, lint and tests. `pnpm db:generate` creates a migration after a schema change. `pnpm db:down` stops the local database.

## CI

Open pull requests as drafts while working; the secret scan and `pnpm check` run on every push. Mark the PR "Ready for review" to run the AI review once both pass (the shared [suanTech/ai-review](https://github.com/suanTech/ai-review) action, with repo context from `.github/review-context.md`); comment `/review` (owner only) to re-run it, which only runs if both checks already passed on the PR head.

## Plans

- [MVP specification](docs/MVP.md)
- [Infrastructure plan](docs/INFRASTRUCTURE.md)
