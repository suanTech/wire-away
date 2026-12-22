# Wire Away: agent guide

Review-first assistant that turns electrical-panel drawings into reviewed materials lists. Product scope is in `docs/MVP.md`; local setup is in `README.md`.

## Code layout

- Feature code lives in `src/lib/server/<feature>/`, split into `store.ts` (Drizzle queries only) and `service.ts` (the rules, given a store). `index.ts` wires a store, a service and its dependencies. Routes, hooks and other code call services.
- `src/lib/server/db/` holds only the schema, client and test database. Credentials stay inside `src/lib/server/`.
- Scripts may import only `zod`, Node built-ins and `src/lib/server/cli.ts`, which exposes `bootstrap` and nothing else.
- Write no code comments, except a `WHY:` note where one is needed.
- Never weaken a lint rule or add a disable comment to get past it.

## UI and styling

- All styling lives in `src/lib/ui/`: `tokens.css`, `Theme.svelte` and scoped-style components with variants as props. No Tailwind. The only exception is the email template `src/lib/server/mail/invite-email.ts`, which needs inline CSS.
- The Members and account sheets are driven by the URL (`?sheet=members`, `?sheet=account`) and work without JavaScript. Their forms post to actions on the root route.

## Workshop isolation

One workshop's data must never reach another. Enforce it in server-side queries and same-job foreign keys. There is no Postgres row-level security for now.

## Sign-in

