# Member management v1 (replaces the CLI scripts)

This is a **stacked PR on `feat/auth`** (PR #4, not merged yet). Every invariant in `docs/plans/auth-hardening.md` still applies. It is one PR, with no migration.

## 1. Goal

- **People sheet**, as in the prototype. It opens from the account menu (the avatar in a new top bar).
  - Every member sees the member list. Only approvers see pending invites and the **invite form inside the sheet** (email and role).
  - Inviting saves the invite, then emails the invitee a sign-in link. If the send fails, the sheet says so and the invite is kept. Submitting again is the retry.
  - There is no remove UI.
  - The sheet and the form work without JavaScript.
- **`pnpm workshop:bootstrap <workshop> <email>`** creates the workshop if needed, invites the first approver and emails them. It can replace a first-approver invite that is still pending, and it refuses once an approver invite has been accepted.
- **Mailer port** in `src/lib/server/mail/`, with a console adapter (dev and tests) and a Resend adapter (`resend` npm package).
- **UI layer** in `src/lib/ui/`:
  - `tokens.css`, taken from the prototype's custom properties
  - scoped-style components, with variants as props
  - no Tailwind
  - a lint rule that bans styling anywhere else
- **Sign-in page** restyled to match the prototype, using the UI components.
- **Delete** `scripts/invite.ts`, `scripts/workshop-create.ts` and `scripts/member-remove.ts`, along with their `package.json` scripts and docs.
- **New `docs/TODO.md`** with two items: "Audit trail: who invited/removed whom and when" and "Move email to SES Sydney for data residency".

Out of v1: cancelling invites, re-send (beyond resubmitting), rate limiting, `last_sent_at`, workshop routing or a switcher, SES, any change to `removeMember`, the appearance toggle and other account-menu items.

## 2. Decisions

Rows marked **differs from design** don't match `prototype/app/app.js`, `prototype/app/style.css` or `docs/MVP.md`.

| # | Decision | Recommendation | Alternatives | Why |
| - | -------- | -------------- | ------------ | --- |
| D1 | Which workshop the actor acts on | The service resolves it from the actor's memberships:<br>- **Exactly one:** use it.<br>- **None:** the sheet says "You're not in a workshop yet".<br>- **More than one:** **refuse** with "You belong to more than one workshop, which isn't supported yet". The invite action returns 409.<br>`invite` and `bootstrap` refuse an email that is a member of, or has a pending invite to, **another** workshop. | Pick the first membership: hides one workshop silently. Without the invite-time check, refusing would let another workshop's approver lock a user out. | Fails closed. It matches the single-company pilot and the prototype's one `company` per user. |
| D2 | Removing members | **No UI in v1.** `removeMember` and `removeMemberByEmail` stay as they are, with no caller. Lint bans referencing them from routes, hooks and scripts. Nothing in v1 removes a membership or changes a role, so "at least one approver" holds by construction. **Differs from design:** MVP says approvers can "invite or remove people". | Keep `member:remove`: the owner asked for it to be deleted. | Owner's scope. Removal needs SQL until v2. |
| D3 | Where authorisation is enforced | **Service level.** `invite(actor, { email, role })` and `membersOf(actor)` take a branded `Actor` (`src/lib/server/auth/actor.ts`, `requireActor(locals)`) and **no workshop id**. The role is read from `memberships` inside the invite transaction. `bootstrapApprover` has no actor, and lint allows it only in `scripts/workshop-bootstrap.ts`. | Route-level checks: each route can forget them. | Routes can't forget the check, or point at another workshop. |
| D4 | Forms, CSRF and other security defaults | SvelteKit form actions, progressively enhanced with `use:enhance`. A `parseForm(request, schema)` helper runs Zod: email trimmed, at most 254 characters and a valid `z.email()`; role from the enum. Failures return `fail(400, { errors, values })` before any service call. A typed `MemberError` maps to 403, 409, 404 or 409. Other errors are a 500 without their message. Keep SvelteKit's Origin check, with lint banning a `csrf` override. Mutations happen only in POST actions. | Superforms, JSON endpoints, custom CSRF tokens. | Uses the existing stack. |
| D5 | Invite email | After the invite commits, send an email naming the inviter and the workshop. It has a button and a link to exactly `<BETTER_AUTH_URL>/sign-in`, and the line "Sign in with Google using <address>". **No token or query string.** **Differs from design:** MVP says "email notifications come later". This is an invite, but it is the first email the product sends. | Show a link-copy message only: overruled by the owner. A token link: a second way in. | Matches the prototype's "Use the Google account your invite was sent to". |
| D6 | Send failure and retry | **Save first, then send.** The result is `{ invite, created, email: 'sent' \| 'failed' }`. On failure the sheet says "Invite saved, but the email didn't send. Submit again to retry." **Resubmitting** a pending email in the same workshop re-sends to the existing row, with no new row, and says "<email> was already invited. The email was sent again". A different role refuses ("already invited as reviewer"). | Send inside the transaction. An outbox table: later. | Owner requirement. The retry needs no extra UI. |
| D7 | Bootstrap | `pnpm workshop:bootstrap <name\|id> <email>`.<br>**Resolving the workshop:** a uuid must exist. A new name creates the workshop, and a duplicate name refuses.<br>**`bootstrapApprover`**, in one transaction:<br>1. Lock the workshop row (`FOR NO KEY UPDATE`).<br>2. Delete pending **approver** invites. This waits on any concurrent `acceptOnSignIn`.<br>3. Then refuse and roll back if there is an approver membership, an **accepted** approver invite, or the email belongs to another workshop.<br>4. Insert the invite and commit.<br>5. Then send the email. On failure it prints "invite saved, email failed; rerun to retry" and exits 1. | Refuse whenever a pending approver invite exists. Check before deleting: races a first approver signing in. | Never adds or swaps an approver once one exists. Typos are fixable without SQL. |
| D8 | Server code layout | Extend `src/lib/server/invites/`: `createInviteService(store, { mailer, signInUrl, log })` gains `invite`, `membersOf`, `currentWorkshop` and `bootstrapApprover`. Add `invites/index.ts` wiring.<br>`src/lib/server/mail/` holds:<br>- `port.ts`<br>- `invite-email.ts`<br>- `console.ts`<br>- `resend.ts`: the only importer of `resend`<br>- `factory.ts`: no `$app` imports, so scripts can use it<br>- `index.ts`<br>Plus `src/lib/server/log.ts` and `src/lib/server/forms.ts`. | A separate `members/` feature. | One send path for the app and the CLI. |
| D9 | Mail adapter choice and env | `RESEND_API_KEY` and `MAIL_FROM` go in `src/env.ts` as `optional`. When sending: if the key is set, use Resend, which requires `MAIL_FROM`. If it is unset and not in production, use the console adapter. If it is unset in production, the send fails with "RESEND_API_KEY is not set", and never falls back to console. | A separate `MAIL_TRANSPORT` variable. | Two variables, as the owner specified. Production fails loudly. |
| D10 | Resend adapter behaviour | `emails.send({ from, to: [to], subject, text, html })`, with no `cc`, `bcc` or `replyTo`. The SDK **returns** `{ data, error }` instead of throwing on API errors, so a non-null `error` becomes `MailError(error.name)`. Network exceptions also become `MailError(name)`. The client is injectable. | Trust that the SDK throws. | Otherwise a failed email counts as "sent". |
| D11 | Who sees what in the People sheet | Every member sees the prototype's explanatory line and member rows (avatar initials, name, email, role pill). **Only approvers** see the pending invites (email, role, invited date) and the invite form. A reviewer posting to the invite action gets 403. **Differs from design:** the prototype's People sheet shows no pending invites, and its "Invite someone" is a placeholder button. | Hide pending invites. | Approvers need to see who hasn't joined. |
| D12 | People as a sheet (owner decision; **follows the design**) | **The sheet is state in the URL**, so it works without JS:<br>- A top bar (Logo and an Avatar link to `?sheet=account`) is in the root `+layout.svelte`.<br>- `?sheet=account` shows the account sheet: email and role, a "People in this workshop (N)" row linking to `?sheet=people`, and Sign out.<br>- `?sheet=people` shows the People sheet.<br>- The layout renders `<Sheet>` from `page.url.searchParams`, and its close control is a link to the same URL without `sheet`.<br>- **Actions live on the root route**: `src/routes/+page.server.ts` already has `signOut`, and gains `invite`. The invite form posts to `/?sheet=people&/invite`. SvelteKit takes the action from the `/`-prefixed key, so after a no-JS POST the page re-renders with the sheet open, and the sheet reads the result from `page.form` (`$app/state`).<br>- With JS, `use:enhance` keeps the user in place and `invalidateAll` refreshes the list.<br>- The root `+layout.server.ts` loads `membersOf(actor)` only when `sheet` is `account` or `people`.<br>- The sheet uses `<dialog open>` with `aria-labelledby` and a scrim link. Escape closes it and focus moves to the heading on open, both with JS only. | A `/people` route with actions: it needs its own `+page.svelte` to show results without JS, so it becomes a page again. `popover` or `<dialog>.showModal()`: these need JS or close on the reload after POST, which loses the result. Actions in a layout: SvelteKit doesn't support them. | Matches the prototype, needs no JS, and adds no new routes. |
| D13 | Sign-in page | Restyle it with UI components to match the prototype's `renderSignin`: the Logo, "Sign in to your workshop", "Use the Google account your invite was sent to.", a "Continue with Google" button (`variant="google"`, with the Google "G" SVG), and the fine print "Invite-only. No passwords, and no company data is shown until your invite matches." **Differs from design:**<br>(a) The no-access notice doesn't name the refused address. It reads "**No access yet.** That Google account isn't invited to a workshop. Ask your admin to invite this address, or sign in with your work account." A refused sign-in has no session, and putting the address in the redirect leaks it.<br>(b) The prototype-only links "← Back to wireaway" (there is no landing page in the app) and "Preview 'no access'" are dropped.<br>(c) "Sign-in did not finish. Please try again." is kept for non-refusal errors (the prototype has no such state). | Pass the email back in the query: it leaks into logs and history. | Privacy, and the app has no landing page. |
| D14 | Email content safety | A plain-text part plus an HTML part, with an escaping `html` tagged template. The only `href` is `signInUrl`. The subject has CR, LF and control characters stripped and is capped at 150 characters. The sender is only `MAIL_FROM`, and `to` is only the stored row's email. The email HTML is server-side, not Svelte, so it lives in `mail/` and keeps inline email CSS. The styling lint applies to `src/**` Svelte, TS and CSS imports, and has an explicit exception for `src/lib/server/mail/invite-email.ts` (email clients need inline styles). | Escape by hand at each call site. | Names are user-controlled. |
| D15 | Logging | `src/lib/server/log.ts` is the only app file allowed `console`. It logs exactly `{ event: 'invite_email_failed', inviteId, workshopId, errorName }`. | Log the raw error. | No address, body, message or key in logs. |
| D16 | Email provider | **Resend, approved by the owner for the pilot.** **Differs from design** (MVP: data hosted in Australia), as an accepted exception. `docs/TODO.md` gets "Move email to SES Sydney for data residency". The port keeps it swappable. | SES Sydney now. | Owner decision. |
| D17 | Audit trail | Not built. `docs/TODO.md` gets "Audit trail: who invited/removed whom and when". | A `member_events` table. | v1 scope. |
| D18 | UI layer | **`src/lib/ui/tokens.css`:**<br>- the `:root` custom properties from `prototype/app/style.css` (lines 1 to 29): colours, shadow, ease and fonts, plus `--top` and `--safe-b`<br>- the dark-mode blocks (`prefers-color-scheme` and `[data-theme="dark"]`)<br>It is imported **once**, by `src/lib/ui/Theme.svelte`. That component also sets the base `:global(html, body)` rules: font, `--paper` background and `--ink` colour. The root layout renders `<Theme>`, so the layout itself has no CSS import and the lint has no exception.<br>**Components**, each with scoped `<style>` and variants as props (no `class` prop):<br>- `Theme`<br>- `TopBar`<br>- `Logo` (the `wa-logo`/`wa-mark` SVG from `prototype/app/body.html`)<br>- `Button` (`variant`: `primary` / `ghost` / `text` / `google`; `size`; `block`; `type`; `href` renders an `<a>`)<br>- `Field` (a label and input: `name`, `type`, `value`, `error`, `autocomplete`)<br>- `Select` (role)<br>- `Sheet` (`kicker`, `title`, `closeHref`, children, `footer` snippet)<br>- `Stack` and `Row` (`gap`: `xs` / `s` / `m` / `l`; `align`; `justify`; `wrap`)<br>- `Heading` (`level`, `size`)<br>- `Text` (`tone`: `default` / `muted` / `need`; `size`; `mono`)<br>- `Notice` (`tone`: `need` / `info`; `role="alert"` for `need`)<br>- `Pill` (`tone`: `need` / `done` / `quiet` / `wait`)<br>- `Avatar` (`initials`, `href?`, `label`)<br>- `MenuItem` (`href`, `count?`)<br>- `MemberRow` (`name`, `email`, `role`)<br>- `SignInCard` (the centred card layout)<br>Values come from the prototype's `.btn`, `.pill`, `.sheet`, `.sh-*`, `.mem`, `.inp`, `.frm`, `.menu-list`, `.signin*`, `.noaccess` and `.avatar` rules. Sizes only use tokens or fixed values from those rules. | Tailwind: banned by the owner. A global stylesheet with classes: no lint can keep it contained. A `class` pass-through prop: brings ad-hoc styling back. | One place for visual decisions, so the lint can enforce it. |
| D19 | Fonts | Self-host IBM Plex Sans (400, 500, 600), Sans Condensed (500, 600) and Mono (400, 500, 600) with `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-sans-condensed` and `@fontsource/ibm-plex-mono`, imported in `Theme.svelte`. **Differs from design:** the prototype loads them from Google Fonts. | Google Fonts: a third-party request on every page, including sign-in, and it complicates a later CSP. System fonts only: off-brand titles. | Privacy, and no external calls. |
| D20 | Styling lint | New local rule `local/no-styling-outside-ui` on `src/**/*.{svelte,ts,js}`, excluding `src/lib/ui/**` and `src/lib/server/mail/invite-email.ts`. It flags:<br>- `class=` attributes and `class:` directives<br>- `style=` attributes and `style:` directives<br>- `<style>` blocks<br>- `import`s of `.css`, `.scss`, `.sass`, `.less`, `.pcss` or `?inline` CSS, including `@fontsource/*`<br>- `<link rel="stylesheet">`<br>- `.style` and `.className` / `.classList` member access in scripts<br>- spread attributes (`{...props}`) on plain HTML elements, which could smuggle `class` or `style`<br>Fixtures go in `eslint/rules/no-styling-outside-ui.spec.ts`. | Only `no-restricted-syntax` selectors: later config blocks replace `no-restricted-syntax` wholesale (the auth-hardening lesson). Stylelint: a new tool, and it can't see Svelte attributes. | Turns the "styling lives in `ui/`" convention into a rule. |
| D21 | Stacked PR | Branch from `feat/auth`, with the PR base set to `feat/auth`. After #4 merges, rebase onto `main` (`git rebase --onto main <old feat/auth tip>` if #4 is squash-merged) and retarget the base. | Wait for #4. | The owner wants it now. |

## 3. Invariants

1. **Only an approver can invite**, and only to their own workshop. The role is read from `memberships` in the invite transaction.
2. **No acting outside your workshop.** The service resolves the workshop from the actor, and routes never pass a workshop id. `membersOf` returns only that workshop's rows.
3. **One workshop per user in v1.** The People sheet and the invite action refuse when the actor has more than one membership. `invite` and `bootstrapApprover` refuse an email tied to another workshop.
4. **At least one approver.** No v1 code path removes a membership or changes a role. `removeMember` and `removeMemberByEmail` have no callers outside `invites/` and tests.
5. **Bootstrap is no backdoor.** It refuses with an approver membership or an accepted approver invite, and only replaces a pending approver invite. A first approver signing in at the same time never ends with both an approver and a new invite.
6. **The actor comes from the session** (a branded `Actor`).
7. **Validated input only.** Zod runs before any service call. Mutations happen only in POST actions behind SvelteKit's Origin check.
8. **No CLI membership changes** other than `workshop:bootstrap`.
9. **Pending invites and the invite form** are rendered only for approvers.
10. **An email goes only to the invited address:** one recipient, the stored lower-cased row email, and no cc, bcc or replyTo.
11. **A failed send never rolls back or duplicates the invite.** The row is committed before the send, and resubmitting reuses it.
12. **No secrets or tokens in emails or logs.** Links are exactly `<BETTER_AUTH_URL>/sign-in`.
13. **Names are escaped** in the HTML part, there is always a text part, and the sender is always `MAIL_FROM`.
14. **Production never uses the console adapter.**
15. **Styling lives only in `src/lib/ui/`.** Outside it (and the email template), no file has `class`, `style`, `<style>`, styling directives, CSS imports, stylesheet links, or DOM style or class access.
16. **`tokens.css` is loaded once**, by `Theme.svelte`, which the root layout renders.
17. **The People sheet works without JavaScript.** It opens and closes with plain links. The invite form is a plain `POST` and its result, success or error, renders inside the open sheet.

## 4. Acceptance tests

Each test must fail against a deliberately broken build. Revert each guard in turn and confirm its test goes red.

- **Where the tests go:**
  - Service tests: `invites/service.spec.ts` (PGlite), with a recording `Mailer` double and a `log` spy.
  - Concurrency: `invites/bootstrap.pg.spec.ts` (real Postgres; it must run in CI).
  - Mail tests: `mail/*.spec.ts`.
  - Route and UI render tests: `render` from `svelte/server` in the node project. These are plain `*.spec.ts` files, so no browser project is needed.
- **Nothing is sent for real:** the Resend tests use a fake client.

| Inv. | Test | Must fail when |
| ---- | ---- | -------------- |
| 1 | A reviewer's `invite` gives `forbidden`, with no row and no mail. An approver's creates a row and mails once. | The role check is removed, or reads `locals` |
| 1 | `src/routes/page.server.spec.ts`: the `invite` action as a reviewer returns 403, and the service is never asked to insert. | The error mapping is wrong |
| 2 | Approver of A, with B seeded: `membersOf` returns only A's rows, and `invite` creates its row in A. `expectTypeOf`: the invite input has no `workshopId`. | A query is unscoped, or a workshop can be passed |
| 3 | A user with two memberships: `currentWorkshop`, `membersOf` and `invite` give `many_workshops`, and the action returns 409. | The resolver picks one |
| 3 | Inviting an email that is a member of, or has a pending invite to, B gives `conflict`, with no row and no mail. The same holds for `bootstrapApprover`. | The cross-workshop check is missing |
| 4 | Lint fixtures: a route, a hook or a script referencing `removeMember` or `removeMemberByEmail` is flagged. `invites/service.spec.ts` is allowed. | The rule is missing |
| 5 | Bootstrap refuses with an approver membership, and refuses with an accepted approver invite whose user no longer has a membership. Nothing is inserted or mailed in either case. | Either check is dropped |
| 5 | With a pending approver invite to `typo@x`, bootstrapping `right@x` replaces it and mails only `right@x`. Reviewer invites are kept. | Replace is missing, or deletes too much |
| 5 | `bootstrap.pg.spec.ts`: 30 loops of `acceptOnSignIn` racing a replacing bootstrap end in exactly one valid state (approver, bootstrap refused, no new invite; or no membership, only the new invite). Two concurrent bootstraps leave 1 pending approver invite. | The check runs before the delete, or the lock is missing |
| 5 | Workshop resolution: an unknown name creates the workshop, a duplicate name refuses, and a missing uuid refuses. | The resolution is wrong |
| 6 | `expectTypeOf`: `{ userId: string }` is not assignable to `Actor`. The action uses `locals.user.id` even when the form posts `actorId`. | `Actor` is a plain object, or the actor comes from the form |
| 7 | A bad email, an email over 254 characters, or the role `admin` gives `fail(400)` with field errors, and the service isn't called. A plain `Error` gives a 500 without its message. | Zod parsing is skipped, or errors leak |
| 8 | Lint fixture: `scripts/x.ts` calling `invites.invite` is flagged. `scripts/workshop-bootstrap.ts` calling `bootstrapApprover` is allowed. | The rule is missing |
| 9 | `membersOf` as a reviewer gives `pending: []`. Rendering the People sheet with reviewer data has no pending section and no `<form>` with action `/?sheet=people&/invite`. With approver data it has both. | Pending invites or the form leak to reviewers |
| 10 | `' Mixed@Example.com '` makes the mailer receive exactly one message with `to === 'mixed@example.com'`. The Resend fake gets `to: ['mixed@example.com']`, with no `cc`, `bcc` or `replyTo` keys. | The raw input is used, or extra recipients are added |
| 11 | When the mailer throws, `invite` returns `{ email: 'failed' }`, with 1 pending row. Resubmitting gives `{ created: false, email: 'sent' }`, still 1 row, and 2 mailer calls in total. A different role gives `conflict`. | The send is inside the transaction, failure rolls back, or resubmitting duplicates the row |
| 11 | `bootstrap.pg.spec.ts`: a mailer double that reads `invites` over a separate connection during `send` sees the row. | The send happens before the commit |
| 12 | The `inviteEmail` output contains `signInUrl` exactly, its only `href` is `signInUrl` (no `?` or `#`), and there is no `token` and no secret value. | A token or query is added |
| 12 | A `MailError` whose message contains the address: the log spy gets exactly `{ event, inviteId, workshopId, errorName }`, and the serialised line has no address, body or key. | The raw error is logged |
| 10/12 | The Resend fake resolving `{ data: null, error: { name: 'validation_error', … } }` makes the adapter throw `MailError('validation_error')`, and the service reports `failed`. A rejected promise behaves the same. | The `{ error }` return is ignored |
| 13 | Names `<script>&"'` and `<b>Eve</b>` are escaped in the HTML, raw in the text part, and the subject has no CR or LF. `from` equals `MAIL_FROM`. | Escaping, the text part or header sanitising is missing |
| 14 | `mail/factory.spec.ts`: production without a key makes `send` throw "RESEND_API_KEY is not set". A key without `MAIL_FROM` throws. Not in production and without a key, it uses console. | It silently falls back to console |
| 5/10 | `workshop:bootstrap` mails once, to the new address. On a failed send it exits 1 and the invite is kept. | Bootstrap bypasses the mailer, or rolls back |
| 15 | `eslint/rules/no-styling-outside-ui.spec.ts`, with **flagged** fixtures:<br>- `src/routes/+page.svelte` with `<p class="x">`, `<p class:on={a}>`, `<p style="color:red">`, `<p style:color="red">`, a `<style>` block, `<link rel="stylesheet" href="/x.css">` or `<div {...rest}>`<br>- `src/routes/+layout.svelte` with `import '../app.css'` or `import '@fontsource/ibm-plex-sans'`<br>- `src/lib/server/x.ts` with `import s from './a.css?inline'`<br>- a route `.ts` with `el.style.color = 'red'` or `el.classList.add('x')`<br>**Allowed** fixtures:<br>- `src/lib/ui/Button.svelte` with `class` and `<style>`<br>- `src/lib/ui/Theme.svelte` importing `./tokens.css`<br>- `<Button variant="primary">` in a route<br>- `<link rel="icon">` in the layout<br>- `<Button {...rest}>` (spread on a component) | The rule or a selector is missing |
| 15 | `pnpm lint` passes on the whole repo after the sign-in restyle and the layout rewrite. The existing layout's plain `<form>` and `<span>` move into components. | Styling is left outside `ui/` |
| 16 | `src/lib/ui/theme.spec.ts`: `tokens.css` defines every custom property used by `src/lib/ui/*.svelte` (parse `var(--x)` uses and compare with the definitions). A grep test finds exactly one import of `tokens.css` (in `Theme.svelte`) and `<Theme` in `src/routes/+layout.svelte`. | Tokens are missing, imported twice, or not loaded |
| 17 | `src/routes/layout.spec.ts` (SSR render of the root layout with page state):<br>- `?sheet=people` renders a `<dialog open>` containing the member rows and a close `<a href="/">`.<br>- No `sheet` param renders no dialog.<br>- With `page.form = { errors: { email: … } }` and `?sheet=people`, the field error renders inside the dialog.<br>- With `page.form = { email: 'failed' }`, the "Invite saved, but the email didn't send" notice renders.<br>- The invite `<form>` has `method="POST"` and `action="/?sheet=people&/invite"`. | The sheet depends on JS, or results render outside the sheet |
| 17 | Action spec: a `POST /?sheet=people&/invite` resolves to the `invite` action (SvelteKit's action parsing with an extra param). | Action routing with the `sheet` param breaks |
| 13 (sign-in) | `sign-in/page.spec.ts` SSR render: it contains "Sign in to your workshop", "Use the Google account your invite was sent to.", a "Continue with Google" submit inside a `POST` form, and the fine print. `problem: 'no-access'` renders a `role="alert"` notice with "No access yet." and no email address. | The restyle drops the copy, the form or the alert |

## 5. Lint candidates

- **`local/no-styling-outside-ui`** (D20), with the fixtures above (invariant 15).
- **No removal callers:** ban `MemberExpression[property.name=/^removeMember(ByEmail)?$/]` in `src/routes/**`, `src/hooks*.ts` and `scripts/**` (invariant 4).
- **Scripts may only bootstrap:** ban `invite` and `membersOf` member calls in `scripts/**` (invariant 8).
- **No CSRF override** in `vite.config.ts` and `svelte.config.*` (invariant 7).
- **No hand-made actors:** ban `as Actor` and `satisfies Actor` outside `auth/actor.ts` and tests (invariant 6).
- **Forms go through `parseForm`:** ban raw `formData.get` in `src/routes/**/+page.server.ts` (invariant 7).
- **The Resend SDK is confined** to `mail/resend.ts` (via `eslint/boundaries.ts`) (invariants 10 and 12).
- **`console` only** in `log.ts`, `mail/console.ts` and `scripts/**` (invariant 12).
- **HTML in `mail/**` only through the escaping tag** (invariant 13).
- **UI components take no `class` or `style` prop:** in `src/lib/ui/**`, ban `$props()` destructuring keys named `class` or `style` (invariant 15). A cheap backstop for the "no pass-through" rule.

## 6. Steps

1. **UI layer.**
   - Run `pnpm add @fontsource/ibm-plex-sans @fontsource/ibm-plex-sans-condensed @fontsource/ibm-plex-mono`.
   - Create `src/lib/ui/tokens.css` from `prototype/app/style.css` lines 1 to 29.
   - Write the components listed in D18.
   - Add `local/no-styling-outside-ui` (`eslint/rules/no-styling-outside-ui.ts`) with its spec, registered in `eslint.config.js`.
   - Add `src/lib/ui/theme.spec.ts`.
2. **Sign-in restyle.** Rewrite `src/routes/sign-in/+page.svelte` with `SignInCard`, `Logo`, `Heading`, `Text`, `Button variant="google"`, `Notice` and the fine print. Keep `+page.server.ts` unchanged apart from nothing. Add `sign-in/page.spec.ts`.
3. **Mail.**
   - Run `pnpm add resend`.
   - Write `src/lib/server/mail/` (port, template, console, resend, factory, index) and `src/lib/server/log.ts`.
   - Add `RESEND_API_KEY` and `MAIL_FROM` to `src/env.ts` and `.env.example`.
4. **Store** (`invites/store.ts`). Add:
   - `listMembershipsOf(userId)`, `findRole`, `belongsElsewhere`, `findPending`
   - `listMembers`, `listPending`
   - `lockWorkshop`, `deletePendingApproverInvites`, `hasApproverOrAcceptedApproverInvite`
   - `findNames`
5. **Actor and service.**
   - Add `auth/actor.ts`.
   - In `invites/service.ts`, add `MemberError`, `currentWorkshop`, `membersOf`, the new `invite(actor, …)` with send-after-commit and resubmit reuse, and `bootstrapApprover`. Leave `removeMember` and `removeMemberByEmail` untouched.
6. **Wiring.** Add `invites/index.ts` and `forms.ts`, and make `auth/index.ts` reuse the invite wiring.
7. **Shell and sheets.**
   - Root `+layout.server.ts`: the user plus, when `sheet` is `account` or `people`, `membersOf(actor)` (or the refusal state).
   - Root `+layout.svelte`: `<Theme>`, `TopBar` with an `Avatar` link to `?sheet=account`, and the account or People `Sheet` from `page.url`, reading `page.form` for invite results.
   - Root `+page.server.ts`: add the `invite` action next to `signOut`.
   - Replace the plain sign-out form with a `Button` inside the account sheet.
   - Add `layout.spec.ts` and the action specs.
8. **Bootstrap.** Add `scripts/workshop-bootstrap.ts` and the `"workshop:bootstrap"` package.json script.
9. **Delete the old CLI.**
   - Remove the three scripts and their package.json entries.
   - Change the `workshops/service.ts` hint and its spec to "pnpm workshop:bootstrap".
   - Rename the `scripts/invite.ts` paths in the `eslint/boundaries.spec.ts` fixtures.
10. **The remaining tests and lint rules** from sections 4 and 5. Then run `pnpm lint` on the whole repo.
11. **Docs.**
    - README:
      - Sign-in: in-app invites via People, emails, single workshop, and no in-app removal yet.
      - Development: `pnpm workshop:bootstrap`, with the console adapter.
      - Server code layout: add a "UI" paragraph explaining that styling lives only in `src/lib/ui/` (enforced by `local/no-styling-outside-ui`).
    - `docs/INFRASTRUCTURE.md`:
      - Fix line 73.
      - Add an **Email setup (Resend)** section: verify the domain, add DKIM and SPF/MX plus DMARC (`p=none` first), create a sending-only, domain-restricted API key, set `RESEND_API_KEY` and `MAIL_FROM` on the server, and turn off click and open tracking.
    - New `docs/TODO.md` with the two items.
12. **Stacked PR.** Open it as a draft with base `feat/auth`, and say in the description that it is stacked on #4.

## 7. Risks

- **Actions on the root route.** A no-JS invite always lands on `/?sheet=people`. That is fine while `/` is the only app page. Once job pages exist, a no-JS submit from a job page returns home. The fix later is a form-action-only route per sheet, or the `action` carrying a `return` path checked against same-origin paths.
- **A URL-driven sheet without JS** has no focus trap and no Escape key. It is a non-modal `<dialog open>` with a close link, which is accessible but not modal. With JS, `Sheet` adds Escape, focus-on-open and a scroll lock. Check this with keyboard and VoiceOver in manual testing.
- **`?sheet=` in links** is internal state: shareable, and it shows in the back button. Unknown values are ignored.
- **The styling lint can be bypassed** by a component that accepts arbitrary attributes and spreads them onto an element inside `ui/`. That is the reason for the "no `class`/`style` prop" backstop, but `{...rest}` inside `ui/` stays a review point.
- **The email template is a lint exception** (inline CSS, which email needs). Keep it to one file.
- **Fonts add about 150 to 250 KB of woff2.** Import only the weights listed. `@fontsource` CSS uses `font-display: swap`.
- **Dark mode** comes from `prefers-color-scheme` through the tokens. There is no toggle yet, so `[data-theme]` is unused and kept for later.
- **Prototype visual drift.** The components copy values by hand from `style.css`. Do a manual side-by-side check of sign-in and the People sheet (light and dark, 375 px and desktop).
- **Stacked PR.** Review fixes to #4 need a rebase. If #4 is squash-merged, rebase with `--onto` and retarget the base, and CI on this PR only means something once it is rebased.
- **Scope.** This is bigger than the previous version (UI layer, restyle, lint rule). It is still one PR. Commit in order: UI and lint, then sign-in, then mail, then service, then shell and sheets, then bootstrap and deletions, then docs.
- **Carried over:**
  - Removal needs SQL until v2, and a departed approver keeps access until then.
  - Two workshops inviting the same email at once fail closed.
  - Resubmitting re-sends without limit.
  - A crash between commit and send leaves an unsent invite.
  - Deliverability.
  - Resend key scope.
  - Running bootstrap without `NODE_ENV=production` falls back to console.
  - The bootstrap delete-then-check order must not be reordered.

## 8. Verify

1. `pnpm check` passes (typecheck, lint including the styling rule on the whole repo, tests, knip with `resend` and `@fontsource/*` used, and db:drift unchanged).
2. `TEST_DATABASE_URL=postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_test pnpm test` (port 54329 only). `bootstrap.pg.spec.ts` should run.
3. Revert each guard in turn and confirm its test fails: the role check, the many-workshops refusal, the cross-workshop check, bootstrap's delete-then-check, the accepted-invite refusal, Zod parsing, send-after-commit, resubmit reuse, Resend `{ error }` handling, escaping, the log shape, the console refusal, each styling-lint selector, the single tokens import, and the sheet rendering without JS.
4. Manual, **with JS disabled** in the browser:
   1. Run `pnpm workshop:bootstrap "Test Shop" me@…`.
   2. Sign in. The page matches the prototype, light and dark, at 375 px and on desktop.
   3. Click the avatar to open the account sheet, then People.
   4. Invite a reviewer. The sheet re-renders open with "Invite sent", and the console shows the email.
   5. Submit again. It shows "already invited, sent again", with one row.
   6. Submit a bad email. The field error appears inside the sheet.
   7. Close it with the link.
5. Repeat step 4 with JS enabled. The page stays in place, the list updates, Escape closes the sheet and focus moves to the sheet heading.
6. As the reviewer: the People sheet shows the members and no pending invites or form. Posting `/?sheet=people&/invite` with curl returns 403.
7. CSRF: `curl -X POST -H 'Origin: https://evil.example' --cookie <session> 'http://localhost:5173/?sheet=people&/invite' -d email=a@b.c -d role=reviewer` returns 403, and no row is created.
8. In staging, send one invite with Resend to `delivered@resend.dev`. Check the HTML and text parts, and that DKIM, SPF and DMARC pass.
