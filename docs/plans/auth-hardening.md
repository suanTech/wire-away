# Auth hardening (PR #4 follow-up)

## Goal

Close the five adversarial-review findings on `feat/auth` and apply owner decisions A and B, so that access always depends on current membership or a pending invite, one Google `sub` belongs to exactly one user, stored emails are lower-case, and the import boundaries have no known bypasses.

## Owner decisions this plan applies

- **A.** No implicit linking of a new Google `sub` to a user that already has a Google account. If a different Google account arrives with an existing user's email, it is refused with the "no access" message. It never receives that user's row or a session.
- **B.** The stored email is never synced from Google. If the stored email has no membership and no pending invite left, the user is locked out (finding 1), and an approver re-invites the new address as a new user.

### Interpretation the builder must apply (flag to owner in the PR)

Setting `account.accountLinking.disableImplicitLinking: true` literally conflicts with two other requirements:

1. **Legacy users from before migration 0003** have a `users` row and memberships but no `accounts` row. With linking fully off, they can never bind a Google account. An invite for their email can't create a new row either, because `users_email_lower_key` blocks it. Finding 2's backfill would then serve no purpose.
2. **Decision B's re-invite path.** The person's Google `sub` stays bound to the old user, so signing in with the same Google account always lands on the old, locked-out row. The "new user" can never be created.

Resolution, which keeps "one sub = one user, never a second sub on a user":

- Leave Better Auth's implicit linking enabled, but add `databaseHooks.account.create.before`. It refuses (returns `false`) when the target user already has any `accounts` row. A refusal makes `linkAccount` return null, the callback fails with `unable_to_link_account`, and no session is created. Also set `accountLinking.trustedProviders: []`, keep `requireLocalEmailVerified: true` (the default), and leave `allowDifferentEmails` and `updateUserInfoOnLink` unset or false. This gives first-bind only: a user row with zero accounts may be bound once, by a Google account whose verified email matches it.
- `removeMember`, when it removes the user's **last** membership, revokes all of the user's sessions **and deletes their `accounts` rows**, which releases the `sub`. Two cases then work:
  - Re-invited with the same email: the same `sub` first-binds to the old row again, so history is kept.
  - Email changed (decision B): the released `sub` has no owner and no email match on the new address, so the new invite creates a new user.
- If the owner insists on a literal `disableImplicitLinking: true`, it is a one-line config change. The cost is that the legacy-user and decision-B cases stay broken. State this in the PR description.

## Invariants

1. An uninvited Google account never gets a `users` row, an `accounts` row or a session. "Uninvited" means its verified, lower-cased email has no pending invite and matches no user that has a membership.
2. A Google account whose email Google has not verified never gets a `users` row, an `accounts` row or a session.
3. On every non-auth request, a user with no membership and no pending invite for their stored email has no usable session. The request is redirected to `/sign-in`, and all of that user's sessions are deleted.
4. Removing a user's last membership deletes all of their sessions and `accounts` rows in the same transaction.
5. One Google `sub` maps to at most one user (`accounts_provider_id_account_id_key`). A user has at most one `accounts` row at any time. No sign-in attaches a second `sub` to a user that already has one.
6. A sign-in with a different `sub` but an existing user's email is refused with the "no access" message. It never returns that user's id, sets a session cookie, or creates an `accounts` row.
7. A sign-in never changes a stored `users.email` (no email sync).
8. `users.email` and `invites.email` are stored lower-case. The database enforces it with CHECK constraints `users_email_lowercase` and `invites_email_lowercase`.
9. After migrations, every user with a membership has `email_verified = true`.
10. Accepting invites is atomic and sees the committed user. Every pending invite for the user's email becomes a membership and is marked accepted, exactly once, even on a postgres-js pool with concurrent sign-ins.
11. Only stores and `src/lib/server/db/**` reach the driver or schema. Routes, hooks and services cannot bypass this through `.js` specifiers, bare relative `../db`, dynamic `import()`, `require`/`createRequire`, or `.js` files. Services cannot import wiring (`*/index.ts`).
12. Concurrency (round 2). The database, not application checks, enforces one account per user: `accounts_user_id_key` is a unique index on `accounts(user_id)`. A unique violation on link or create surfaces as `unable to link account` or `unable to create user`, both shown as "no access".
13. `removeMember` locks the user row (`FOR UPDATE`) first, so two concurrent removals of the last two memberships still release the sessions and the account.
14. A sign-in racing `removeMember` never leaves a session behind. After the session is created, `settleSession` takes a `FOR SHARE` lock on the user row and deletes the user's sessions if access is gone.
15. Session-bearing `/api/auth/*` requests other than sign-in and callback get the same access check as pages (401 and revoke).

