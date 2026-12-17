# Wire Away

A review-first assistant for turning industrial electrical-panel drawings into component schedules and supplier-ready materials lists.

## MVP workflow

Create job → upload drawing set → extract draft component observations → human review → approve materials list → export CSV/PDF.

AI extracts and proposes; qualified people confirm electrical specifications. The MVP does not engineer missing cable/protection specifications, certify compliance, or automatically purchase equipment.

## Stack

- TypeScript / SvelteKit 3 (Svelte 5), `adapter-node`
- Drizzle + Postgres 17. Tests use in-memory PGlite.
- Vision-capable AI provider, starting with Gemini Flash
- Zod for validating AI output, forms and external responses (not installed yet)

## Production

One AWS Lightsail instance in Sydney runs the app and Postgres 17, behind Caddy for HTTPS. A private S3 bucket in Sydney holds drawings and nightly Postgres backups. There is no Supabase.

## Sign-in

Google sign-in (OpenID Connect), invite-only, with our own revocable sessions stored in Postgres. The library is not chosen yet.

## Workshop isolation

One workshop's data must never reach another. This is enforced in server-side queries plus same-job foreign keys. There is no Postgres row-level security for now.

## Development

Prerequisites: Node 24, pnpm, Docker. The local database listens on port 54329.

```sh
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm dev
```

`pnpm check` runs typecheck, lint and tests. `pnpm db:generate` creates a migration after a schema change. `pnpm db:down` stops the local database.

## CI

Open pull requests as drafts while working; the secret scan and `pnpm check` run on every push. Mark the PR "Ready for review" to run the AI review once both pass (the shared [suanTech/ai-review](https://github.com/suanTech/ai-review) action, with repo context from `.github/review-context.md`); comment `/review` (owner only) to re-run it, which only runs if both checks already passed on the PR head.

## Plans

- [MVP specification](docs/MVP.md)
- [Infrastructure plan](docs/INFRASTRUCTURE.md)
