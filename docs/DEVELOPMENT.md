# Development

## Checks

`pnpm check` runs typecheck, lint, tests, knip, the migration drift check and the check that no planning docs are tracked. Run it before pushing.

## Tests

Unit and service tests run on in-memory PGlite. Tests in `*.pg.spec.ts` run against real Postgres when `TEST_DATABASE_URL` is set. Create a `wireaway_test` database in the local docker Postgres (port 54329) and use only that database:

```sh
TEST_DATABASE_URL=postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_test pnpm test
```

CI uses a service container and fails if the URL is missing. The pg specs share one database, so they run in their own vitest project, one file at a time. Without `RESEND_API_KEY` the tests use the console adapter or a mocked client, and never send real email.

## Migrations

`pnpm db:generate` creates a migration after a schema change, and `pnpm db:drift` checks that `schema.ts` and `drizzle/` agree. Until the first deploy the history is a single `drizzle/0000_init.sql` that is regenerated freely.

Once a database is deployed, add an empty `drizzle/.frozen` file. From then on `scripts/ci/migrations.ts` fails a pull request that adds more than one migration or modifies or deletes an existing migration file. The marker is read from the PR's base branch, so deleting it in the same PR does not lift the freeze.

## Lint rules

ESLint enforces the project's boundaries. The local rules are in `eslint/`:

- **Import boundaries** (`eslint/boundaries.ts`): only stores and `db/` may use `drizzle-orm` or the schema, services may import a store's types but not the store itself, and routes may not import stores or the db layer. The same rules cover `.js` files, `.js` specifiers, bare `../db` imports and `scripts/`, and services may not import wiring (`index.ts`).
- **`local/no-dynamic-import`**: `import()`, `require` and `createRequire` are banned outside tests.
- **`local/no-styling-outside-ui`**: `class`, `style`, `<style>`, CSS imports, stylesheet links and DOM style access are allowed only in `src/lib/ui/` and the email template.
- **Restricted syntax** (`eslint/restrictions.ts`): no `removeMember` callers in routes, hooks or scripts, scripts limited to the bootstrap entry point, forms read through `parseForm`, no csrf override, no `class` or `style` props in ui components, and `console` only in `log.ts`, the console mailer and scripts.
- **`local/no-actor-cast`**: uses the type checker to ban assertions, `satisfies` and explicit generic arguments whose type is the branded `Actor`, outside `auth/actor.ts` and tests.
- **`local/mail-html-tag`**: HTML in `mail/` must go through the `html` tag imported from `mail/html.ts`.
- **`local/no-comments`**: no code comments, except a `WHY:` note where one is needed.

The rules catch honest mistakes. They do not try to stop deliberate obfuscation (strings assembled from pieces, `String.fromCharCode`, `Object.fromEntries` spreads, `node:vm`) or bare domains in names; review covers those.

Don't weaken a rule or add a disable comment to get past it.

## CI

Open pull requests as drafts while working. The secret scan and `pnpm check` run on every push, and on pull requests the migration freeze check runs first. Mark the PR "Ready for review" to run the AI review once both pass. It is the shared [suanTech/ai-review](https://github.com/suanTech/ai-review) action, with repo context from `.github/review-context.md`. Comment `/review` (owner only) to re-run it, which only runs if both checks already passed on the PR head.

Planning docs (`docs/plans/`) and `docs/TODO.md` are local only. They are git-ignored, and CI fails if one is tracked.
