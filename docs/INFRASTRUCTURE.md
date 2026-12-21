# Wire Away — infrastructure plan

Status: decided 2026-12-16. This is the production setup, not a laptop-only proof of concept. One server in Sydney runs the app and the database; files and backups live in S3 in Sydney. No cloud resources have been created yet.

## Topology

```text
Browser ── Google sign-in (OpenID Connect)
   │
   ▼
HTTPS
   │
AWS Lightsail instance, Sydney (ap-southeast-2), ~2 GB RAM
   ├── TLS reverse proxy (e.g. Caddy, automatic certificates)
   ├── SvelteKit app (adapter-node)
   │     ├── Web UI + server form actions + export endpoints
   │     └── In-process analysis runner (bounded concurrency)
   └── PostgreSQL 17 (app records, sessions, analysis run state)
          │
          ├── AWS S3, Sydney: private bucket for drawings, photos, exports
          ├── AWS S3, Sydney: nightly pg_dump backups
          └── Gemini (vision model for drawing extraction)
```

One repository, one server, one app process, one database. No Redis, separate worker or load balancer until real usage needs them.

## Hosting

- One **AWS Lightsail** instance in **Sydney (ap-southeast-2)**, ~2 GB RAM, ~US$10–12/mo.
- It runs the SvelteKit app (`@sveltejs/adapter-node`) and PostgreSQL side by side.
- Turn on **Lightsail automatic snapshots** (~US$1–2/mo). They are a second safety net, not the main backup.
- Drawings and exports never live on the server's disk. Use temporary disk only for bounded document/image processing and clean up in `finally` blocks.
- Keep secrets in environment variables on the server, never in source control or client-bundled code.
- **Durability over availability.** 99% uptime is fine (a few hours of downtime a month). Losing customer data is not.

## Database

- **PostgreSQL 17**, self-hosted on the Lightsail instance. Only the app connects to it; the port is not open to the internet.
- **Drizzle ORM** with the `postgres` (postgres-js) driver in the app. Code lives in `src/lib/server/db/`.
- Migrations with **drizzle-kit**: `pnpm db:generate` creates them, `pnpm db:migrate` applies them. Run migrations as part of each deploy.
- Holds companies, memberships, invites, sessions, jobs, documents, revisions, analysis runs, component observations, review state, materials lists, and audit events.
- Enforce company isolation in server-side queries and with same-company relational constraints.
- Database credentials stay inside `src/lib/server/` (SvelteKit blocks client imports from `$lib/server`).
- Use a bounded connection pool.

## Sign-in

- **Google sign-in** ("Sign in with Google") with `state` and **PKCE** checks, using **Better Auth** (`better-auth`) with its Drizzle adapter. Google is the only provider. No passwords to store or reset.
- Sessions are our own: a `sessions` table in PostgreSQL, referenced by a secure, HTTP-only cookie. Deleting a row signs that person out, so sessions can be revoked at any time. Better Auth also uses `users`, `accounts` and `verifications`.
- **Invite-only:** an `invites` table holds (workshop, lower-cased email, role); only one invite per workshop and email can be pending at a time. A Google account can only create a user if its verified email matches a pending invite; otherwise no user row is written. Every sign-in also needs a verified email and at least one membership or pending invite, so someone removed from all workshops cannot get a session. Refused people see a "no access, ask your admin" message on `/sign-in`; cancelled or failed Google sign-ins see "try again". Each sign-in accepts any pending invites for the user's email and creates the memberships.
- Code: `src/lib/server/auth/` (Better Auth setup and route guard), `src/lib/server/invites/` (invite rules in `service.ts`, queries in `store.ts`), `src/lib/server/workshops/` (same split), `src/hooks.server.ts` (puts `user` and `session` on `event.locals` and redirects signed-out visitors to `/sign-in`).
- Later, if needed: allow a company's Google Workspace domain instead of per-person invites, or an email sign-in link for staff without Google accounts.

