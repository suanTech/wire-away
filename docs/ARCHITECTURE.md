# Architecture

## Production

One AWS Lightsail instance in Sydney runs the app and Postgres 17 behind Caddy for HTTPS. A private S3 bucket in Sydney holds drawings and nightly Postgres backups. See [Infrastructure](INFRASTRUCTURE.md).

## Server code layout

Feature code in `src/lib/server/<feature>/` is split into a `store.ts` (Drizzle queries only) and a `service.ts` (the rules, given a store). `src/lib/server/db/` holds only the schema, client and test database. Each feature's `index.ts` wires a store, a service and its dependencies. Routes, hooks and other code call services.

Scripts may only import `zod`, Node built-ins and `src/lib/server/cli.ts`, which exposes `bootstrap` and nothing else.

## UI

All styling lives in `src/lib/ui/`: `tokens.css`, `Theme.svelte` and scoped-style components with variants as props. There is no Tailwind. The only exception is the email template, `src/lib/server/mail/invite-email.ts`, which needs inline CSS. The Members and account sheets are driven by the URL (`?sheet=account`, `?sheet=members`), so they work without JavaScript. Their forms post to actions on the root route.

## Workshop isolation

One workshop's data must never reach another. This is enforced in server-side queries plus same-job foreign keys. There is no Postgres row-level security for now.

## Sign-in

Google sign-in through [Better Auth](https://www.better-auth.com), invite-only, with revocable sessions stored in Postgres. Every page except `/sign-in` and `/api/auth/*` needs a signed-in user.

A Google account can only create a user when a pending invite exists for its verified email (matched case-insensitively). Signing in accepts every pending invite for that email and adds the matching workshop memberships.

**Linking rule.** A Google account (its `sub`) belongs to exactly one user, and a user has at most one Google account. A user row with no Google account yet (an older user, or one whose account was released) is bound on the first sign-in whose verified email matches. A different Google account arriving with an existing user's email is refused with the "no access" message and gets no session. The stored email is never synced from Google: if it changes, an approver invites the new address as a new user.

**Access checks.** Access is checked on every request. A signed-in user with no membership and no pending invite is redirected to `/sign-in` and all their sessions are deleted. Removing someone's last membership (by SQL for now) also deletes their sessions and Google account, which releases the `sub`. Re-inviting the same email reuses the old user row, so history stays attributed. The cost: a different Google account that also holds a verified copy of the old email (possible with Google Workspace conflicting accounts) could claim the old row after a re-invite. Going stricter is a one-line change (`disableImplicitLinking: true`), at the cost of older users without a Google account and email changes no longer working.

## Invites and members

- Approvers invite people from the Members sheet (avatar, then "Members in this workshop"). Inviting saves the invite and then emails a link to the sign-in page. The email carries no token.
- If the send fails the invite is kept, and submitting the form again re-sends it.
- Every member sees the member list. Only approvers see pending invites and the invite form.
- A person belongs to one workshop in v1. The sheet and the invite action refuse when someone is in several, and an address that belongs to another workshop cannot be invited.
- `invite(actor, …)` and `membersOf(actor)` take a branded `Actor` from `requireActor(locals)` and no workshop id. The role is read from `memberships` inside the invite transaction.
- There is no removal in the app. Removing someone needs SQL until v2.
- `pnpm workshop:bootstrap "<workshop name or id>" <email>` creates the workshop if needed and invites its first approver. It replaces a first-approver invite that is still pending, to fix a typo, and refuses once the workshop has an approver or an accepted approver invite.

## Email

A mailer port in `src/lib/server/mail/` has a console adapter and a Resend adapter. If `RESEND_API_KEY` is set, Resend is used and `MAIL_FROM` is required. Without a key, outside production, emails are printed to the console. In production a missing key makes sending fail and never falls back to the console. Setup is in [Infrastructure](INFRASTRUCTURE.md#email-setup-resend).