## Acceptance tests

Every test must fail against the current branch, or against a deliberately broken build for the regression tests. Check each one by temporarily reverting the fix.

All tests below go in `src/lib/server/auth/auth.spec.ts` (PGlite) unless another file is named.

| Inv. | Test | Must fail when |
| ---- | ---- | -------------- |
| 1 | Existing test "rejects an uninvited Google account…" stays. | `mayCreateUser` returns true |
| 1 | New: an uninvited email that matches an existing user who has **no memberships**, with no `accounts` row, is refused, and no `accounts` row or session is created. | The session or link gate is skipped |
| 2 | Existing test "unverified" stays. New: an unverified email that matches an existing user gets no link and no session. | `trustedProviders` includes google |
| 3 | `guard.spec.ts`: signed-in user, and the new `deps.hasAccess(userId)` returns false. Expect a 303 to `/sign-in`, `deps.revokeSessions` called with the user id, `resolve` not called, and locals null. Also: `/sign-in` with a revoked user renders the page without a redirect loop. | The guard ignores access |
| 3 | `auth.spec.ts`: sign in, remove membership **without deleting sessions**, then call `auth.api.getSession` with the cookie from the sign-in followed by the guard's access check. Expect null or redirect, and a `sessions` count of 0. | The access check is missing |
| 3 | Rewrite "refuses a session to a removed user": remove access with `removeMember` (not a hand delete of sessions). Assert the old session is gone and a fresh sign-in is refused. | The test still deletes sessions by hand (keep a grep lint, see below) |
| 4 | `invites/service.spec.ts`: `removeMember` on the last membership leaves 0 sessions and 0 accounts for that user. Removing a non-last membership keeps both. | Revoke is missing, or it revokes too eagerly |
| 5 | A user bound to sub A: sign in with sub B and the same email. Refused, `accounts` count stays 1, the session count is unchanged. | The `account.create.before` hook is missing |
| 5 | A legacy user (no `accounts` row, `email_verified = true`, has a membership): sign in with sub A. Bound, and a session is created. Then sub B with the same email is refused. | First-bind is broken, or a second bind is allowed |
| 6 | Same as the sub-B case. Also assert that `result.data` is null, `result.error` is `unable to link account`, and `/sign-in?error=unable_to_link_account` and `?error=account_not_linked` both show `no-access` (`sign-in/page.server.spec.ts`). | The error codes are not in `refusedCodes` |
| 7 | Bound user signs in with the same sub and a new email (`changed@example.com`). Stored email unchanged. With a membership: allowed. After `removeMember`: refused. After an invite to `changed@example.com`: a **new** user row is created with the released sub, and the old row keeps the old email. | Email sync is on, or the sub is not released |
| 8 | `db.spec.ts`: inserting `Mixed@Example.com` into `users` throws on the CHECK. Migration test: seed a mixed-case user on a DB migrated to 0004, apply the rest, and expect lower-case. | The CHECK or the backfill is missing |
| 9 | Migration test: seed a user with a membership and `email_verified = false` at 0004, migrate. Expect true. A user without memberships stays false. | The backfill is missing |
| 10 | New `src/lib/server/auth/auth.pg.spec.ts`, real Postgres (see Steps). Covers new invited user sign-in end to end (`handleOAuthUserInfo`): membership exists and invite accepted when the call returns. Two concurrent sign-ins for the same invited email produce one user, one membership and one accepted invite. Runs `describe.skipIf(!TEST_DATABASE_URL)`. | Accept runs on a connection that can't see the user |
| 5/12 | `auth.pg.spec.ts` (real Postgres): a legacy user signing in with 6 different subs at once ends with 1 account and 1 session. A new invited email with 2 subs at once ends with 1 account and 1 user. | The unique index `accounts_user_id_key` is missing |
| 4/13 | `auth.pg.spec.ts`: two parallel `removeMember` calls for the last two memberships leave 0 sessions and 0 accounts. | The user-row lock is missing |
| 14 | `auth.pg.spec.ts`: 100 loops of sign-in racing `removeMember` leave 0 sessions. | `settleSession` is not called in `session.create.after` |
| 15 | `guard.spec.ts`: a signed-in user without access gets 401 and a revoke on `/api/auth/get-session`. Sign-in and callback paths skip the check. | The guard skips auth paths |
| all | `sign-in.cases.ts` holds the sign-in tests once. `auth.spec.ts` runs them on PGlite with `transaction: false` and `auth.pg.spec.ts` runs them on real Postgres with `transaction: true`, as in production. | |
| 11 | `eslint/boundaries.spec.ts` fixtures listed under Lint. | The boundary gap is still open |