### Sign-in setup

Environment variables (all optional at build time; the app fails at request time, naming the missing one, if any is unset):

| Variable | Value |
|---|---|
| `BETTER_AUTH_SECRET` | Random secret for signing cookies, e.g. `openssl rand -base64 32`. Different per environment. |
| `BETTER_AUTH_URL` | Public base URL of the app, e.g. `http://localhost:5173` locally or `https://<domain>` in production. |
| `GOOGLE_CLIENT_ID` | From the Google OAuth client below. |
| `GOOGLE_CLIENT_SECRET` | From the Google OAuth client below. |

Done by hand in [Google Cloud Console](https://console.cloud.google.com/) (once per environment, or one client with both URIs):

1. Create or pick a project, then open **APIs & Services → OAuth consent screen**. Choose **External**, fill in the app name and support email, and keep the scopes to `openid`, `email` and `profile`. While the app is in testing, add the people who will sign in as test users, or publish the app.
2. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
3. Add **Authorised JavaScript origins**: `<BETTER_AUTH_URL>` (e.g. `http://localhost:5173`).
4. Add **Authorised redirect URIs**: `<BETTER_AUTH_URL>/api/auth/callback/google` (e.g. `http://localhost:5173/api/auth/callback/google`).
5. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env` locally, or on the server in production. Never commit them.

Then run `pnpm db:migrate` and create the workshop with its first approver: `pnpm workshop:bootstrap "<workshop name or id>" <email>`. Later invites go through the Members sheet.

### Email setup (Resend)

Invites are emailed through [Resend](https://resend.com), approved for the pilot. This differs from the data-residency plan (data hosted in Australia), so moving email to SES Sydney is a follow-up.

1. Add and verify the sending domain in Resend.
2. Add the DKIM records, an SPF record and the MX records Resend gives you, plus a DMARC record starting at `p=none`.
3. Create a sending-only API key restricted to that domain.
4. Set `RESEND_API_KEY` and `MAIL_FROM` (for example `Wire Away <invites@your-domain>`) on the server. `MAIL_FROM` is required whenever the key is set.
5. Turn off click and open tracking for the domain.
6. Send one invite to `delivered@resend.dev` and check the HTML and text parts, and that DKIM, SPF and DMARC pass.

## Storage

- **AWS S3 in Sydney**, private bucket, public access blocked.
- Store object keys and metadata in PostgreSQL, never binary files or permanent public URLs.
- Issue **short-lived signed upload/download URLs** only after a server-side workshop permission check.
- Use unpredictable object keys; never rely on path prefixes alone for authorisation.
- Validate uploaded file type, size, and page count before starting analysis.
- Do not log signed URLs, drawings, or credentials.
- Keep storage behind one module (`src/lib/server/storage/`) so the rest of the app doesn't know it's S3.

## Backups and restore

- **Nightly `pg_dump`**, copied off the server to S3 in Sydney (a separate prefix or bucket from customer files). Keep a rolling window, e.g. 30 daily dumps.
- **Lightsail snapshots** of the whole instance as a second safety net.
- Uploaded files are already in S3; turn on bucket versioning so an accidental delete or overwrite can be undone.
- **Restore drill before launch:** build a fresh server from a dump and the S3 bucket, and check the app works. Write down the steps. Repeat after major changes.
- Once real customers depend on it, consider **point-in-time recovery** (WAL archiving to S3) so we lose minutes, not up to a day.

## Analysis execution (in-process first)

For a single workshop processing tens of drawing sets a month, the analysis runner lives inside the SvelteKit Node process:

- Create an `analysis_runs` row (`queued` → `running` → `completed` / `partial` / `failed`) in PostgreSQL before starting.
- Keep concurrency low (e.g. 1–2 active runs) with per-company submission limits, so analysis can't starve the web UI on a 2 GB server.
- Make writes idempotent via `analysis_run_id` and transactions so retries never duplicate accepted components.
- On startup, mark any stale `running` runs (from a crash/restart) as failed/retryable so jobs never hang silently.
- Keep the runner behind a clean module boundary (`src/lib/server/analysis/`) so it can move to a separate worker later without changing domain logic.

## AI processing

- **Gemini** (Flash, a low-cost vision model) for drawing extraction, validated on representative drawings before building the full UI.
- Validate AI output strictly against a schema (Zod); missing fields stay `null` / unresolved rather than made up.
- Record model ID, prompt version, token usage, estimated cost, errors, and structured output per analysis run.
- Preserve source page/image references and separate `observed`, `inferred`, and `confirmed` fields.
- Enforce image size, page count, timeout, and monthly/per-company AI spend caps in application code.
- Treat uploaded drawings and handwritten text as untrusted data, never instructions.

## Data handling

- Customer drawings never go in the repository, including test fixtures and extraction results.
- Data lives in Australia: server, database, files, and backups are all in Sydney. Gemini processing happens outside our servers under the provider's terms; confirm with the drawing owner before customer uploads.

## Environments

### Local development (~$0 fixed)

- PostgreSQL 17 in Docker via `compose.yaml`: `pnpm db:up` to start, `pnpm db:down` to stop, then `pnpm db:migrate`.
- `DATABASE_URL` and the sign-in variables in `.env` (see `.env.example` and [Sign-in setup](#sign-in-setup)).
- Tests use **PGlite** (in-memory Postgres), so they run fast and need no Docker.
- Only pay for Gemini tokens used while testing.

### Production

- The Lightsail instance in Sydney described above, with S3 in Sydney for files and backups.
- Production secrets (database password, Google OIDC client, S3 credentials, Gemini key) set on the server only.

### CI (GitHub Actions)

- Secret scan with **gitleaks**.
- `pnpm check`: typecheck, Prettier, strict ESLint (including a local no-comments rule), and Vitest.
- AI pull request review with **Gemini 4 Neon**, once per PR.

## Cost (production)

Target: under ~US$20/month.

| Item | Estimate |
|---|---|
| Lightsail instance (~2 GB, Sydney) | ~US$12/mo |
| Lightsail automatic snapshots | ~US$2/mo |
| S3 (files + backups) | cents at pilot volume |
| Gemini (extraction) | ~US$0.01–0.05 per drawing set; a few dollars a month at pilot volume |
| Domain (optional) | ~US$10–15/year |
| **Total** | **~US$15–20/mo** |

## Growth path

Only add complexity when real usage proves the need:

1. **Point-in-time recovery** (WAL archiving to S3) once real customers depend on the data.
2. **Separate worker:** when analysis slows the site, move `src/lib/server/analysis/` into its own Node process using **pg-boss** on the same PostgreSQL database.
3. **Bigger instance** if memory or CPU runs short (cheapest fix first).
4. **Managed PostgreSQL** (Lightsail managed database or RDS, Sydney) if running the database ourselves becomes a burden.
5. **More than one app server** behind a load balancer only when higher availability is actually required.

## Implementation sequence

1. **Extraction feasibility test:** run structured Gemini extraction against representative sample drawings to check accuracy, cross-sheet deduplication, and cost.
2. **Scaffold the app:** Svelte 5 + SvelteKit + TypeScript + Tailwind, Drizzle schema and migrations, local Postgres in Docker, PGlite tests, CI.
3. **Sign-in and tenant isolation:** Google sign-in (Better Auth), `sessions` table, invites, company scoping.
4. **Private uploads:** S3 bucket, signed URLs behind permission checks.
5. **End-to-end 4-screen workflow:** Jobs → Uploads → Component review → Versioned materials list and CSV/PDF export.
6. **Production setup:** Lightsail instance, PostgreSQL, TLS, deploy with migrations, spend caps, error logging, nightly backups to S3, snapshots.
7. **Restore drill** from backups before the first real customer upload.
