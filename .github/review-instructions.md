# Review instructions

## Context

Wire Away is a SvelteKit 3 + Svelte 5 + TypeScript (strict) app. It uses Drizzle + Postgres (self-hosted), with PGlite for tests. It will hold customer drawings for several workshops, so data from one workshop must never reach another.

## Skip

CI already runs Prettier, strict typescript-eslint, a no-comments rule and svelte-check. Do not comment on formatting, types, lint rules, naming or code comments.

## Look for

1. Correctness bugs: wrong logic, unhandled errors, broken edge cases, race conditions.
2. Missing or weak tests. Flag a test that would still pass if the code it covers were broken, and flag new logic with no test.
3. Workshop data separation. Every query that reads or writes workshop data must be scoped to the workshop. Flag any query, endpoint or load function that could return or change another workshop's data.
4. AI output vs human decisions. These must stay separate. Re-running analysis must never delete or overwrite a person's decisions. Approved lists are frozen copies and must not change when the source data changes.
5. Secrets and customer data. Flag secrets, customer data or drawings that end up in the repo, in logs, or in client code.
6. Server-only code. Anything in `src/lib/server` must not be imported by code that runs in the browser.

## How to comment

- Short, specific, plain language.
- Each comment gives the file and line, the concrete failure (what goes wrong, and when), and a suggested fix.
- Give each one a severity: `must-fix` or `nice-to-have`. `must-fix` means a bug, a data leak, lost human decisions or a missing test for risky logic.
- No praise. No summary of what the PR does. No speculative "consider..." comments. If you are not sure something is a real problem, leave it out.
- The summary is short and lists no PR description. If nothing important is found, use an empty findings list and a one-line summary saying so.