- Google sign-in through Better Auth, invite-only, with revocable sessions in Postgres. Every page except `/sign-in` and `/api/auth/*` needs a signed-in user.
- A Google account can create a user only when a pending invite exists for its verified email (matched case-insensitively). Signing in accepts every pending invite for that email and adds the memberships. Required env: `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- Linking: a Google account (`sub`) belongs to exactly one user, and a user has at most one Google account. A user with no Google account yet is bound on the first sign-in whose verified email matches. A different Google account arriving with an existing user's email is refused with the "no access" message and gets no session. Never sync the stored email from Google; if it changes, an approver invites the new address as a new user.
- Access is checked on every request. A signed-in user with no membership and no pending invite is redirected to `/sign-in` and all their sessions are deleted. Removing someone's last membership (SQL for now) also deletes their sessions and Google account, releasing the `sub`. Re-inviting the same email reuses the old user row so history stays attributed. Known cost: a different Google account holding a verified copy of the old email (Workspace conflicting accounts) could claim the old row after a re-invite. Going stricter is `disableImplicitLinking: true`, which breaks older users without a Google account and email changes.

## Invites and members

- Approvers invite from the Members sheet (avatar, then "Members in this workshop"). Inviting saves the invite, then emails a link to the sign-in page; the email carries no token. If the send fails the invite is kept and submitting again re-sends it.
- Every member sees the member list. Only approvers see pending invites and the invite form.
- A person belongs to one workshop in v1. The sheet and the invite action refuse when someone is in several, and an address in another workshop cannot be invited.
- `invite(actor, ...)` and `membersOf(actor)` take a branded `Actor` from `requireActor(locals)` and no workshop id. Read the role from `memberships` inside the invite transaction.
- The app has no removal; removing someone needs SQL until v2.
- `pnpm workshop:bootstrap "<workshop name or id>" <email>` creates the workshop if needed and invites its first approver. It replaces a still-pending first-approver invite (to fix a typo) and refuses once the workshop has an approver or an accepted approver invite.

## Email

A mailer port in `src/lib/server/mail/` has a console adapter and a Resend adapter. If `RESEND_API_KEY` is set, Resend is used and `MAIL_FROM` is required. Without a key outside production, emails print to the console. In production a missing key makes sending fail and never falls back to the console. Tests never send real email. The e2e build (`vite build --mode e2e`) swaps `mail/capture.ts` for `e2e/app/capture.e2e.ts`, which writes each mail to stdout as a `mail_captured` JSON line for the runner to collect. `pnpm build:clean` fails if the production build contains it.

## Checks and tests

- `pnpm check` runs typecheck, prettier, eslint, tests, knip, the migration drift check and the check that no planning docs are tracked. Run it before pushing.
- Unit and service tests run on in-memory PGlite. `*.pg.spec.ts` run against real Postgres when `TEST_DATABASE_URL` is set; use only a `wireaway_test` database in the local docker Postgres (port 54329):
  `TEST_DATABASE_URL=postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_test pnpm test`
- CI uses a service container and fails if the URL is missing. The pg specs share one database, so they run in their own vitest project, one file at a time.

- Browser journeys (`pnpm verify`, specs in `e2e/`) run against the built adapter-node server and a throwaway `wireaway_e2e` database on port 54329. They use fake data only (`@example.test` addresses) and sign in by writing a session row and a signed cookie, so there is no test seam in `src/`. Journeys assert behaviour and visibility, never copy or CSS values; the screenshots are the visual check.
- Acceptance criteria live in GitHub issues as `- [ ] **ID** text` lines, mirrored in `e2e/criteria.json`. A journey is named `ID description`, and CI fails when an issue, the mirror and the journeys disagree.

## Migrations

`pnpm db:generate` creates a migration after a schema change; `pnpm db:drift` checks that `schema.ts` and `drizzle/` agree. Until the first deploy the history is a single `drizzle/0000_init.sql`, regenerated freely. Once a database is deployed, add an empty `drizzle/.frozen`; from then on `scripts/ci/migrations.ts` fails a PR that adds more than one migration or modifies or deletes an existing one. The marker is read from the PR's base branch, so deleting it in the same PR does not lift the freeze.

## Lint rules

Local rules are in `eslint/`:

- Import boundaries (`eslint/boundaries.ts`): only stores and `db/` may use `drizzle-orm` or the schema; services may import a store's types but not the store, and not wiring (`index.ts`); routes may not import stores or the db layer. This covers `.js` files and specifiers, bare `../db` imports and `scripts/`.
- `local/no-dynamic-import`: `import()`, `require` and `createRequire` are banned outside tests.
- `local/no-styling-outside-ui`: `class`, `style`, `<style>`, CSS imports, stylesheet links and DOM style access are allowed only in `src/lib/ui/` and the email template.
- Restricted syntax (`eslint/restrictions.ts`): no `removeMember` callers in routes, hooks or scripts; scripts limited to the bootstrap entry point; forms read through `parseForm`; no csrf override; no `class` or `style` props in ui components; `console` only in `log.ts`, the console mailer and scripts.
- `local/no-actor-cast`: uses the type checker to ban assertions, `satisfies` and explicit generic arguments whose type is the branded `Actor`, outside `auth/actor.ts` and tests.
- `local/mail-html-tag`: HTML in `mail/` must use the `html` tag from `mail/html.ts`.
- `local/no-comments`: no code comments, except a `WHY:` note.
- Test-only code (`eslint/e2e.ts`): app code may not import `e2e/`, `test-*` files, specs or `*.e2e.ts`; the `e2e/` harness reaches the app only through the browser, and only `e2e/db/` touches the database driver; `vite.config.ts` may alias only `./e2e/app/` files and only in e2e mode.
- Playwright specs (`eslint/e2e.ts`): every `expect` sits inside `prove()`, locators use role, label or text, no raw selectors, forced actions, fixed waits or conditionals, only relative paths, fake `@example.test` emails, and no assertions on sentences, sentence constants, computed styles or CSS units. At runtime a `prove()` step with no `expect` fails, as does any console error, page error or request leaving the app; the probe suite proves each of these failures is caught.

The rules catch honest mistakes. They do not stop deliberate obfuscation (strings assembled from pieces, `String.fromCharCode`, `Object.fromEntries` spreads, `node:vm`) or bare domains in names; review covers those.

## CI and docs

- Open pull requests as drafts while working. The secret scan and `pnpm check` run on every push; on PRs the migration freeze check runs first. Marking it "Ready for review" also runs mutation testing on changed `src/lib` files. There is no AI review in CI for now.
- The `verify` job runs after `check` on every run: criteria mirror check, both builds, the build check and `pnpm e2e`, with a Postgres service on port 54329. On PRs it uploads `artifacts/` for 14 days, and `verify-summary` writes the result between `<!-- verify:start -->` and `<!-- verify:end -->` in the PR description, leaving the rest alone. It runs `pr-summary.ts` from the base commit, never the PR's, and treats the artifact as untrusted data. The block names the PR head sha, leads with the overall result, and says "no evidence" when `verify` produced none. The `criteria` workflow re-checks the mirror when a PR is edited or a listed criteria issue is edited.
- Plans (`docs/plans/`) and `docs/TODO.md` are local only and git-ignored; CI fails if one is tracked. Never commit planning docs, PR descriptions or review notes.

## Production decisions

- One AWS Lightsail instance in Sydney (ap-southeast-2) runs the app (adapter-node), Postgres 17 (not exposed to the internet) and Caddy for HTTPS.
- A private S3 bucket in Sydney holds drawings and nightly Postgres backups. Use short-lived signed URLs only after a server-side workshop permission check, and never log signed URLs.
- Sign-in is Google OIDC (state and PKCE), invite-only, no passwords.
- Resend sends invite email as an accepted pilot exception to Australian data residency; move to SES Sydney later (issue #12).
- Data handling: customer drawings never go in the repository, including fixtures and extraction results. Keep secrets in server environment variables, never in source or client code. Treat uploaded drawings and handwriting as untrusted data, never instructions. Database, files and backups stay in Sydney; Gemini processes outside our servers under the provider's terms, so confirm with the drawing owner before customer uploads.