Migration tests need a helper in `test-db.ts`: `openTestDb({ upTo: '0004_pending_invites_unique' })` migrates to a tag, then `migrateRest()`. Implement it by copying `drizzle/` with a truncated `_journal.json` into a temp dir. Keep the helper in `db/` so the boundaries hold.

## Files to touch

- `src/lib/server/auth/auth.ts`:
  - `account.accountLinking` config.
  - `databaseHooks.account.create.before` calling `invites.mayBindAccount(userId)`.
  - Remove `user.create.after`, so the accept runs only in `session.create.after` (see step 4).
- `src/lib/server/auth/guard.ts`: `GuardDeps` gains `hasAccess(userId)` and `revokeSessions(userId)`. After `getSession`, if `found` but `!hasAccess`, revoke, clear locals, and redirect to `/sign-in` (no redirect when already on `/sign-in`).
- `src/lib/server/auth/index.ts`: wire `hasAccess`/`revokeSessions` to the invite service.
- `src/lib/server/invites/service.ts`:
  - Rename `mayHoldSession` to `hasAccess` (keep one function for both the hook and the guard).
  - Add `mayBindAccount`, `removeMember(workshopId, userId)` and `revokeSessions(userId)`.
  - `normalizeEmail` stays for invite input only, because the CHECK now guarantees `users.email` is lower-case.
- `src/lib/server/invites/store.ts`: `countAccounts`, `deleteMembership`, `deleteSessions`, `deleteAccounts`, and a transactional `removeMemberAndMaybeRevoke`. `isMemberByEmail` can drop `lower()`. Consider renaming the feature to `access/` later; out of scope here.
- `src/lib/server/db/schema.ts`: `check('users_email_lowercase', sql\`${t.email} = lower(${t.email})\`)`. Keep `users_email_lower_key`.
- `drizzle/0005_auth_backfill.sql` (generate with `pnpm db:generate`, then append data SQL before the CHECK):
  1. `UPDATE users SET email = lower(email) WHERE email <> lower(email);` This fails on the unique index if two rows differ only by case. That is intended: stop and resolve by hand, and document the failure in Risks.
  2. `UPDATE users SET email_verified = true WHERE id IN (SELECT user_id FROM memberships);`
  3. `ALTER TABLE users ADD CONSTRAINT users_email_lowercase CHECK (...)`.
  - Don't edit 0003. `pnpm db:drift` must stay clean.
