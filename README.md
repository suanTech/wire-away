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

A Google account can only create a user when a pending invite exists for its verified email (matched case-insensitively). Signing in accepts every pending invite for that email and adds the matching workshop memberships. Approvers invite people from the **People** sheet (avatar, then "People in this workshop"). Inviting saves the invite and emails the invitee a link to the sign-in page. The email carries no token. If the send fails the invite is kept, and submitting the form again re-sends it. Every member sees the member list. Only approvers see pending invites and the invite form. The sheet and form work without JavaScript. A person belongs to one workshop in v1: the sheet and the invite action refuse when someone is in several, and an address that belongs to another workshop cannot be invited. There is no removal in the app yet, so removing someone needs SQL until v2.

The first approver of a workshop is invited from the command line, which also creates the workshop if needed:

```sh
pnpm workshop:bootstrap "<workshop name or id>" <email>
```

It replaces a first-approver invite that is still pending (to fix a typo), and refuses once the workshop has an approver or an accepted approver invite.

Linking rule: a Google account (its `sub`) belongs to exactly one user, and a user can have only one Google account. A user row with no Google account yet (an older user, or one whose account was released) is bound on the first sign-in whose verified email matches. A different Google account arriving with an existing user's email is refused with the "no access" message and gets no session. The stored email is never synced from Google: if it changes, an approver invites the new address as a new user.

Access is checked on every request. A signed-in user with no membership and no pending invite is redirected to `/sign-in` and all their sessions are deleted. Removing someone's last membership (by SQL for now) also deletes their sessions and Google account, which releases the `sub`. Re-inviting the same email reuses the old user row, so history stays attributed. The cost: a different Google account that also holds a verified copy of the old email (possible with Google Workspace conflicting accounts) could claim the old row after a re-invite. Going stricter is a one-line change (`disableImplicitLinking: true`), at the cost of older users without a Google account and email changes no longer working. Setup steps, including the Google Cloud Console client, are in [Sign-in setup](docs/INFRASTRUCTURE.md#sign-in-setup).

## Server code layout

Feature code in `src/lib/server/<feature>/` is split into a `store.ts` (Drizzle queries only) and a `service.ts` (the rules, given a store). `src/lib/server/db/` holds only the schema, client and test database. Routes, hooks and other code call services. ESLint enforces these boundaries (`eslint/boundaries.ts`): only stores and `db/` may use `drizzle-orm` or the schema, services may import a store's types but not the store itself, and routes may not import stores or the db layer. The same rules cover `.js` files, `.js` specifiers, bare `../db` imports and `scripts/`, services may not import wiring (`index.ts`), and `import()`, `require` and `createRequire` are banned outside tests (`local/no-dynamic-import`).

## UI

All styling lives in `src/lib/ui/` (`tokens.css`, `Theme.svelte` and scoped-style components with variants as props, no Tailwind). Nothing else may use `class`, `style`, `<style>`, CSS imports, stylesheet links or DOM style access, and `local/no-styling-outside-ui` enforces it. The one exception is the email template, `src/lib/server/mail/invite-email.ts`, which needs inline CSS.

## Workshop isolation

One workshop's data must never reach another. This is enforced in server-side queries plus same-job foreign keys. There is no Postgres row-level security for now.

## Development

Prerequisites: Node 24, pnpm, Docker. The local database listens on port 54329.

```sh
cp .env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm workshop:bootstrap "My Workshop" you@example.com
pnpm dev
```

Without `RESEND_API_KEY`, outside production, invite emails are printed to the console instead of being sent. In production a missing key makes sending fail loudly and never falls back to the console. Running `workshop:bootstrap` without `NODE_ENV=production` also uses the console.

Fill in the `BETTER_AUTH_*` and `GOOGLE_*` values in `.env` first (see [Sign-in setup](docs/INFRASTRUCTURE.md#sign-in-setup)). Without them the app builds, but every request fails with a message naming the missing variable.

`pnpm check` runs typecheck, lint and tests. Tests in `*.pg.spec.ts` run against real Postgres when `TEST_DATABASE_URL` is set (create a `wireaway_test` database in the local docker Postgres on port 54329; CI uses a service container and fails if it is missing). `pnpm db:generate` creates a migration after a schema change. Until the first deploy the migration history is a single `drizzle/0000_init.sql` that is regenerated freely. Once a database is deployed, add an empty `drizzle/.frozen` file: from then on CI (`scripts/ci/migrations.ts`, run in the `check` job on pull requests) fails a PR that adds more than one migration or modifies or deletes an existing migration file. The marker is read from the PR's base branch, so deleting it in the same PR does not lift the freeze. `pnpm db:down` stops the local database.

## CI

Open pull requests as drafts while working; the secret scan and `pnpm check` run on every push. Mark the PR "Ready for review" to run the AI review once both pass (the shared [suanTech/ai-review](https://github.com/suanTech/ai-review) action, with repo context from `.github/review-context.md`); comment `/review` (owner only) to re-run it, which only runs if both checks already passed on the PR head.

## Plans

- [MVP specification](docs/MVP.md)
- [Infrastructure plan](docs/INFRASTRUCTURE.md)
