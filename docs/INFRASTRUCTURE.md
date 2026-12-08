# Wire Away — infrastructure plan (lean v1)

Status: lean single-app architecture selected for lowest cost and operational simplicity. No cloud resources have been created yet.

## Initial topology

```text
Browser ── Supabase Auth
   │
   ▼
HTTPS (managed by host / reverse proxy)
   │
Single Node.js container (SvelteKit via adapter-node)
   ├── Web UI + server form actions + export endpoints
   └── In-process analysis runner (bounded concurrency)
          │
          ├── Supabase PostgreSQL (application records + analysis run state)
          ├── Supabase Storage (private buckets for drawings, photos, exports)
          └── Vision-capable AI provider (e.g. Gemini Flash)
```

One repository, one SvelteKit process, one Supabase project. Avoid running a separate worker container, separate AWS S3 account, Redis, or reverse proxy until actual usage justifies them.

## Hosting

- Deploy the SvelteKit app (`@sveltejs/adapter-node`) on a single low-cost host: **Fly.io / Railway (~US$5/mo)** or a **small AWS Lightsail instance (~US$5–7/mo)**.
- Treat the container/instance as replaceable: business records and uploaded files must never depend on local disk.
- Use temporary disk only for bounded document/image processing and clean up in `finally` blocks.
- Keep secrets in platform environment variables—never in images, source control, or client-bundled code.

## Database and authentication

- **Supabase Auth** manages sign-in, starting with invitation-only onboarding.
- **Sign-in method: Google OAuth** ("Continue with Google") via Supabase's Google provider. No passwords to store or reset.
  - Invite-only still applies: a Google sign-in only gets into a workspace if that email has a pending invite or an existing membership. Anyone else sees a "no access, ask your admin" screen and no company data.
  - Match invites on the verified Google email (case-insensitive). Consider allowing a company's Google Workspace domain as an alternative to per-person invites later.
  - Keep email magic-link as a fallback for staff without Google accounts only if the pilot needs it.
- **Supabase PostgreSQL** holds companies, memberships, jobs, documents, revisions, analysis runs, component observations, review state, materials lists, and audit events.
- Enforce company isolation in server-side queries (`src/lib/server/db/`), RLS policies where applicable, and same-company relational constraints.
- Keep service-role credentials strictly inside `src/lib/server/` (SvelteKit statically blocks client imports from `$lib/server`).
- Use TLS for remote database connections and a bounded connection pool.

## Storage

- Use **private Supabase Storage buckets** (separate dev and pilot-prod projects) with public access disabled.
- Store object keys and metadata in PostgreSQL, not binary drawing files or permanent public URLs.
- Issue short-lived signed upload/download URLs only after server-side company permission checks.
- Use unpredictable object keys; never rely on path prefixes alone for authorisation.
- Validate uploaded file type, size, and page count before triggering analysis.
- Do not log signed URLs, drawings, or credentials.

*(If storage volume or egress grows later, swap `src/lib/server/storage/` to Cloudflare R2 or private AWS S3 behind the same storage interface.)*

## Analysis execution (in-process first)

For a single-company pilot processing tens of drawing sets per month, an in-process async runner inside the SvelteKit Node server avoids operating a second process:

- Create an `analysis_runs` row (`queued` → `running` → `completed` / `partial` / `failed`) in PostgreSQL before kicking off processing.
- Enforce low explicit concurrency (e.g. 1–2 active runs) and per-company submission limits.
- Make writes idempotent via `analysis_run_id` and transactional persistence so retries never duplicate accepted components.
- On startup, mark any stale `running` runs (from a crash/restart) as failed/retryable so jobs never hang silently.
- Keep the runner behind a clean module boundary (`src/lib/server/analysis/`) so it can move to a separate worker + `pg-boss` without changing domain logic.

## AI processing

- Start with a low-cost, high-accuracy vision model (**Gemini Flash**), validated on representative drawings before building the full UI.
- Record model ID, prompt version, token usage, estimated cost, errors, and structured output per analysis run.
- Validate AI output strictly with Zod schemas; missing fields stay `null` / unresolved rather than fabricated.
- Preserve source page/image references and separate `observed`, `inferred`, and `confirmed` fields.
- Enforce image dimension, page count, timeout, and monthly/per-company AI spend caps in application code.
- Treat uploaded drawings and handwritten text as untrusted data, never executable instructions.

## Environments and cost budget

### Local development (~$0 fixed)
- Run SvelteKit locally against local PostgreSQL/Supabase CLI (or a dedicated dev Supabase project).
- Only pay for AI API tokens used during testing.

### Hosted pilot (~US$5–20/month total)
- **Hosting (Fly.io / Railway / Lightsail $5):** $5–7/mo
- **Supabase:** Free tier initially ($0/mo; note 7-day inactivity pause) → Pro (~$25/mo) only when continuous uptime, backups, or limits require it
- **AI vision API (Gemini Flash):** ~$0.01–$0.05 per drawing set (~$2–10/mo at pilot volume)
- **Domain (optional):** ~$10–15/year

*(Alternative if you want zero free-tier pause from day one at ~$5–7/mo fixed: host Postgres on the same $5–7 VPS with automated backups + Cloudflare R2 free tier for private files.)*

## Growth path

Only add complexity when real usage proves the need:

1. Upgrade Supabase to Pro for point-in-time backups and no inactivity pause.
2. Split `src/lib/server/analysis/` into a separate Node worker consuming `pg-boss` on the existing PostgreSQL database if long-running jobs compete with web traffic.
3. Swap storage backend to Cloudflare R2 or private AWS S3 if file volume/egress grows.
4. Move hosting to ECS/Fargate or managed multi-container hosting when high availability is required.

## Implementation sequence

1. **Extraction feasibility test (now):** Run structured vision extraction against representative sample drawings to verify accuracy, cross-sheet deduplication, and cost.
2. **Scaffold SvelteKit app:** Set up Svelte 5 + SvelteKit + TypeScript + Tailwind + Drizzle/Postgres schema.
3. **Auth + tenant isolation + private uploads:** Prove invite-only login, company scoping, and private file upload/viewing.
4. **End-to-end 4-screen workflow:** Jobs → Uploads → Side-by-side Component Review → Versioned Materials List & CSV/PDF export.
5. **Pilot deploy:** Deploy single container, add spend caps, backups, and error logging.