- `src/routes/sign-in/+page.server.ts`: add `unable_to_link_account` and `account_not_linked` to `refusedCodes`. Add tests in `page.server.spec.ts`.
- `scripts/member-remove.ts` plus `pnpm member:remove <workshop> <email>` in `package.json` and the README. There is no admin UI, so `removeMember` needs a caller, and knip will flag an unused export without one.
- Tests: `auth.spec.ts`, `guard.spec.ts`, `invites/service.spec.ts`, `db/db.spec.ts`, new `auth/auth.pg.spec.ts`, `eslint/boundaries.spec.ts`.
- `src/lib/server/db/test-db.ts`: `openPgTestDb(url)` (real Postgres, migrate, truncate; refuses unless the URL's port is 54329 or the host is `postgres` in CI, never 5432), and the `upTo` migration helper.
- `eslint/boundaries.ts`, `eslint.config.js`, possibly `eslint/rules/no-dynamic-import.ts` (see Lint).
- `.github/workflows/ci.yml`: add a `postgres:17` service to the `check` job with `TEST_DATABASE_URL`.
- `README.md`: Sign-in section (linking rule, removal revokes and releases the Google account, no email sync, `member:remove`), Server code layout (new lint rules).

## Steps (execution order)

1. **Migration and schema (findings 2, 3).** Add the schema CHECK, generate 0005, append the backfill, and add the migration helper and tests for invariants 8 and 9. Run `pnpm db:up && pnpm db:migrate` against port 54329 and `pnpm db:drift`.
2. **Service and store.** Add `hasAccess`, `mayBindAccount`, `revokeSessions` and `removeMember`. `removeMember` runs in one store transaction: delete the membership; if `countMemberships` is now 0, delete sessions and accounts. Then add the `member:remove` script and the service tests.
3. **Guard (finding 1).** Wire the deps, add the guard tests, and fix the masked test in `auth.spec.ts`.
4. **Linking (decision A) and transactions (finding 4).**
   - Configure `accountLinking` and add the `account.create.before` hook.
   - Verified in source (1.7.30): `drizzleAdapter` defaults `transaction` to **false** (`config.transaction ?? false`). So `createUser` and `createAccount` are not atomic today. Separately, `create.after` hooks are queued with `queueAfterTransactionHook`, which runs them immediately when no transaction is active, or after commit when one is.
   - The reported race therefore may not reproduce as described. Write `auth.pg.spec.ts` first and run it against docker Postgres to confirm.
   - Then set `drizzleAdapter(db, { provider: 'pg', transaction: true, ... })` so the user and account are created atomically. Drop `user.create.after` and keep the accept only in `session.create.after`, which runs after the user transaction has committed. `acceptOnSignIn` keeps its own root-db transaction; it runs after commit, so this is safe.
   - The before hooks (`mayCreateUser`, `mayBindAccount`, `hasAccess`) read via the root pool. With `transaction: true`, `user.create.before` reads only invites (committed). `account.create.before` for a first bind runs outside any user-create transaction. `session.create.before` runs after commit. Assert all of this in the pg test.
5. **Sign-in error codes.** Update `refusedCodes` and its tests.
6. **Lint (finding 5).** See below. Add fixtures and run `pnpm lint` on the whole repo; fix any newly flagged code.
7. **CI.** Add the postgres service and env var. Make `auth.pg.spec.ts` **fail** (not skip) when `CI=true` and `TEST_DATABASE_URL` is unset, so CI can't silently skip it.
8. **README.** Then run `pnpm check`.

## Lint changes (finding 5) and fixtures

In `eslint/boundaries.ts`:

- Store patterns: `['**/store', '**/store.ts', '**/store.js']`. dbLayer: `['**/db', '**/db/*', '$lib/server/db', '$lib/server/db/*', '#lib/server/db', '#lib/server/db/*']`, which covers bare `../db`. Allowed exceptions use `!**/db/client.{ts,js}`-style negations for both extensions.
- Driver list: add `pg`, `pg/*`, `drizzle-kit`, `drizzle-kit/*`, `postgres-js`, `@neondatabase/*`, `pg-*`. Allow `drizzle-kit` only in `drizzle.config.ts`.
- Services: add a ban on `**/*/index`, `**/*/index.ts`, `**/*/index.js` and `#lib/server/*` bare directory imports, with the message "Services take dependencies as arguments; don't import wiring."
- File globs: `src/**/*.{ts,js,svelte}`, `scripts/**/*.{ts,js,mjs,cjs}`. Remove the `scripts/*` ignore in `eslint.config.js`. If `scripts/test-extraction.mjs` can't meet the full rules, lint it with the boundaries only (move it to `prototype/` or give it its own config block); it must not stay unlinted.
- Dynamic import and `require`: `no-restricted-imports` doesn't see `import()`. Add a local rule `local/no-dynamic-import` that flags `ImportExpression`, `require(...)`, `createRequire` imports from `module`/`node:module`, and `import.meta.resolve`. Use a separate rule rather than `no-restricted-syntax`, because later blocks in `eslint.config.js` replace `no-restricted-syntax` wholesale, which would silently drop the `process.env` ban. Apply it to non-test `src/**` and `scripts/**`. Test files keep `vi.resetModules` + `import()` (see `auth/index.spec.ts`).

Fixtures in `eslint/boundaries.spec.ts`:

- Blocked:
  - service importing `./store.js`
  - route importing `#lib/server/invites/store.js`
  - service importing `../db` and `../db/schema.js`
  - route importing `$lib/server/db/index.js`
  - service importing `pg` and `drizzle-kit`
  - service importing `#lib/server/auth/index.ts` and `../workshops/index.ts`
  - `src/routes/+page.server.js` importing `drizzle-orm`
  - `scripts/foo.mjs` importing `#lib/server/db/schema.ts`
  - `scripts/sub/x.ts` importing `drizzle-orm`
  - `src/lib/server/invites/service.ts` with `await import('./store.ts')`
  - a route with `createRequire(import.meta.url)('drizzle-orm')`
  - a route with `require('postgres')`
- Allowed:
  - `import type { InviteStore } from './store.js'` in a service
  - `drizzle.config.ts` importing `drizzle-kit`
  - a spec file with `await import('./index.ts')`

The spec's flat config must include `**/*.{js,mjs}` files and register the new local rule.

## Lint candidates (new conventions)

- **Ban hand-deleting sessions in tests.** A `no-restricted-syntax` rule on `*.spec.ts` that flags `db.delete(s.sessions)` / `.delete(sessions)`, so tests revoke through `removeMember`/`revokeSessions`. This prevents a repeat of the masked test.
- **Ban `transaction: false` and require `transaction: true`** in `drizzleAdapter(...)` calls (selector on `CallExpression[callee.name='drizzleAdapter']`).
- **Ban `accountLinking.allowDifferentEmails`, `updateUserInfoOnLink`, `trustedProviders` with entries, and `overrideUserInfoOnSignIn`** in `auth.ts` (property selectors). These would break invariants 5 to 7.
- **Ban raw `lower(` on `users.email` in stores**, now that the CHECK guarantees lower-case. Optional and low value.
- **Real-Postgres specs.** Names matching `*.pg.spec.ts` must use `skipIf(!TEST_DATABASE_URL)` and the CI guard. Enforcing this may be easier as a vitest setup check than as a lint rule.

## Risks

- **Not verified (out of turns):**
  - Whether finding 4 reproduces on postgres-js with the current `transaction: false` default. The source reading suggests the after-hook sees committed rows, but the real risk is non-atomic user+account creation.
  - Whether `account.create.before` returning `false` yields `unable to link account` without side effects in 1.7.30 (`createWithHooks` returns null, so `linkAccount` returns null; this looks right from source).
  - Whether `auth.api.getSession` itself runs any hook that already enforces access.
  - Whether CI's `check` job can reach a service container at host `localhost:5432` inside the runner. GitHub service ports map to the runner, and port 5432 there is the CI container, not the developer's machine. Locally only 54329 is used, and `openPgTestDb` must refuse port 5432 unless `CI=true`.
- **Interpretation of decision A** (first-bind plus release on removal) differs from the literal `disableImplicitLinking: true`. The owner must confirm it in the PR.
- **Releasing the sub on removal** lets a *different* Google account that also has a Google-verified copy of the old email claim the old row after a re-invite. Google rarely allows two accounts to share a verified email, but Workspace "conflicting accounts" can. Accepted, and documented in the README.
- **Migration 0005 lower-casing** fails if two users differ only by case. `users_email_lower_key` already forbids that, so it should be impossible. If it happens, the migration aborts and nothing changes.
- **Per-request cost.** The guard adds one or two queries on every request. Use a single `EXISTS ... OR EXISTS ...` query in the store.
- **Revoking inside the guard** deletes sessions on a GET. That is acceptable, because the user has no access anyway.
- **Turning on adapter transactions** changes Better Auth write behaviour globally. Run the whole auth suite on both PGlite and Postgres.
- **knip** will flag `removeMember` unless the `member:remove` script uses it.

## How to verify

1. `pnpm db:up` (port 54329 only, never 5432), then `pnpm db:migrate` on a database first seeded at 0004 with a mixed-case user who has a membership and `email_verified = false`. Check the rows afterwards with `psql -p 54329`.
2. `TEST_DATABASE_URL=postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_test pnpm test`. Create `wireaway_test` first; never run against the dev database. Then run without the variable and confirm the pg spec skips locally.
3. Revert each fix in turn and confirm its acceptance test fails.
4. `pnpm check` (typecheck, lint, test, knip, db:drift) passes. CI is green, with the pg spec run (not skipped) visible in the log.
5. Manual: sign in, run `pnpm member:remove`, then refresh. Expect a redirect to `/sign-in`, no rows in `sessions` for that user, and Google sign-in showing "no access" until re-invited.
