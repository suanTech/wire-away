# Wire Away

A review-first assistant for turning industrial electrical-panel drawings into component schedules and supplier-ready materials lists.

## MVP workflow

Create job → upload drawing set → extract draft component observations → human review → approve materials list → export CSV/PDF.

AI extracts and proposes; qualified people confirm electrical specifications. The MVP does not engineer missing cable/protection specifications, certify compliance, or automatically purchase equipment.

## Stack

- TypeScript / SvelteKit 3 (Svelte 5), `adapter-node`
- Drizzle + Postgres. Production is self-hosted Postgres on a VPS in Sydney. Tests use in-memory PGlite.
- Vision-capable AI provider, starting with Gemini Flash

## Development

Prerequisites: Node 24, pnpm, Docker.

```sh
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm dev
```

`pnpm check` runs typecheck, lint and tests. `pnpm db:generate` creates a migration after a schema change. `pnpm db:down` stops the local database.

## Plans

- [MVP specification](docs/MVP.md)
- [Infrastructure plan](docs/INFRASTRUCTURE.md)
