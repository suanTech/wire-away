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

### Google sign-in

Sign-in needs a Google OAuth client. In [Google Cloud Console](https://console.cloud.google.com/):

1. Open **APIs & Services > OAuth consent screen**, choose **External**, set the app name and support email, and keep the scopes to `openid`, `email` and `profile`. While the app is in testing, add the people who will sign in as test users.
2. Open **Credentials > Create credentials > OAuth client ID**, type **Web application**.
3. Add the authorised JavaScript origin `http://localhost:5173` and the redirect URI `http://localhost:5173/api/auth/callback/google`.
4. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Never commit them.

Also set in `.env`: `BETTER_AUTH_SECRET` (for example `openssl rand -base64 32`) and `BETTER_AUTH_URL` (`http://localhost:5173`). The app names any missing variable when a request needs it.

### Email

Invites are emailed. Without `RESEND_API_KEY`, outside production, they are printed to the dev server console, so no mail setup is needed locally. To send real mail, set `RESEND_API_KEY` and `MAIL_FROM` (for example `Wire Away <invites@your-domain>`), with the sending domain verified in [Resend](https://resend.com).

## Scripts

| Script                    | What it does                                         |
| ------------------------- | ---------------------------------------------------- |
| `pnpm dev`                | Start the dev server                                 |
| `pnpm check`              | Typecheck, lint, tests, knip and the CI checks       |
| `pnpm verify`             | Run the checks, both builds and the browser journeys |
| `pnpm e2e:install`        | Install the Playwright browsers                      |
| `pnpm db:up` / `db:down`  | Start or stop the local Postgres (port 54329)        |
| `pnpm db:migrate`         | Apply migrations                                     |
| `pnpm db:generate`        | Create a migration after a schema change             |
| `pnpm workshop:bootstrap` | Create a workshop and invite its first approver      |

## Browser checks

`pnpm verify` runs `pnpm check`, builds the app twice (the normal build and an e2e build that captures mail), then runs Playwright journeys against the built server on phone Chromium, desktop Chromium and phone WebKit. Journeys use seeded fake data in a throwaway `wireaway_e2e` database.

Before the first run, start Postgres with `pnpm db:up` and install the browsers with `pnpm e2e:install`.

The report lands in `artifacts/<sha>/<run>/index.html`, with `summary.json`, the captured mail and a screenshot for every step. Open it to see each criterion, route and viewport. On pull requests CI uploads the same folder as an artifact kept for 14 days and writes a summary into the PR description.

## Docs

- [AGENTS.md](AGENTS.md): code layout, rules, checks and production decisions (for coding agents and contributors)
- [MVP specification](docs/MVP.md)
