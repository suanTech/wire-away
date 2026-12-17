# Wire Away review context

Wire Away is a SvelteKit 3 + Svelte 5 + TypeScript (strict) app. It uses Drizzle + Postgres (self-hosted), with PGlite for tests. It will hold customer drawings for several workshops.

Prettier, strict typescript-eslint, a no-comments rule and svelte-check already run in CI. Do not comment on formatting, types, lint rules, naming or code comments.

## Focus

1. Workshop data separation. Every query that reads or writes workshop data must be scoped to the workshop. Flag any query, endpoint or load function that could return or change another workshop's data. This is a P1.
2. AI output vs human decisions. These must stay separate. Re-running analysis must never delete or overwrite a person's decisions. Approved lists are frozen copies and must not change when the source data changes.
3. Customer drawings and secrets must never end up in the repo, in logs, or in client code.
4. Anything in `src/lib/server` is server-only and must not be imported by code that runs in the browser.
