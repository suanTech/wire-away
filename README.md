# Wire Away

A review-first assistant for turning industrial electrical-panel drawings into component schedules and supplier-ready materials lists.

## Status

Planning and extraction-feasibility stage. Application scaffolding and cloud resources have not been created yet.

## MVP workflow

Create job → upload drawing set → extract draft component observations → human review → approve materials list → export CSV/PDF.

AI extracts and proposes; qualified people confirm electrical specifications. The MVP does not engineer missing cable/protection specifications, certify compliance, or automatically purchase equipment.

## Planned stack (lean v1)

- **TypeScript / SvelteKit (Svelte 5)** — single full-stack web app (UI, server routes, and in-process background analysis)
- **Supabase** — PostgreSQL, Auth (invite-only initially), and private Storage for drawings/photos/exports
- **Single low-cost Node host** — Railway, Fly.io, or a small AWS Lightsail instance (`adapter-node`)
- **Vision-capable AI provider** — starting with Gemini Flash, validated through representative drawing tests

## Plans

- [MVP specification](docs/MVP.md)
- [Infrastructure plan](docs/INFRASTRUCTURE.md)

## Proposed source layout

```text
src/
├── routes/                 # SvelteKit pages, form actions, and server endpoints
└── lib/
    ├── domain/             # Shared types, validation schemas, BOM consolidation rules
    ├── components/         # Svelte 5 UI components (including side-by-side drawing reviewer)
    └── server/             # Server-only modules (build-enforced by SvelteKit)
        ├── db/             # PostgreSQL schema, queries, tenant-scoped repositories
        ├── storage/        # Private file upload/download signing and validation
        └── analysis/       # AI vision prompts, structured output parsing, run orchestration
```

Start with one lean SvelteKit process. Keep analysis orchestration behind a clean boundary so it can move to a separate worker + `pg-boss` later only if real load justifies it.
